import type { PoseFrame } from "@/lib/ai/landmarks";
import { FRONT_VIEW_MAX_YAW, type Baseline } from "./calibration";
import { extractFeatures } from "./features";
import { clamp } from "./vector";

export type PostureState = "good" | "drifting" | "away";

export interface PostureSample {
  state: PostureState;
  /** 0..100, where 100 matches the user's own neutral posture. */
  score: number;
  /** Fraction of the neutral ear-shoulder distance lost (head sinking forward and down). */
  headDrop: number;
  /** Increase of the forward-head proxy over baseline, in shoulder widths. */
  cvaDelta: number;
  /** Shoulder height difference in degrees. Positive = left shoulder lower. */
  shoulderTilt: number;
  /** What to fix first. */
  reason: "head" | "tilt" | null;
}

export const HEAD_DROP_LIMIT = 0.15;
export const CVA_DELTA_LIMIT = 0.28;
export const TILT_LIMIT_DEGREES = 5.5;

const AWAY: PostureSample = {
  state: "away",
  score: 0,
  headDrop: 0,
  cvaDelta: 0,
  shoulderTilt: 0,
  reason: null,
};

/** Compares one frame from the desk camera with the user's calibrated sitting posture. */
export function assessPosture(frame: PoseFrame | null, baseline: Baseline): PostureSample {
  const features = frame ? extractFeatures(frame) : null;
  if (!features || !features.upperBodyVisible) return AWAY;
  // Turned away, e.g. talking to a colleague. Nothing can be measured reliably.
  if (features.shoulderYaw > FRONT_VIEW_MAX_YAW + 10) return AWAY;

  const neckLength = (features.earShoulderY.left + features.earShoulderY.right) / 2;
  const headDrop = 1 - neckLength / Math.max(baseline.baselineEarShoulderY, 1e-3);
  const cvaDelta = features.cvaProxy - baseline.baselineCVAProxy;
  const shoulderTilt = Math.atan(features.shoulderSlope) * (180 / Math.PI);
  const neutralTilt = Math.atan(baseline.baselineShoulderSlope) * (180 / Math.PI);
  const tiltChange = Math.abs(shoulderTilt - neutralTilt);

  // Depth from a single webcam is noisy, so it supports the height signal but weighs less.
  const head = Math.max(0, headDrop) / HEAD_DROP_LIMIT;
  const depth = Math.max(0, cvaDelta) / CVA_DELTA_LIMIT;
  const headLoad = Math.max(head, head * 0.6 + depth * 0.4, depth * 0.8);
  const tiltLoad = tiltChange / TILT_LIMIT_DEGREES;
  const load = Math.max(headLoad, tiltLoad);

  return {
    state: load >= 1 ? "drifting" : "good",
    score: Math.round(clamp(100 - load * 35, 0, 100)),
    headDrop,
    cvaDelta,
    shoulderTilt,
    reason: load < 1 ? null : headLoad >= tiltLoad ? "head" : "tilt",
  };
}

export interface DriftUpdate {
  /** Debounced state shown to the user. */
  state: PostureState;
  goodStreakMs: number;
  poorMs: number;
  /** True exactly once each time poor posture has lasted for the whole delay. */
  shouldAlert: boolean;
}

/** A state must persist this long before it replaces the current one. */
const SETTLE_MS = 4000;
const MAX_STEP_MS = 5000;

/** Turns noisy per-frame samples into streaks and well-spaced alerts. */
export class DriftMonitor {
  private state: PostureState = "away";
  private candidate: PostureState = "away";
  private candidateMs = 0;
  private goodStreakMs = 0;
  private poorMs = 0;
  private lastTimestamp: number | null = null;
  private started = false;

  constructor(private alertDelayMs: number) {}

  setAlertDelay(ms: number): void {
    this.alertDelayMs = ms;
  }

  /** Call when monitoring stops for a while, so the break is not counted as watched time. */
  pause(): void {
    this.lastTimestamp = null;
  }

  update(sampleState: PostureState, timestamp: number): DriftUpdate {
    const dt =
      this.lastTimestamp === null ? 0 : clamp(timestamp - this.lastTimestamp, 0, MAX_STEP_MS);
    this.lastTimestamp = timestamp;

    if (!this.started) this.state = sampleState;
    this.started = true;
    if (sampleState === this.candidate) this.candidateMs += dt;
    else {
      this.candidate = sampleState;
      this.candidateMs = 0;
    }
    if (this.candidate !== this.state && this.candidateMs >= SETTLE_MS) {
      this.state = this.candidate;
      if (this.state !== "good") this.goodStreakMs = 0;
      if (this.state !== "drifting") this.poorMs = 0;
    }

    let shouldAlert = false;
    if (this.state === "good") this.goodStreakMs += dt;
    if (this.state === "drifting") {
      this.poorMs += dt;
      if (this.poorMs >= this.alertDelayMs) {
        shouldAlert = true;
        // Restarting the clock makes the next reminder wait a full delay again.
        this.poorMs = 0;
      }
    }
    return {
      state: this.state,
      goodStreakMs: this.goodStreakMs,
      poorMs: this.poorMs,
      shouldAlert,
    };
  }
}

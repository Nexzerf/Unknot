import type { PoseFrame } from "@/lib/ai/landmarks";
import { extractFeatures, type PoseFeatures } from "./features";
import { median } from "./vector";

export type BaselineView = "front" | "side" | "desk";

/** The user's personal neutral posture. Ratios only: no landmarks or images. */
export interface Baseline {
  view: BaselineView;
  /** Mean vertical ear-to-shoulder distance / shoulder width. Drops when shrugging. */
  baselineEarShoulderY: number;
  earShoulderLeft: number;
  earShoulderRight: number;
  /** Neutral left-right shoulder height delta / shoulder width. */
  baselineShoulderSlope: number;
  /** Forward-head offset: head depth in front view, ear-over-shoulder ratio in side view. */
  baselineCVAProxy: number;
  /** Shoulder width in units of image height; sizes the ghost guide. */
  shoulderWidth: number;
  /** Ear-to-shoulder distance in units of image height; sizes the side-view guide. */
  neckLength: number;
  earHalfWidth: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  headDirection: { x: number; y: number; z: number };
  /** Neutral direction from the face model, null when it saw no face. */
  face: { yaw: number; pitch: number } | null;
  /** Neutral nose position relative to the middle of the shoulders, in shoulder widths. */
  nose: { x: number; y: number };
  shoulderYaw: number;
  trunkLean: number | null;
  capturedAt: number;
}

export type CalibrationIssue = "no_body" | "turn_front" | "turn_side" | "hold_still" | null;

export interface CalibrationState {
  /** 0..1 */
  progress: number;
  issue: CalibrationIssue;
  baseline: Baseline | null;
}

export const CALIBRATION_MS = 3000;
export const SIDE_VIEW_MIN_YAW = 50;
export const FRONT_VIEW_MAX_YAW = 35;
/**
 * A turned head must never become the neutral posture, or the exercise can no longer be completed.
 * (Only for exercises that steer the head: others also work while looking at a screen beside the
 * camera, and so does Guardian.)
 * The nose stays within 0.1 shoulder widths of the middle when facing the camera; a head turned by
 * 30 degrees moves it by 0.2 or more, even where the estimated angle stays small.
 */
const NEUTRAL_MAX_NOSE_OFFSET = 0.15;
const NEUTRAL_MAX_FACE_YAW = 18;
const MIN_SAMPLES = 5;
/** Movement (in shoulder-relative units) between samples that counts as not holding still. */
const STILLNESS_LIMIT = 0.12;
const MAX_STEP_MS = 1000;

const isHeadTurned = ({ nose, shoulderWidth, face }: PoseFeatures): boolean =>
  // A known face that is out of sight is turned or lowered too far to be neutral.
  face === null ||
  face?.held === true ||
  Math.abs(nose.x) > NEUTRAL_MAX_NOSE_OFFSET * shoulderWidth ||
  Math.abs(face?.yaw ?? 0) > NEUTRAL_MAX_FACE_YAW;

/** Collects three seconds of steady neutral posture and reduces it to a personal baseline. */
export class Calibrator {
  private samples: PoseFeatures[] = [];
  private elapsed = 0;
  private lastTimestamp: number | null = null;

  constructor(
    private readonly view: BaselineView,
    /** For exercises that steer the head: also refuse a head that is only slightly turned. */
    private readonly headMustFaceCamera: boolean = false,
    private readonly durationMs: number = CALIBRATION_MS,
  ) {}

  update(frame: PoseFrame | null, timestamp: number): CalibrationState {
    const dt =
      this.lastTimestamp === null ? 0 : Math.min(timestamp - this.lastTimestamp, MAX_STEP_MS);
    this.lastTimestamp = timestamp;

    const features = frame ? extractFeatures(frame) : null;
    const issue = this.findIssue(features);
    if (issue || !features) {
      // Unwind gently instead of snapping back, so one bad frame does not feel punishing.
      this.elapsed = Math.max(0, this.elapsed - dt * 2);
      if (issue === "hold_still" || this.elapsed === 0) this.samples = [];
      if (issue === "hold_still") this.elapsed = 0;
      return { progress: this.elapsed / this.durationMs, issue, baseline: null };
    }

    this.samples.push(features);
    this.elapsed += dt;
    const done = this.elapsed >= this.durationMs && this.samples.length >= MIN_SAMPLES;
    return {
      progress: Math.min(1, this.elapsed / this.durationMs),
      issue: null,
      baseline: done ? buildBaseline(this.samples, this.view) : null,
    };
  }

  reset(): void {
    this.samples = [];
    this.elapsed = 0;
    this.lastTimestamp = null;
  }

  private findIssue(features: PoseFeatures | null): CalibrationIssue {
    if (!features) return "no_body";
    if (this.view === "side") {
      if (!features.sideViewVisible) return "no_body";
      if (features.shoulderYaw < SIDE_VIEW_MIN_YAW) return "turn_side";
    } else {
      if (!features.upperBodyVisible) return "no_body";
      if (
        features.shoulderYaw > FRONT_VIEW_MAX_YAW ||
        Math.abs(features.head.yaw) > 30 ||
        (this.headMustFaceCamera && isHeadTurned(features))
      ) {
        return "turn_front";
      }
    }
    const previous = this.samples.at(-1);
    if (previous) {
      const movement =
        this.view === "side"
          ? Math.abs(features.sideView.forwardRatio - previous.sideView.forwardRatio)
          : Math.max(
              Math.abs(features.earShoulderY.left - previous.earShoulderY.left),
              Math.abs(features.earShoulderY.right - previous.earShoulderY.right),
              Math.abs(features.shoulderSlope - previous.shoulderSlope),
            );
      if (movement > STILLNESS_LIMIT) return "hold_still";
    }
    return null;
  }
}

export function buildBaseline(samples: readonly PoseFeatures[], view: BaselineView): Baseline {
  const pick = (read: (features: PoseFeatures) => number): number => median(samples.map(read));
  const earShoulderLeft = pick((f) => f.earShoulderY.left);
  const earShoulderRight = pick((f) => f.earShoulderY.right);
  const leans = samples
    .map((f) => f.sideView.trunkLean)
    .filter((lean): lean is number => lean !== null);

  const faces = samples.flatMap((f) => (f.face && !f.face.held ? [f.face] : []));

  return {
    view,
    baselineEarShoulderY: (earShoulderLeft + earShoulderRight) / 2,
    earShoulderLeft,
    earShoulderRight,
    baselineShoulderSlope: pick((f) => f.shoulderSlope),
    baselineCVAProxy: pick((f) => (view === "side" ? f.sideView.forwardRatio : f.cvaProxy)),
    shoulderWidth: pick((f) => f.shoulderWidth),
    neckLength: pick((f) => f.sideView.neckLength),
    earHalfWidth: pick((f) => f.earHalfWidth),
    headYaw: pick((f) => f.head.yaw),
    headPitch: pick((f) => (view === "side" ? f.sideView.nosePitch : f.head.pitch)),
    headRoll: pick((f) => f.head.roll),
    headDirection: {
      x: pick((f) => f.head.direction.x),
      y: pick((f) => f.head.direction.y),
      z: pick((f) => f.head.direction.z),
    },
    face:
      faces.length > samples.length / 2
        ? { yaw: median(faces.map((f) => f.yaw)), pitch: median(faces.map((f) => f.pitch)) }
        : null,
    nose: {
      x: pick((f) => f.nose.x / f.shoulderWidth),
      y: pick((f) => f.nose.y / f.shoulderWidth),
    },
    shoulderYaw: pick((f) => f.shoulderYawSigned),
    trunkLean: leans.length > samples.length / 2 ? median(leans) : null,
    capturedAt: Date.now(),
  };
}

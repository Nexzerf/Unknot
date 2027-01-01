import { PoseSmoother } from "@/lib/ai/oneEuroFilter";
import { createPoseEngine, type PoseEngine } from "@/lib/ai/poseEngine";
import type { PoseDetection } from "@/lib/ai/poseRuntime";
import { Calibrator, type Baseline, type CalibrationIssue } from "@/lib/biomechanics/calibration";
import {
  DriftMonitor,
  assessPosture,
  type PostureSample,
  type PostureState,
} from "@/lib/biomechanics/posture";
import { saveBaseline, savePostureSnapshot } from "@/lib/db/repository";
import { CameraError, closeCamera, openCamera, playStream, type CameraErrorCode } from "@/lib/utils/camera";
import { Store } from "@/lib/utils/store";

export type GuardianPhase = "off" | "starting" | "calibrating" | "watching" | "suspended" | "error";

export interface GuardianSnapshot {
  phase: GuardianPhase;
  error: CameraErrorCode | "model" | null;
  loadProgress: number;
  calibration: { progress: number; issue: CalibrationIssue };
  state: PostureState;
  reason: PostureSample["reason"];
  score: number | null;
  goodStreakMs: number;
  /** Totals since monitoring began. */
  watchedMs: number;
  goodMs: number;
  alerts: number;
  lowLight: boolean;
  /** True when analysis runs in a Web Worker. */
  threaded: boolean;
}

const WATCH_INTERVAL_MS = 1000;
const CALIBRATION_INTERVAL_MS = 500;
const SNAPSHOT_MS = 120_000;
const MIN_SNAPSHOT_MS = 15_000;
const MAX_STEP_MS = 5000;
const LOW_LIGHT_LEVEL = 30;

const INITIAL: GuardianSnapshot = {
  phase: "off",
  error: null,
  loadProgress: 0,
  calibration: { progress: 0, issue: null },
  state: "away",
  reason: null,
  score: null,
  goodStreakMs: 0,
  watchedMs: 0,
  goodMs: 0,
  alerts: 0,
  lowLight: false,
  threaded: true,
};

class SnapshotBuffer {
  private samples: PostureSample[] = [];
  private goodMs = 0;
  private elapsedMs = 0;

  add(sample: PostureSample, dt: number): void {
    if (sample.state === "away") return;
    this.samples.push(sample);
    this.elapsedMs += dt;
    if (sample.state === "good") this.goodMs += dt;
    if (this.elapsedMs >= SNAPSHOT_MS) this.flush();
  }

  flush(): void {
    const { samples, goodMs, elapsedMs } = this;
    this.samples = [];
    this.goodMs = 0;
    this.elapsedMs = 0;
    if (elapsedMs < MIN_SNAPSHOT_MS || samples.length === 0) return;
    const mean = (read: (sample: PostureSample) => number) =>
      samples.reduce((sum, sample) => sum + read(sample), 0) / samples.length;
    void savePostureSnapshot({
      takenAt: Date.now(),
      durationSeconds: Math.round(elapsedMs / 1000),
      score: Math.round(mean((s) => s.score)),
      headDrop: mean((s) => s.headDrop),
      cvaDelta: mean((s) => s.cvaDelta),
      shoulderTilt: mean((s) => s.shoulderTilt),
      goodRatio: goodMs / elapsedMs,
    }).catch((error: unknown) => console.error("[unknot] Posture summary not saved", error));
  }
}

/** Watches sitting posture at about one frame per second. One instance lives for the whole visit. */
export class GuardianController {
  readonly store = new Store<GuardianSnapshot>(INITIAL);
  private alertHandler: ((reason: PostureSample["reason"]) => void) | null = null;

  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private engine: PoseEngine | null = null;
  private calibrator: Calibrator | null = null;
  private baseline: Baseline | null = null;
  private monitor: DriftMonitor;
  private readonly smoother = new PoseSmoother();
  private readonly buffer = new SnapshotBuffer();
  private lastSampleAt = 0;
  private darkSamples = 0;
  /** Invalidates async work belonging to an earlier start(). */
  private run = 0;

  constructor(private alertDelayMs: number) {
    this.monitor = new DriftMonitor(alertDelayMs);
  }

  /** Live stream for the setup preview. Null unless monitoring. */
  get mediaStream(): MediaStream | null {
    return this.stream;
  }

  /** Registers the drift alert listener and returns its unsubscribe function. */
  subscribeAlerts(handler: (reason: PostureSample["reason"]) => void): () => void {
    this.alertHandler = handler;
    return () => {
      if (this.alertHandler === handler) this.alertHandler = null;
    };
  }

  setAlertDelay(ms: number): void {
    this.alertDelayMs = ms;
    this.monitor.setAlertDelay(ms);
  }

  async start(): Promise<void> {
    const { phase } = this.store.get();
    if (phase !== "off" && phase !== "error" && phase !== "suspended") return;
    const resuming = phase === "suspended" && this.baseline !== null;
    const run = ++this.run;
    this.store.set(
      resuming ? { ...this.store.get(), phase: "starting" } : { ...INITIAL, phase: "starting" },
    );
    if (!resuming) this.monitor = new DriftMonitor(this.alertDelayMs);

    try {
      const stream = await openCamera({
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 10, max: 30 },
      });
      if (run !== this.run) return closeCamera(stream);
      this.stream = stream;
      stream.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (run === this.run) this.fail("busy");
      });
      this.video = document.createElement("video");
      await playStream(this.video, stream);
    } catch (error) {
      if (run === this.run) this.fail(error instanceof CameraError ? error.code : "unknown");
      return;
    }

    try {
      const engine = await createPoseEngine({
        model: "lite",
        // One frame per second does not need the GPU; WebAssembly lets it stay asleep.
        delegate: "CPU",
        purpose: "guardian",
        onProgress: (fraction) =>
          this.store.patch({ loadProgress: Math.round(fraction * 50) / 50 }),
      });
      if (run !== this.run) return engine.dispose();
      this.engine = engine;
      this.store.patch({ threaded: engine.threaded });
    } catch (error) {
      console.error("[unknot] Guardian model failed to load", error);
      if (run === this.run) this.fail("model");
      return;
    }
    if (resuming) this.watch();
    else this.calibrate();
  }

  /** Learns a new neutral posture without restarting the camera. */
  calibrate(): void {
    if (!this.engine) return;
    this.calibrator = new Calibrator("desk");
    this.smoother.reset();
    this.store.patch({ phase: "calibrating", calibration: { progress: 0, issue: null } });
    this.engine.schedule(CALIBRATION_INTERVAL_MS, this.tick);
  }

  stop(): void {
    this.release();
    this.baseline = null;
    this.store.set(INITIAL);
  }

  /** Gives the camera to Practice Studio; `start` picks up where monitoring left off. */
  suspend(): void {
    const { phase } = this.store.get();
    if (phase === "off" || phase === "error" || phase === "suspended") return;
    this.release();
    this.store.patch({ phase: "suspended" });
  }

  flush(): void {
    this.buffer.flush();
  }

  private release(): void {
    this.run += 1;
    this.monitor.pause();
    this.buffer.flush();
    this.engine?.dispose();
    this.engine = null;
    this.calibrator = null;
    closeCamera(this.stream);
    this.stream = null;
    if (this.video) this.video.srcObject = null;
    this.video = null;
    this.lastSampleAt = 0;
  }

  private fail(code: NonNullable<GuardianSnapshot["error"]>): void {
    this.release();
    this.store.set({ ...INITIAL, phase: "error", error: code });
  }

  private watch(): void {
    this.lastSampleAt = 0;
    // Calibration has just seen the user sitting well; the first sample arrives within a second.
    this.store.patch({ phase: "watching", state: "good", reason: null });
    this.engine?.schedule(WATCH_INTERVAL_MS, this.tick);
  }

  private readonly tick = (): void => {
    const { engine, video } = this;
    if (!engine || !video) return;
    void engine.detect(video, performance.now()).then((detection) => {
      if (detection && engine === this.engine) this.handle(detection);
    });
  };

  private handle(detection: PoseDetection): void {
    const now = performance.now();
    if (detection.brightness !== null) {
      this.darkSamples = detection.brightness < LOW_LIGHT_LEVEL ? this.darkSamples + 1 : 0;
      this.store.patch({ lowLight: this.darkSamples >= 3 });
    }
    // At 1 FPS the jitter filter only needs to cover neighbouring samples.
    const frame = detection.frame ? this.smoother.apply(detection.frame) : null;

    if (this.calibrator) {
      const { progress, issue, baseline } = this.calibrator.update(frame, now);
      this.store.patch({ calibration: { progress, issue } });
      if (baseline) {
        this.calibrator = null;
        this.baseline = baseline;
        void saveBaseline(baseline).catch(() => undefined);
        this.watch();
      }
      return;
    }

    if (!this.baseline) return;
    const dt = this.lastSampleAt === 0 ? 0 : Math.min(now - this.lastSampleAt, MAX_STEP_MS);
    this.lastSampleAt = now;
    const sample = assessPosture(frame, this.baseline);
    const drift = this.monitor.update(sample.state, now);
    this.buffer.add(sample, dt);

    const previous = this.store.get();
    this.store.patch({
      state: drift.state,
      reason: sample.reason,
      score: sample.state === "away" ? previous.score : smoothScore(previous.score, sample.score),
      goodStreakMs: drift.goodStreakMs,
      watchedMs: previous.watchedMs + (sample.state === "away" ? 0 : dt),
      goodMs: previous.goodMs + (sample.state === "good" ? dt : 0),
      alerts: previous.alerts + (drift.shouldAlert ? 1 : 0),
    });
    if (drift.shouldAlert) this.alertHandler?.(sample.reason);
  }
}

const smoothScore = (previous: number | null, next: number): number =>
  previous === null ? next : Math.round(previous * 0.7 + next * 0.3);

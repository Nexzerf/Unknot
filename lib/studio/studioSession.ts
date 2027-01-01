import type { PoseFrame } from "@/lib/ai/landmarks";
import { FaceTracker } from "@/lib/ai/faceDirection";
import { PoseSmoother } from "@/lib/ai/oneEuroFilter";
import { fasterModel, rememberModel, rememberedModel } from "@/lib/ai/modelChoice";
import type { PoseModel } from "@/lib/ai/modelSources";
import { createPoseEngine, type PoseEngine } from "@/lib/ai/poseEngine";
import type { PoseDetection } from "@/lib/ai/poseRuntime";
import { AudioCoach } from "@/lib/audio/audioCoach";
import {
  Calibrator,
  type Baseline,
  type CalibrationIssue,
} from "@/lib/biomechanics/calibration";
import {
  EXERCISES,
  ExerciseMachine,
  alignmentScore,
  symmetryScore,
  type ExerciseEvaluation,
  type ExercisePrescription,
  type ExerciseStats,
} from "@/lib/biomechanics/exercises";
import { extractFeatures } from "@/lib/biomechanics/features";
import { median } from "@/lib/biomechanics/vector";
import { OverlayRenderer, type OverlayState } from "@/lib/canvas/renderOverlay";
import { repCue } from "@/lib/content/cues";
import { saveBaseline, saveSession } from "@/lib/db/repository";
import { CameraError, closeCamera, openCamera, playStream, type CameraErrorCode } from "@/lib/utils/camera";
import { Store } from "@/lib/utils/store";

export type StudioPhase = "briefing" | "calibrating" | "active" | "finished" | "error";
export type StudioErrorCode = CameraErrorCode | "model";
type View = "front" | "side";

export interface StudioSummary {
  durationSeconds: number;
  alignment: number | null;
  symmetry: number | null;
  exercises: ExerciseStats[];
  saved: boolean;
}

export interface StudioSnapshot {
  phase: StudioPhase;
  error: StudioErrorCode | null;
  /** Camera and model are both running, and the model is fast enough for this device. */
  ready: boolean;
  cameraReady: boolean;
  /** Model download, 0..1. */
  loadProgress: number;
  stepIndex: number;
  briefingSeconds: number;
  calibration: { progress: number; issue: CalibrationIssue; view: View };
  evaluation: ExerciseEvaluation | null;
  /** Increases on every new form break; drives the spring nudge. */
  warnings: number;
  paused: boolean;
  lowLight: boolean;
  summary: StudioSummary | null;
}

const BRIEFING_MS = 7000;
const LOW_LIGHT_LEVEL = 42;
const LOW_LIGHT_SAMPLES = 3;
/** The first results include compiling the model and say nothing about its speed. */
const WARM_UP_SAMPLES = 2;
const SPEED_SAMPLES = 6;
/** Enough samples to give up early on a model that is too slow in every one of them. */
const CLEARLY_SLOW_SAMPLES = 2;
const CLEARLY_SLOW_FACTOR = 1.5;
/** Starts anyway when a device delivers results too slowly to be measured. */
const SETTLE_LIMIT_MS = 20_000;
/** Believable shoulder width while exercising, relative to the calibrated width. */
const SHOULDERS_MIN = 0.65;
const SHOULDERS_MAX = 1.6;
const COUNTDOWN_SECONDS = 3;

const INITIAL: StudioSnapshot = {
  phase: "briefing",
  error: null,
  ready: false,
  cameraReady: false,
  loadProgress: 0,
  stepIndex: 0,
  briefingSeconds: BRIEFING_MS / 1000,
  calibration: { progress: 0, issue: null, view: "front" },
  evaluation: null,
  warnings: 0,
  paused: false,
  lowLight: false,
  summary: null,
};

/**
 * Runs one practice session from camera to summary. Lives outside React: the animation loop and
 * the pose loop write to the canvas directly and publish only what the interface displays.
 */
export class StudioSession {
  readonly store = new Store<StudioSnapshot>(INITIAL);

  private readonly audio = new AudioCoach();
  private readonly smoother = new PoseSmoother();
  private readonly faceTracker = new FaceTracker();
  private readonly baselines = new Map<View, Baseline>();
  private readonly overlay: OverlayState = {
    frame: null,
    status: "idle",
    problemJoints: [],
    guide: null,
    sideView: false,
  };

  private renderer: OverlayRenderer | null = null;
  private video: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  private engine: PoseEngine | null = null;
  private calibrator: Calibrator | null = null;
  private machine: ExerciseMachine | null = null;
  private finished: ExerciseStats[] = [];
  private startedAt = 0;
  private activeMs = 0;
  private lastSecondsLeft = 0;
  private lastActiveTick = 0;
  private briefingLeft = BRIEFING_MS;
  private lastLoopTime = 0;
  private animation = 0;
  private lastVideoTime = -1;
  private darkSamples = 0;
  private speeds: number[] = [];
  private swapping = false;
  private settlingMs = 0;
  private disposed = false;

  constructor(private readonly routine: readonly ExercisePrescription[]) {
    if (routine.length === 0) throw new Error("A practice session needs at least one exercise");
  }

  /** Call from the tap that opens the studio, so the browser allows sound. */
  unlockAudio(muted: boolean): void {
    this.audio.unlock();
    this.audio.setMuted(muted);
  }

  resumeAudio(): void {
    this.audio.unlock();
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  async start(video: HTMLVideoElement, canvas: HTMLCanvasElement): Promise<void> {
    this.video = video;
    this.renderer = new OverlayRenderer(canvas);
    this.store.patch({ error: null, phase: "briefing" });
    this.lastLoopTime = performance.now();
    cancelAnimationFrame(this.animation);
    this.animation = requestAnimationFrame(this.loop);

    try {
      // The camera prompt comes first; the model downloads while the user reads the briefing.
      const stream = await openCamera({
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30 },
      });
      if (this.disposed) return closeCamera(stream);
      this.stream = stream;
      stream.getVideoTracks()[0]?.addEventListener("ended", () => this.fail("busy"));
      await playStream(video, stream);
      this.store.patch({ cameraReady: true });
    } catch (error) {
      this.fail(error instanceof CameraError ? error.code : "unknown");
      return;
    }

    try {
      const engine = await this.createEngine(rememberedModel(), (fraction) =>
        this.store.patch({ loadProgress: Math.round(fraction * 100) / 100 }),
      );
      if (this.disposed) return engine.dispose();
      this.engine = engine;
      this.store.patch({ loadProgress: 1 });
    } catch (error) {
      console.error("[unknot] Pose model failed to load", error);
      this.fail("model");
    }
  }

  resize(width: number, height: number): void {
    this.renderer?.resize(width, height, window.devicePixelRatio || 1);
  }

  /** Ends the briefing early. */
  beginStep(): void {
    const { phase, ready } = this.store.get();
    if (phase === "briefing" && ready) this.enterStep();
  }

  togglePause(): void {
    const paused = !this.store.get().paused;
    this.store.patch({ paused });
    this.lastActiveTick = 0;
  }

  recalibrate(): void {
    const { phase } = this.store.get();
    if (phase !== "active" && phase !== "calibrating") return;
    this.baselines.delete(this.currentView);
    this.startCalibration();
  }

  skip(): void {
    const { phase } = this.store.get();
    if (phase === "finished" || phase === "error") return;
    this.completeStep();
  }

  /** Ends the session now, keeping whatever was completed. */
  async finish(): Promise<void> {
    if (this.store.get().phase === "finished") return;
    this.collectStats();
    this.overlay.guide = null;
    this.overlay.status = "idle";
    this.overlay.problemJoints = [];

    const worthSaving = this.finished.some((stats) => stats.completedReps > 0);
    const summary: StudioSummary = {
      durationSeconds: Math.round(this.activeMs / 1000),
      alignment: alignmentScore(this.finished),
      symmetry: symmetryScore(this.finished),
      exercises: this.finished,
      saved: false,
    };
    this.store.patch({ phase: "finished", summary, evaluation: null, lowLight: false });
    this.releaseHardware();
    if (!worthSaving) return;
    this.audio.playComplete();
    try {
      await saveSession({
        startedAt: this.startedAt,
        endedAt: Date.now(),
        durationSeconds: summary.durationSeconds,
        alignmentScore: summary.alignment,
        symmetryScore: summary.symmetry,
        exercises: this.finished,
      });
      this.store.patch({ summary: { ...summary, saved: true } });
    } catch (error) {
      console.error("[unknot] Session could not be saved", error);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.releaseHardware();
    this.audio.dispose();
  }

  private get step(): ExercisePrescription {
    return this.routine[this.store.get().stepIndex];
  }

  private get currentView(): View {
    return EXERCISES[this.step.exerciseId].view;
  }

  /** One routine keeps one face baseline, so it is measured in every front-view step. */
  private get needsFace(): boolean {
    return this.routine.some((step) => step.exerciseId === "levator-stretch");
  }

  private releaseHardware(): void {
    cancelAnimationFrame(this.animation);
    closeCamera(this.stream);
    this.stream = null;
    this.engine?.dispose();
    this.engine = null;
    if (this.video) this.video.srcObject = null;
  }

  private fail(code: StudioErrorCode): void {
    if (this.disposed || this.store.get().phase === "finished") return;
    this.releaseHardware();
    this.store.patch({ phase: "error", error: code, ready: false, cameraReady: false });
  }

  /** Display loop: draws every frame and hands a new camera frame to the model when it is free. */
  private readonly loop = (time: number): void => {
    if (this.disposed) return;
    this.animation = requestAnimationFrame(this.loop);
    const dt = Math.min(Math.max(time - this.lastLoopTime, 0), 250);
    this.lastLoopTime = time;
    this.renderer?.render(this.overlay, time);
    this.advanceBriefing(dt);

    const { video, engine } = this;
    if (!video || !engine || this.swapping || video.currentTime === this.lastVideoTime) return;
    const videoTime = video.currentTime;
    void engine.detect(video, performance.now(), this.needsFace && this.currentView === "front").then((detection) => {
      if (!detection || this.disposed || engine !== this.engine) return;
      this.lastVideoTime = videoTime;
      this.handle(detection);
    });
  };

  private advanceBriefing(dt: number): void {
    const { phase, paused, ready } = this.store.get();
    if (!ready && this.engine && !this.swapping) {
      this.settlingMs += dt;
      if (this.settlingMs > SETTLE_LIMIT_MS) this.store.patch({ ready: true });
    }
    if (phase !== "briefing" || paused) return;
    // Hold the last second until the model is ready, so nobody waits at zero.
    this.briefingLeft = Math.max(ready ? 0 : 1000, this.briefingLeft - dt);
    this.store.patch({ briefingSeconds: Math.ceil(this.briefingLeft / 1000) });
    if (this.briefingLeft === 0 && ready) this.enterStep();
  }

  private handle(detection: PoseDetection): void {
    const now = performance.now();
    this.watchLight(detection.brightness);
    this.watchSpeed(detection.inferenceMs);
    const frame = this.faceTracker.apply(
      detection.frame ? this.smoother.apply(detection.frame) : null,
    );
    this.overlay.frame = frame && this.isPlausible(frame) ? frame : null;
    const { phase, paused } = this.store.get();
    if (paused) return;
    if (phase === "calibrating") this.calibrate(frame, now);
    else if (phase === "active") this.coach(frame, now);
  }

  /** Shoulders that suddenly shrink or grow are a tracking slip: show nothing rather than that. */
  private isPlausible(frame: PoseFrame): boolean {
    const baseline = this.currentView === "front" ? this.baselines.get("front") : undefined;
    const width = baseline && extractFeatures(frame)?.shoulderWidth;
    if (!baseline || !width) return true;
    const ratio = width / baseline.shoulderWidth;
    return ratio > SHOULDERS_MIN && ratio < SHOULDERS_MAX;
  }

  private enterStep(): void {
    if (this.startedAt === 0) this.startedAt = Date.now();
    this.overlay.sideView = this.currentView === "side";
    if (this.baselines.has(this.currentView)) this.startExercise();
    else this.startCalibration();
  }

  private startCalibration(): void {
    const view = this.currentView;
    this.calibrator = new Calibrator(view, view === "front" && this.needsFace);
    this.overlay.guide = null;
    this.overlay.status = "idle";
    this.overlay.problemJoints = [];
    this.store.patch({
      phase: "calibrating",
      evaluation: null,
      calibration: { progress: 0, issue: null, view },
    });
  }

  private calibrate(frame: PoseFrame | null, now: number): void {
    if (!this.calibrator) return;
    const view = this.currentView;
    const { progress, issue, baseline } = this.calibrator.update(frame, now);
    const shown = { progress: Math.round(progress * 50) / 50, issue, view };
    const previous = this.store.get().calibration;
    if (previous.progress !== shown.progress || previous.issue !== shown.issue) {
      this.store.patch({ calibration: shown });
    }
    if (issue === "turn_side" || issue === "turn_front") this.audio.say(issue);
    if (!baseline) return;
    this.calibrator = null;
    this.baselines.set(view, baseline);
    this.audio.playAligned();
    void saveBaseline(baseline).catch(() => undefined);
    this.startExercise();
  }

  private startExercise(): void {
    const baseline = this.baselines.get(this.currentView);
    if (!baseline) return this.startCalibration();
    // Recalibrating in the middle of an exercise keeps the repetitions already earned.
    if (this.machine) this.machine.setBaseline(baseline);
    else this.machine = new ExerciseMachine(this.step, baseline);
    this.lastActiveTick = 0;
    this.store.patch({ phase: "active" });
  }

  private coach(frame: PoseFrame | null, now: number): void {
    const { machine } = this;
    const baseline = this.baselines.get(this.currentView);
    if (!machine || !baseline) return;
    if (this.lastActiveTick > 0) this.activeMs += Math.min(now - this.lastActiveTick, 1000);
    this.lastActiveTick = now;

    const evaluation = machine.update(frame, now);
    this.overlay.status = evaluation.status;
    this.overlay.problemJoints = evaluation.problemJoints;
    this.overlay.guide =
      evaluation.phase === "REST" || evaluation.phase === "COMPLETED"
        ? null
        : {
            exerciseId: this.step.exerciseId,
            side: evaluation.side,
            remaining: evaluation.remaining,
            baseline,
          };

    this.publish(evaluation);
    this.announce(evaluation);
    if (evaluation.phase === "COMPLETED") this.completeStep();
  }

  /** Publishes only visible changes: about ten updates a second at most, instead of thirty. */
  private publish(evaluation: ExerciseEvaluation): void {
    const previous = this.store.get().evaluation;
    const visible = (e: ExerciseEvaluation) =>
      [
        e.status,
        e.phase,
        e.cueCode,
        e.reps,
        e.side,
        Math.round(e.progress * 60),
        Math.ceil(e.restRemainingMs / 1000),
      ].join("|");
    const warned = evaluation.events.includes("warning");
    if (previous && !warned && visible(previous) === visible(evaluation)) return;
    this.store.patch({
      evaluation,
      warnings: this.store.get().warnings + (warned ? 1 : 0),
    });
  }

  private announce(evaluation: ExerciseEvaluation): void {
    const { events, status, cueCode, phase, holdRemainingMs } = evaluation;
    if (events.includes("rep")) {
      const done = events.includes("completed");
      this.audio.playRep();
      this.audio.say(done ? "completed" : repCue(evaluation.reps), { milestone: true });
    } else if (events.includes("aligned")) {
      this.audio.playAligned();
      this.audio.say("hold", { milestone: true });
    } else if (events.includes("resumed")) {
      this.audio.say("hold_on", { urgent: true });
    } else if (events.includes("released")) {
      this.audio.say("released", { milestone: true });
    } else if (events.includes("warning")) {
      this.audio.playWarning();
    }

    const secondsLeft = Math.ceil(holdRemainingMs / 1000);
    if (phase === "HOLDING" && status === "aligned" && secondsLeft < this.lastSecondsLeft) {
      if (secondsLeft <= COUNTDOWN_SECONDS) this.audio.playTick();
    }
    this.lastSecondsLeft = secondsLeft;
    if (status === "warning") this.audio.say(cueCode, { urgent: events.includes("warning") });
    else if (phase === "SETUP" && status === "idle") this.audio.say(cueCode);
  }

  private collectStats(): void {
    if (this.machine) this.finished = [...this.finished, this.machine.stats];
    this.machine = null;
  }

  private completeStep(): void {
    this.collectStats();
    const next = this.store.get().stepIndex + 1;
    if (next >= this.routine.length) {
      void this.finish();
      return;
    }
    this.briefingLeft = BRIEFING_MS;
    this.overlay.guide = null;
    this.overlay.status = "idle";
    this.overlay.problemJoints = [];
    this.store.patch({
      phase: "briefing",
      stepIndex: next,
      evaluation: null,
      briefingSeconds: BRIEFING_MS / 1000,
    });
    this.overlay.sideView = this.currentView === "side";
  }

  private watchLight(brightness: number | null): void {
    if (brightness === null) return;
    this.darkSamples = brightness < LOW_LIGHT_LEVEL ? this.darkSamples + 1 : 0;
    this.store.patch({ lowLight: this.darkSamples >= LOW_LIGHT_SAMPLES });
  }

  /**
   * Settles on a model the device can keep up with while the user still reads the briefing. Once
   * an exercise runs the model never changes: a swap needs a new neutral posture, and by then the
   * user is in the stretch, which would be remembered as sitting upright.
   */
  private watchSpeed(inferenceMs: number): void {
    const { engine } = this;
    if (!engine || this.swapping || this.store.get().ready) return;
    this.speeds.push(inferenceMs);
    const measured = this.speeds.slice(WARM_UP_SAMPLES);
    if (measured.length < CLEARLY_SLOW_SAMPLES) return;
    const clearlySlow = fasterModel(engine.model, Math.min(...measured) / CLEARLY_SLOW_FACTOR);
    if (!clearlySlow && measured.length < SPEED_SAMPLES) return;
    const next = clearlySlow ?? fasterModel(engine.model, median(measured));
    this.speeds = [];
    if (!next) {
      rememberModel(engine.model);
      this.store.patch({ ready: true });
      return;
    }
    this.swapping = true;
    this.createEngine(next)
      .then((faster) => {
        if (this.disposed || !this.engine) return faster.dispose();
        this.engine.dispose();
        this.engine = faster;
        this.smoother.reset();
        this.faceTracker.reset();
      })
      // Slow coaching is still better than none.
      .catch(() => this.store.patch({ ready: true }))
      .finally(() => {
        this.swapping = false;
      });
  }

  private createEngine(
    model: PoseModel,
    onProgress?: (fraction: number) => void,
  ): Promise<PoseEngine> {
    return createPoseEngine({
      model,
      delegate: "GPU",
      purpose: "studio",
      withFace: this.needsFace,
      onProgress,
    });
  }
}

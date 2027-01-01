import { LM, type PoseFrame, type Side } from "@/lib/ai/landmarks";
import { CUES, type CueCode } from "@/lib/content/cues";
import { FRONT_VIEW_MAX_YAW, SIDE_VIEW_MIN_YAW, type Baseline } from "./calibration";
import { extractFeatures, type PoseFeatures } from "./features";
import { angleBetween, clamp } from "./vector";

export const EXERCISE_IDS = [
  "chin-tuck",
  "levator-stretch",
  "w-retraction",
  "chest-opener",
] as const;
export type ExerciseId = (typeof EXERCISE_IDS)[number];

export type ExerciseSide = Side | "both";
export type ExercisePhase = "SETUP" | "ALIGNED" | "HOLDING" | "REST" | "COMPLETED";
export type EvaluationStatus = "idle" | "aligned" | "warning";

/** Judgement of a single pose against the rules of one exercise. */
export interface PoseAssessment {
  status: EvaluationStatus;
  cueCode: CueCode;
  problemJoints: number[];
  /** True when the warning is a shoulder hike, the signature compensation of this app. */
  shoulderHike?: boolean;
  /** Share of the head movement still missing, 0..1. Steers the arrow of the levator stretch. */
  remaining?: HeadRemaining;
}

export interface HeadRemaining {
  turn: number;
  drop: number;
}

export interface ExerciseEvaluation {
  status: EvaluationStatus;
  /** Progress of the current hold, 0..1. */
  progress: number;
  cueCode: CueCode;
  cueTextTh: string;
  problemJoints: number[];
  phase: ExercisePhase;
  /** Completed repetitions. */
  reps: number;
  targetReps: number;
  holdRemainingMs: number;
  restRemainingMs: number;
  /** Side being stretched in this repetition, when the exercise has one. */
  side: Side | null;
  /** Head movement still missing, for the exercise that steers the head. */
  remaining: HeadRemaining | null;
  /** One-shot transitions that happened on this update. */
  events: ExerciseEvent[];
}

export type ExerciseEvent =
  /** The hold of a new repetition started. */
  | "aligned"
  /** Back in position with part of this hold already earned. */
  | "resumed"
  /** Left the position before the hold was complete. */
  | "released"
  | "warning"
  | "rep"
  | "completed";

interface RuleInput {
  features: PoseFeatures;
  baseline: Baseline;
  side: Side;
  /** Widens the green zone once inside it, so borderline poses do not flicker. */
  slack: number;
}

export interface ExerciseDefinition {
  id: ExerciseId;
  view: "front" | "side";
  kind: "stretch" | "activation";
  sided: boolean;
  holdSeconds: number;
  restSeconds: number;
  defaultReps: number;
  assess: (input: RuleInput) => PoseAssessment;
}

const SHOULDER_JOINT: Record<Side, number> = {
  left: LM.LEFT_SHOULDER,
  right: LM.RIGHT_SHOULDER,
};
const ELBOW_JOINT: Record<Side, number> = { left: LM.LEFT_ELBOW, right: LM.RIGHT_ELBOW };
const WRIST_JOINT: Record<Side, number> = { left: LM.LEFT_WRIST, right: LM.RIGHT_WRIST };
const SIDES: readonly Side[] = ["left", "right"];
export const oppositeSide = (side: Side): Side => (side === "left" ? "right" : "left");

const idle = (cueCode: CueCode): PoseAssessment => ({ status: "idle", cueCode, problemJoints: [] });
const aligned = (): PoseAssessment => ({ status: "aligned", cueCode: "hold", problemJoints: [] });
const warning = (cueCode: CueCode, problemJoints: number[]): PoseAssessment => ({
  status: "warning",
  cueCode,
  problemJoints,
});

/* ---------------------------------------------------------------------------------------------
 * Shoulder-hike detection (ยักไหล่)
 * ------------------------------------------------------------------------------------------ */

/** Fraction of the neutral ear-shoulder distance that may be lost before it counts as a shrug. */
export const SHRUG_LIMIT = 0.16;
/** Wider while the head moves, because the head-pose compensation is an approximation. */
export const SHRUG_LIMIT_HEAD_TURNED = 0.24;
/** Raising the arms lifts the shoulder joints by itself, before anyone shrugs. */
export const SHRUG_LIMIT_ARMS_RAISED = 0.22;
/** Extra height of one shoulder over the other, in shoulder widths (about 6 degrees). */
export const SLOPE_HIKE_LIMIT = 0.105;

/**
 * How far a shoulder has risen toward the ear, as a fraction of the neutral distance.
 * Tilting or nodding the head also moves the ears, so the neutral distance is first adjusted
 * for the current head pose: what remains is movement of the shoulder itself.
 */
export function shoulderElevation(features: PoseFeatures, baseline: Baseline, side: Side): number {
  const neutral = side === "left" ? baseline.earShoulderLeft : baseline.earShoulderRight;
  if (neutral <= 0) return 0;
  const roll = ((features.head.roll - baseline.headRoll) * Math.PI) / 180;
  const pitch = ((features.head.pitch - baseline.headPitch) * Math.PI) / 180;
  // Roughly half of a nod comes from the lower neck and carries the ears down with it.
  const headHeight = neutral * Math.cos(roll) * Math.cos(clamp(pitch, -1.2, 1.2) * 0.5);
  const earSwing = baseline.earHalfWidth * Math.sin(roll) * (side === "left" ? -1 : 1);
  return (headHeight + earSwing - features.earShoulderY[side]) / neutral;
}

/** Height one shoulder has gained over the other since calibration, in shoulder widths. */
export function relativeHike(features: PoseFeatures, baseline: Baseline, side: Side): number {
  const change = features.shoulderSlope - baseline.baselineShoulderSlope;
  return side === "left" ? -change : change;
}

export function isShoulderHiked(
  features: PoseFeatures,
  baseline: Baseline,
  side: Side,
  limit: number = SHRUG_LIMIT,
): boolean {
  return (
    shoulderElevation(features, baseline, side) > limit ||
    relativeHike(features, baseline, side) > SLOPE_HIKE_LIMIT
  );
}

function shrugWarning(sides: readonly Side[]): PoseAssessment {
  const cue: CueCode =
    sides.length > 1
      ? "lower_shoulders"
      : sides[0] === "left"
        ? "lower_shoulder_left"
        : "lower_shoulder_right";
  return { ...warning(cue, sides.map((side) => SHOULDER_JOINT[side])), shoulderHike: true };
}

function checkBothShoulders(features: PoseFeatures, baseline: Baseline): PoseAssessment | null {
  const hiked = SIDES.filter((side) =>
    isShoulderHiked(features, baseline, side, SHRUG_LIMIT_ARMS_RAISED),
  );
  return hiked.length > 0 ? shrugWarning(hiked) : null;
}

function checkFrontView(
  features: PoseFeatures,
  needs: "elbows" | "wrists",
): PoseAssessment | null {
  if (!features.upperBodyVisible) return idle("no_body");
  if (features.shoulderYaw > FRONT_VIEW_MAX_YAW) return idle("turn_front");
  const shown = (side: Side) =>
    needs === "wrists" ? features.arms[side].visible : features.arms[side].elbowVisible;
  if (!SIDES.every(shown)) return idle("show_arms");
  return null;
}

/* ---------------------------------------------------------------------------------------------
 * 1. Chin tuck: deep neck flexors
 * ------------------------------------------------------------------------------------------ */

/** Pose models see only half of a real retraction; the 0.07 used before refused correct tucks. */
export const RETRACTION_TARGET = 0.05;
const NOD_LIMIT = 10;
const TRUNK_LEAN_LIMIT = 8;

function assessChinTuck({ features, baseline, slack }: RuleInput): PoseAssessment {
  if (!features.sideViewVisible) return idle("no_body");
  if (features.shoulderYaw < SIDE_VIEW_MIN_YAW - 10 * slack) return idle("turn_side");

  const { sideView } = features;
  const pitchChange = sideView.nosePitch - baseline.headPitch;
  const nodLimit = NOD_LIMIT * (1 + 0.2 * slack);
  if (pitchChange > nodLimit) return warning("chin_no_nod", [LM.NOSE]);
  if (pitchChange < -nodLimit) return warning("chin_no_lift", [LM.NOSE]);

  // Leaning the whole trunk back also moves the ear over the shoulder without any neck work.
  if (
    sideView.trunkLean !== null &&
    baseline.trunkLean !== null &&
    sideView.trunkLean - baseline.trunkLean < -TRUNK_LEAN_LIMIT
  ) {
    return warning("trunk_still", [sideView.shoulderJoint]);
  }

  const retraction = baseline.baselineCVAProxy - sideView.forwardRatio;
  const target = RETRACTION_TARGET * (1 - 0.25 * slack);
  // Users who already sit well stacked have less room to travel.
  const stacked = sideView.forwardRatio <= 0.03 && retraction >= target / 2;
  return retraction >= target || stacked ? aligned() : idle("chin_retract");
}

/* ---------------------------------------------------------------------------------------------
 * 2. Levator scapulae stretch
 * ------------------------------------------------------------------------------------------ */

const HEAD_TURN_MIN = 15;
const HEAD_DROP_MIN = 12;
/**
 * How far the nose travels sideways and down for the same head turn, in shoulder widths. With the
 * head turned, every pose model underestimates how far it is lowered (down to a few degrees of a
 * true 30), while the nose stays within 0.05 of its expected place. Any one measure is enough.
 */
const NOSE_TURN_MIN = 0.11;
const NOSE_DROP_MIN = 0.11;
/** The face model reads about two thirds of a true nod, so 15 degrees shows as 7 and 30 as 20. */
const FACE_TURN_MIN = 12;
const FACE_DROP_MIN = 10;
/** Overstretching has to show in the angle and in the picture, because the angle alone jumps. */
const HEAD_COMBINED_MAX = 78;
const NOSE_TURN_MAX = 0.42;
/**
 * Turning the head throws off the estimated depth of the shoulders, so a body turned away from the
 * camera is recognised by its narrower shoulders instead (0.7 is about 45 degrees).
 */
const BODY_TURNED_WIDTH = 0.7;

/** Nose movement since calibration in shoulder widths. Positive = user's left, and down. */
export function noseTravel(features: PoseFeatures, baseline: Baseline): { x: number; y: number } {
  // Turning along narrows the shoulders and leaning in widens them; neither moves the head.
  const unit = Math.max(features.shoulderWidth, baseline.shoulderWidth);
  return {
    x: features.nose.x / unit - baseline.nose.x,
    y: features.nose.y / unit - baseline.nose.y,
  };
}

/** `side` is the side being stretched: the head turns and looks down toward the other armpit. */
function assessLevatorStretch({ features, baseline, side, slack }: RuleInput): PoseAssessment {
  if (!features.upperBodyVisible) return idle("no_body");
  if (features.shoulderWidth < BODY_TURNED_WIDTH * baseline.shoulderWidth) {
    return idle("turn_front");
  }

  // Anti-cheating: the stretched shoulder must stay down, or the muscle never lengthens.
  if (isShoulderHiked(features, baseline, side, SHRUG_LIMIT_HEAD_TURNED)) {
    return shrugWarning([side]);
  }

  const toward = oppositeSide(side);
  const sign = toward === "left" ? 1 : -1;
  const travel = noseTravel(features, baseline);
  const ease = 1 - 0.2 * slack;
  const combined = angleBetween(features.head.direction, baseline.headDirection);
  if (combined > HEAD_COMBINED_MAX + 6 * slack && sign * travel.x > NOSE_TURN_MAX) {
    return warning("ease_stretch", [LM.NOSE]);
  }

  const face = features.face && baseline.face ? features.face : null;
  const faceTurn = face && baseline.face ? sign * (face.yaw - baseline.face.yaw) : 0;
  const faceDrop = face && baseline.face ? face.pitch - baseline.face.pitch : 0;
  const turned = Math.max(
    faceTurn / FACE_TURN_MIN,
    (sign * (features.head.yaw - baseline.headYaw)) / HEAD_TURN_MIN,
    (sign * travel.x) / NOSE_TURN_MIN,
  );
  const lowered = Math.max(
    faceDrop / FACE_DROP_MIN,
    (features.head.pitch - baseline.headPitch) / HEAD_DROP_MIN,
    travel.y / NOSE_DROP_MIN,
  );
  // Without the face in sight the arrow would start from a guessed nose.
  const faceHidden = features.face === null || features.face?.held === true;
  const remaining = faceHidden
    ? undefined
    : { turn: clamp(1 - turned, 0, 1), drop: clamp(1 - lowered, 0, 1) };
  if (turned < ease) {
    return { ...idle(toward === "left" ? "turn_head_left" : "turn_head_right"), remaining };
  }
  // Turned so far that the face is out of sight: ask for a little less, or nothing can be judged.
  if (lowered < ease && face?.held) return idle("ease_stretch");
  if (lowered < ease) {
    return { ...idle(toward === "left" ? "look_armpit_left" : "look_armpit_right"), remaining };
  }
  return aligned();
}

/* ---------------------------------------------------------------------------------------------
 * 3. W-retraction / wall angel: lower trapezius
 * ------------------------------------------------------------------------------------------ */

const W_ELBOW_TARGET = 90;
const W_ELBOW_TOLERANCE = 25;
const W_ABDUCTION_MIN = 30;
const W_ABDUCTION_MAX = 105;
const W_FOREARM_TOLERANCE = 42;
/** Elbows clearly in front of the chest mean the shoulder blades are not squeezed. */
const W_ELBOW_FORWARD_LIMIT = -0.45;

function assessWRetraction({ features, baseline, slack }: RuleInput): PoseAssessment {
  const view = checkFrontView(features, "wrists");
  if (view) return view;
  const { arms } = features;
  const widen = 1 + 0.2 * slack;

  const armsUp = SIDES.every(
    (side) =>
      arms[side].abduction > W_ABDUCTION_MIN / widen && arms[side].forearmFromVertical < 80,
  );
  const hiked = checkBothShoulders(features, baseline);
  if (hiked) return hiked;
  if (!armsUp) return idle("w_raise");

  const overRaised = SIDES.some((side) => arms[side].abduction > W_ABDUCTION_MAX * widen);
  if (overRaised) return idle("w_raise");

  const bentWrong = SIDES.filter(
    (side) => Math.abs(arms[side].elbowAngle - W_ELBOW_TARGET) > W_ELBOW_TOLERANCE * widen,
  );
  if (bentWrong.length > 0) {
    return slack > 0
      ? warning("w_bend", bentWrong.map((side) => ELBOW_JOINT[side]))
      : idle("w_bend");
  }
  const tipped = SIDES.filter(
    (side) => arms[side].forearmFromVertical > W_FOREARM_TOLERANCE * widen,
  );
  if (tipped.length > 0) {
    return slack > 0
      ? warning("w_forearm_up", tipped.map((side) => WRIST_JOINT[side]))
      : idle("w_forearm_up");
  }
  if (SIDES.some((side) => arms[side].elbowBack < W_ELBOW_FORWARD_LIMIT * widen)) {
    return idle("w_squeeze");
  }
  return aligned();
}

/* ---------------------------------------------------------------------------------------------
 * 4. Chest opener: pectorals
 * ------------------------------------------------------------------------------------------ */

const CHEST_ABDUCTION_MIN = 55;
const CHEST_ABDUCTION_MAX = 118;
const CHEST_ELBOW_MIN = 115;
const CHEST_ELBOW_BACK_MIN = -0.25;
const TWIST_LIMIT = 18;
/** Depth of the shoulder line alone is less certain than its angle over visible hips. */
const TWIST_LIMIT_WITHOUT_HIPS = 22;
const TILT_LIMIT = 9;

function assessChestOpener({ features, baseline, slack }: RuleInput): PoseAssessment {
  // Open arms rarely fit a laptop camera, so the elbows decide and wrists count when visible.
  const view = checkFrontView(features, "elbows");
  if (view) return view;
  const { arms, torso } = features;
  const widen = 1 + 0.2 * slack;
  const shoulders = [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER];

  // Without visible hips, judge the shoulder line against its own calibrated position.
  const twist = torso ? torso.twist : features.shoulderYawSigned - baseline.shoulderYaw;
  const tilt = torso
    ? torso.tilt
    : Math.atan(features.shoulderSlope - baseline.baselineShoulderSlope) * (180 / Math.PI);
  const twistLimit = torso ? TWIST_LIMIT : TWIST_LIMIT_WITHOUT_HIPS;
  if (Math.abs(twist) > twistLimit * widen) return warning("no_twist", shoulders);
  if (Math.abs(tilt) > TILT_LIMIT * widen) return warning("level_shoulders", shoulders);

  const hiked = checkBothShoulders(features, baseline);
  if (hiked) return hiked;

  const raised = SIDES.every(
    (side) =>
      arms[side].abduction > CHEST_ABDUCTION_MIN / widen &&
      arms[side].abduction < CHEST_ABDUCTION_MAX * widen,
  );
  if (!raised) return idle("chest_raise");
  if (SIDES.some((side) => arms[side].visible && arms[side].elbowAngle < CHEST_ELBOW_MIN / widen)) {
    return idle("chest_open");
  }
  if (SIDES.some((side) => arms[side].elbowBack < CHEST_ELBOW_BACK_MIN * widen)) {
    return idle("chest_back");
  }
  return aligned();
}

/* ------------------------------------------------------------------------------------------ */

export const EXERCISES: Record<ExerciseId, ExerciseDefinition> = {
  "chin-tuck": {
    id: "chin-tuck",
    view: "side",
    kind: "activation",
    sided: false,
    holdSeconds: 5,
    restSeconds: 3,
    defaultReps: 6,
    assess: assessChinTuck,
  },
  "levator-stretch": {
    id: "levator-stretch",
    view: "front",
    kind: "stretch",
    sided: true,
    holdSeconds: 15,
    restSeconds: 4,
    defaultReps: 4,
    assess: assessLevatorStretch,
  },
  "w-retraction": {
    id: "w-retraction",
    view: "front",
    kind: "activation",
    sided: false,
    holdSeconds: 5,
    restSeconds: 3,
    defaultReps: 8,
    assess: assessWRetraction,
  },
  "chest-opener": {
    id: "chest-opener",
    view: "front",
    kind: "stretch",
    sided: false,
    holdSeconds: 15,
    restSeconds: 5,
    defaultReps: 3,
    assess: assessChestOpener,
  },
};

export interface ExercisePrescription {
  exerciseId: ExerciseId;
  reps: number;
  side: ExerciseSide;
}

export interface ExerciseStats {
  exerciseId: ExerciseId;
  completedReps: number;
  targetReps: number;
  /** Time spent inside the green zone. */
  alignedMs: number;
  /** Time spent breaking form after having been in position. */
  warningMs: number;
  shoulderHikes: number;
  /** Mean shoulder height difference in degrees, null when never seen from the front. */
  meanShoulderTilt: number | null;
}

/** Alignment must persist this long before the hold begins, so passing through does not count. */
const LOCK_MS = 350;
/**
 * A shorter loss of alignment is measurement noise, not movement: nothing is said, and the time
 * is credited once the pose is back. A real mistake outlasts it and earns nothing.
 */
export const FLICKER_MS = 450;
/** Without alignment for this long the user is considered to have left the position. */
const RELEASE_MS = 1500;
/**
 * Caps a single step so a suspended tab can never complete a hold by itself. Slow devices need up
 * to 800 ms per pose, and a lower cap would make their hold timer run slower than real time.
 */
const MAX_STEP_MS = 800;

/**
 * SETUP -> ALIGNED -> HOLDING -> REST -> (SETUP ...) -> COMPLETED
 *
 * The hold timer only accumulates while the pose is aligned. It pauses when form breaks and keeps
 * what was earned, so users correct their form instead of starting again.
 */
export class ExerciseMachine {
  readonly definition: ExerciseDefinition;
  private phase: ExercisePhase = "SETUP";
  private reps = 0;
  private heldMs = 0;
  private lockMs = 0;
  private unalignedMs = 0;
  private restMs = 0;
  private lastTimestamp: number | null = null;
  private lastStatus: EvaluationStatus = "idle";
  private alignedMs = 0;
  private warningMs = 0;
  private shoulderHikes = 0;
  private wasHiked = false;
  private tiltSum = 0;
  private tiltCount = 0;

  constructor(
    private readonly prescription: ExercisePrescription,
    private baseline: Baseline,
  ) {
    this.definition = EXERCISES[prescription.exerciseId];
  }

  get currentSide(): Side {
    if (this.prescription.side !== "both") return this.prescription.side;
    return this.reps % 2 === 0 ? "left" : "right";
  }

  get holdMs(): number {
    return this.definition.holdSeconds * 1000;
  }

  setBaseline(baseline: Baseline): void {
    this.baseline = baseline;
  }

  update(frame: PoseFrame | null, timestamp: number): ExerciseEvaluation {
    const dt =
      this.lastTimestamp === null
        ? 0
        : clamp(timestamp - this.lastTimestamp, 0, MAX_STEP_MS);
    this.lastTimestamp = timestamp;

    if (this.phase === "COMPLETED") return this.report(idle("completed"), []);

    if (this.phase === "REST") {
      this.restMs += dt;
      if (this.restMs < this.definition.restSeconds * 1000) {
        this.lastStatus = "idle";
        return this.report(idle("rest"), []);
      }
      this.phase = "SETUP";
      this.restMs = 0;
    }

    const features = frame ? extractFeatures(frame) : null;
    const judged = features
      ? this.definition.assess({
          features,
          baseline: this.baseline,
          side: this.currentSide,
          slack: this.phase === "SETUP" ? 0 : 1,
        })
      : idle("no_body");

    const inPosition = this.phase === "ALIGNED" || this.phase === "HOLDING";
    if (judged.status === "aligned") {
      // Back within the flicker window: the interruption was noise, so that time counts.
      const credited = this.unalignedMs <= FLICKER_MS ? dt + this.unalignedMs : dt;
      this.unalignedMs = 0;
      return this.advance(judged, features, credited);
    }

    this.unalignedMs += dt;
    if (inPosition && this.unalignedMs <= FLICKER_MS) return this.report(aligned(), []);

    const events: ExerciseEvent[] = [];
    // Once it outlasts the flicker window, the time held back so far counts as well.
    const heldBack = inPosition && this.unalignedMs - dt <= FLICKER_MS;
    this.track(judged, features, heldBack ? this.unalignedMs : dt);
    if (judged.status === "warning" && this.lastStatus !== "warning") events.push("warning");
    this.lastStatus = judged.status;
    if (this.phase === "ALIGNED") this.phase = "SETUP";
    // Correcting form keeps the phase; leaving the position starts a new approach.
    if (this.phase === "HOLDING" && judged.status === "idle" && this.unalignedMs >= RELEASE_MS) {
      this.phase = "SETUP";
      events.push("released");
    }
    return this.report(judged, events);
  }

  /** One aligned step: lock in first, then earn hold time. */
  private advance(
    assessment: PoseAssessment,
    features: PoseFeatures | null,
    dt: number,
  ): ExerciseEvaluation {
    const events: ExerciseEvent[] = [];
    this.track(assessment, features, dt);
    this.lastStatus = "aligned";
    if (this.phase === "SETUP") {
      this.phase = "ALIGNED";
      this.lockMs = 0;
    } else if (this.phase === "ALIGNED") {
      this.lockMs += dt;
      if (this.lockMs >= LOCK_MS) {
        this.phase = "HOLDING";
        events.push(this.heldMs > 0 ? "resumed" : "aligned");
      }
    } else {
      this.heldMs += dt;
      if (this.heldMs >= this.holdMs) return this.completeRep(events);
    }
    return this.report(assessment, events);
  }

  get stats(): ExerciseStats {
    return {
      exerciseId: this.definition.id,
      completedReps: this.reps,
      targetReps: this.prescription.reps,
      alignedMs: Math.round(this.alignedMs),
      warningMs: Math.round(this.warningMs),
      shoulderHikes: this.shoulderHikes,
      meanShoulderTilt: this.tiltCount > 0 ? this.tiltSum / this.tiltCount : null,
    };
  }

  private track(assessment: PoseAssessment, features: PoseFeatures | null, dt: number): void {
    if (assessment.status === "aligned") this.alignedMs += dt;
    if (assessment.status === "warning") this.warningMs += dt;
    const hiked = assessment.shoulderHike === true;
    if (hiked && !this.wasHiked) this.shoulderHikes += 1;
    this.wasHiked = hiked;
    if (features && this.definition.view === "front" && assessment.status === "aligned") {
      this.tiltSum += Math.abs(Math.atan(features.shoulderSlope)) * (180 / Math.PI);
      this.tiltCount += 1;
    }
  }

  private completeRep(events: ExerciseEvent[]): ExerciseEvaluation {
    this.reps += 1;
    this.heldMs = 0;
    this.unalignedMs = 0;
    this.lastStatus = "idle";
    events.push("rep");
    if (this.reps >= this.prescription.reps) {
      this.phase = "COMPLETED";
      events.push("completed");
      return this.report(idle("completed"), events);
    }
    this.phase = "REST";
    this.restMs = 0;
    return this.report(idle("rest"), events);
  }

  private report(assessment: PoseAssessment, events: ExerciseEvent[]): ExerciseEvaluation {
    return {
      status: assessment.status,
      progress: this.phase === "COMPLETED" ? 1 : clamp(this.heldMs / this.holdMs, 0, 1),
      cueCode: assessment.cueCode,
      cueTextTh: CUES[assessment.cueCode],
      problemJoints: assessment.problemJoints,
      phase: this.phase,
      reps: this.reps,
      targetReps: this.prescription.reps,
      holdRemainingMs: Math.max(0, this.holdMs - this.heldMs),
      restRemainingMs:
        this.phase === "REST"
          ? Math.max(0, this.definition.restSeconds * 1000 - this.restMs)
          : 0,
      side: this.definition.sided ? this.currentSide : null,
      remaining: assessment.remaining ?? null,
      events,
    };
  }
}

/** 0..100 share of in-position time that was spent in good form. */
export function alignmentScore(stats: readonly ExerciseStats[]): number | null {
  const alignedTotal = stats.reduce((sum, item) => sum + item.alignedMs, 0);
  const total = alignedTotal + stats.reduce((sum, item) => sum + item.warningMs, 0);
  return total > 0 ? Math.round((alignedTotal / total) * 100) : null;
}

/** Maps mean shoulder tilt in degrees to 0..100, where level shoulders score 100. */
export function symmetryFromTilt(tiltDegrees: number): number {
  return Math.round(clamp(100 - Math.abs(tiltDegrees) * 8, 0, 100));
}

export function symmetryScore(stats: readonly ExerciseStats[]): number | null {
  const tilts = stats
    .map((item) => item.meanShoulderTilt)
    .filter((tilt): tilt is number => tilt !== null);
  if (tilts.length === 0) return null;
  return symmetryFromTilt(tilts.reduce((sum, tilt) => sum + tilt, 0) / tilts.length);
}

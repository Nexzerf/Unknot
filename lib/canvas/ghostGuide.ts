import { LM, type Side } from "@/lib/ai/landmarks";
import type { Baseline } from "@/lib/biomechanics/calibration";
import {
  RETRACTION_TARGET,
  oppositeSide,
  type ExerciseId,
  type HeadRemaining,
} from "@/lib/biomechanics/exercises";

export interface Point {
  x: number;
  y: number;
}

/** Target outline in planar units (x scaled by aspect, y in image heights). */
export interface GhostShape {
  limbs: Point[][];
  /** Ring to bring one joint into. */
  target: Point | null;
  /** Direction the head still has to move, drawn from the nose and gone once it is there. */
  arrow: [Point, Point] | null;
  /** Limb thickness as a fraction of shoulder width. */
  thickness: number;
  /** Plumb line the ear should move toward (chin tuck). */
  plumb: [Point, Point] | null;
}

const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/** The arrow starts clear of the nose marker. Both in shoulder widths. */
const ARROW_GAP = 0.09;
const ARROW_LENGTH = { min: 0.12, max: 0.34 };

/**
 * Builds the target pose around the user's current shoulders, sized by their own calibrated
 * proportions, so the guide fits every body and follows small shifts in the chair. Nothing here
 * imitates the outline of a head: on a real face it never fits and looks like failed tracking.
 */
export function buildGhost(
  exerciseId: ExerciseId,
  side: Side | null,
  joints: (index: number) => Point,
  baseline: Baseline,
  remaining: HeadRemaining | null,
): GhostShape {
  const leftShoulder = joints(LM.LEFT_SHOULDER);
  const rightShoulder = joints(LM.RIGHT_SHOULDER);
  const mid = {
    x: (leftShoulder.x + rightShoulder.x) / 2,
    y: (leftShoulder.y + rightShoulder.y) / 2,
  };

  if (exerciseId === "chin-tuck") {
    const earX = (joints(LM.LEFT_EAR).x + joints(LM.RIGHT_EAR).x) / 2;
    const facing = joints(LM.NOSE).x >= earX ? 1 : -1;
    // Measured on the side nearest the camera, like the rule that judges this exercise.
    const shoulder = facing === 1 ? rightShoulder : leftShoulder;
    const neck = baseline.neckLength;
    const forward = Math.max(0, baseline.baselineCVAProxy - RETRACTION_TARGET);
    return {
      limbs: [],
      target: {
        x: shoulder.x + facing * forward * neck,
        y: shoulder.y - neck * Math.sqrt(Math.max(0, 1 - forward * forward)),
      },
      arrow: null,
      thickness: 0,
      plumb: [
        { x: shoulder.x, y: shoulder.y },
        { x: shoulder.x, y: shoulder.y - neck * 1.5 },
      ],
    };
  }

  if (exerciseId === "levator-stretch") {
    const shape: GhostShape = { limbs: [], target: null, arrow: null, thickness: 0, plumb: null };
    const amount = remaining ? Math.max(remaining.turn, remaining.drop) : 0;
    if (!remaining || amount <= 0) return shape;
    const unit = baseline.shoulderWidth;
    const sign = oppositeSide(side ?? "left") === "left" ? 1 : -1;
    const x = sign * remaining.turn;
    const y = remaining.drop;
    const size = Math.hypot(x, y);
    const nose = joints(LM.NOSE);
    const along = (distance: number): Point => ({
      x: nose.x + (x / size) * distance * unit,
      y: nose.y + (y / size) * distance * unit,
    });
    const reach = ARROW_LENGTH.min + (ARROW_LENGTH.max - ARROW_LENGTH.min) * amount;
    return { ...shape, arrow: [along(ARROW_GAP), along(ARROW_GAP + reach)] };
  }

  const width = baseline.shoulderWidth;
  const slope = baseline.baselineShoulderSlope * width;
  const left = { x: mid.x + width / 2, y: mid.y + slope / 2 };
  const right = { x: mid.x - width / 2, y: mid.y - slope / 2 };
  const armChain = (shoulder: Point, sign: 1 | -1, upper: number, fore: number): Point[] => {
    // Angles measured from straight down, opening away from the body.
    const elbow = {
      x: shoulder.x + sign * Math.sin(rad(upper)) * width * 0.78,
      y: shoulder.y + Math.cos(rad(upper)) * width * 0.78,
    };
    const wrist = {
      x: elbow.x + sign * Math.sin(rad(fore)) * width * 0.68,
      y: elbow.y + Math.cos(rad(fore)) * width * 0.68,
    };
    return [shoulder, elbow, wrist];
  };

  const [upper, fore] = exerciseId === "w-retraction" ? [58, 158] : [88, 94];
  const leftArm = armChain(left, 1, upper, fore);
  const rightArm = armChain(right, -1, upper, fore);
  return {
    limbs: [[...leftArm].reverse().concat(rightArm)],
    target: null,
    arrow: null,
    thickness: 0.2,
    plumb: null,
  };
}

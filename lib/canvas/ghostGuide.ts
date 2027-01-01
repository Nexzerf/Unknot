import { LM, type Side } from "@/lib/ai/landmarks";
import type { Baseline } from "@/lib/biomechanics/calibration";
import { oppositeSide, type ExerciseId } from "@/lib/biomechanics/exercises";

export interface Point {
  x: number;
  y: number;
}

/** Target outline in planar units (x scaled by aspect, y in image heights). */
export interface GhostShape {
  limbs: Point[][];
  /** Ellipse for the target head position. */
  head: { centre: Point; rx: number; ry: number; rotation: number } | null;
  /** Where the face should point, drawn as a small arc mark. */
  gaze: Point | null;
  /** Limb thickness as a fraction of shoulder width. */
  thickness: number;
  /** Plumb line the ear should move toward (chin tuck). */
  plumb: [Point, Point] | null;
}

const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/**
 * Builds the target pose around the user's current shoulders, sized by their own calibrated
 * proportions, so the guide fits every body and follows small shifts in the chair.
 */
export function buildGhost(
  exerciseId: ExerciseId,
  side: Side | null,
  joints: (index: number) => Point,
  baseline: Baseline,
): GhostShape {
  const leftShoulder = joints(LM.LEFT_SHOULDER);
  const rightShoulder = joints(LM.RIGHT_SHOULDER);
  const mid = {
    x: (leftShoulder.x + rightShoulder.x) / 2,
    y: (leftShoulder.y + rightShoulder.y) / 2,
  };

  if (exerciseId === "chin-tuck") {
    const nose = joints(LM.NOSE);
    const leftEar = joints(LM.LEFT_EAR);
    const rightEar = joints(LM.RIGHT_EAR);
    const earX = (leftEar.x + rightEar.x) / 2;
    const facing = nose.x >= earX ? 1 : -1;
    const neck = baseline.neckLength;
    // Target ear position: the calibrated offset minus the retraction the exercise asks for.
    const forward = Math.max(0, baseline.baselineCVAProxy - 0.1);
    const ear = {
      x: mid.x + facing * forward * neck,
      y: mid.y - neck * Math.sqrt(Math.max(0, 1 - forward * forward)),
    };
    return {
      limbs: [],
      head: {
        centre: { x: ear.x + facing * neck * 0.14, y: ear.y - neck * 0.12 },
        rx: neck * 0.56,
        ry: neck * 0.68,
        rotation: 0,
      },
      gaze: null,
      thickness: 0.2,
      plumb: [
        { x: mid.x, y: mid.y },
        { x: mid.x, y: mid.y - neck * 1.5 },
      ],
    };
  }

  const width = baseline.shoulderWidth;
  const slope = baseline.baselineShoulderSlope * width;
  const left = { x: mid.x + width / 2, y: mid.y + slope / 2 };
  const right = { x: mid.x - width / 2, y: mid.y - slope / 2 };
  const neckHeight = baseline.baselineEarShoulderY * width;
  const headRadius = { rx: width * 0.25, ry: width * 0.33 };

  const upright = {
    centre: { x: mid.x, y: mid.y - neckHeight },
    ...headRadius,
    rotation: 0,
  };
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

  if (exerciseId === "levator-stretch") {
    const toward = oppositeSide(side ?? "left");
    const sign = toward === "left" ? 1 : -1;
    const tilt = sign * 16;
    const centre = {
      x: mid.x + Math.sin(rad(tilt)) * neckHeight + sign * width * 0.05,
      y: mid.y - Math.cos(rad(tilt)) * neckHeight * 0.9,
    };
    return {
      limbs: [[right, left]],
      head: { centre, ...headRadius, rotation: rad(tilt) },
      gaze: { x: centre.x + sign * headRadius.rx * 0.95, y: centre.y + headRadius.ry * 0.75 },
      thickness: 0.2,
      plumb: null,
    };
  }

  const [upper, fore] = exerciseId === "w-retraction" ? [58, 158] : [88, 94];
  const leftArm = armChain(left, 1, upper, fore);
  const rightArm = armChain(right, -1, upper, fore);
  return {
    limbs: [[...leftArm].reverse().concat(rightArm)],
    head: upright,
    gaze: null,
    thickness: 0.2,
    plumb: null,
  };
}

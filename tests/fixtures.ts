import { LANDMARK_COUNT, LM, type Landmark, type PoseFrame, type Side } from "@/lib/ai/landmarks";
import { buildBaseline, type Baseline, type BaselineView } from "@/lib/biomechanics/calibration";
import { extractFeatures } from "@/lib/biomechanics/features";

interface P {
  x: number;
  y: number;
  z: number;
}

export interface SyntheticPose {
  /** Degrees; positive = face toward the user's left. */
  headYaw?: number;
  /** Degrees; positive = looking down. */
  headPitch?: number;
  /** Degrees; positive = tilt to the left shoulder. */
  headRoll?: number;
  /** Metres the head translates toward the camera (front) or forward (side). */
  headForward?: number;
  /** Metres each shoulder is lifted. */
  hike?: Partial<Record<Side, number>>;
  /** Hanging arms, W shape, or arms open. */
  arms?: "down" | "w" | "open";
  /** Degrees of elbow flexion used by the W pose. */
  elbowAngle?: number;
  /** Degrees the shoulder girdle twists over the hips. */
  twist?: number;
  /** 0 = facing the camera, 90 = facing image left. */
  bodyYaw?: number;
  /** Degrees; positive = trunk leaning forward. */
  trunkLean?: number;
  hipsVisible?: boolean;
  timestamp?: number;
  /** Drop 3D landmarks to exercise the 2D fallback. */
  withoutWorld?: boolean;
}

const rad = (degrees: number): number => (degrees * Math.PI) / 180;
const rotY = (p: P, degrees: number): P => {
  const a = rad(degrees);
  return { x: p.x * Math.cos(a) - p.z * Math.sin(a), y: p.y, z: p.x * Math.sin(a) + p.z * Math.cos(a) };
};
/** Positive pitch moves a point in front of the body (negative z) downward. */
const rotX = (p: P, degrees: number): P => {
  const a = rad(degrees);
  return { x: p.x, y: p.y * Math.cos(a) - p.z * Math.sin(a), z: p.y * Math.sin(a) + p.z * Math.cos(a) };
};
const rotZ = (p: P, degrees: number): P => {
  const a = rad(degrees);
  return { x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a), z: p.z };
};
const add = (a: P, b: P): P => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });

/**
 * A seated adult in metres, using MediaPipe's axes: +x = user's left, +y = down, -z = toward the
 * camera. Projected orthographically so 2D and 3D agree.
 */
export function syntheticFrame(pose: SyntheticPose = {}): PoseFrame {
  const aspect = 16 / 9;
  const shoulderY = -0.5;
  const neckBase: P = { x: 0, y: shoulderY - 0.02, z: 0 };
  const headCentre: P = { x: 0, y: shoulderY - 0.17, z: -(pose.headForward ?? 0) };

  const orientHead = (p: P): P => {
    const turned = rotY(p, pose.headYaw ?? 0);
    return rotZ(rotX(turned, pose.headPitch ?? 0), pose.headRoll ?? 0);
  };
  // Half of any nod and all of a side tilt happens around the base of the neck.
  const swing = (p: P): P =>
    add(neckBase, rotZ(rotX({ x: p.x, y: p.y - neckBase.y, z: p.z }, (pose.headPitch ?? 0) / 2), pose.headRoll ?? 0));
  const head = (p: P): P => add(swing(headCentre), orientHead(p));

  const shoulder = (side: Side): P => {
    const sign = side === "left" ? 1 : -1;
    const base = rotY({ x: 0.18 * sign, y: 0, z: 0 }, pose.twist ?? 0);
    return { x: base.x, y: shoulderY - (pose.hike?.[side] ?? 0), z: base.z };
  };
  const arm = (side: Side): { elbow: P; wrist: P } => {
    const sign = side === "left" ? 1 : -1;
    const s = shoulder(side);
    const style = pose.arms ?? "down";
    if (style === "down") {
      return {
        elbow: add(s, { x: 0.03 * sign, y: 0.28, z: 0 }),
        wrist: add(s, { x: 0.05 * sign, y: 0.52, z: -0.05 }),
      };
    }
    if (style === "open") {
      return {
        elbow: add(s, { x: 0.27 * sign, y: 0.03, z: 0.03 }),
        wrist: add(s, { x: 0.5 * sign, y: -0.03, z: 0.02 }),
      };
    }
    // W: upper arm 55 degrees from the side, forearm raised to the requested elbow angle.
    const upper: P = { x: Math.sin(rad(55)) * 0.28 * sign, y: Math.cos(rad(55)) * 0.28, z: 0.02 };
    const elbow = add(s, upper);
    const back: P = { x: -upper.x, y: -upper.y, z: 0 };
    const scale = 0.25 / Math.hypot(back.x, back.y);
    const forearm = rotZ(
      { x: back.x * scale, y: back.y * scale, z: 0 },
      (pose.elbowAngle ?? 90) * sign,
    );
    return { elbow, wrist: add(elbow, forearm) };
  };

  const points = new Map<number, P>([
    [LM.NOSE, head({ x: 0, y: 0.01, z: -0.11 })],
    [LM.LEFT_EAR, head({ x: 0.075, y: 0, z: 0 })],
    [LM.RIGHT_EAR, head({ x: -0.075, y: 0, z: 0 })],
    [LM.LEFT_SHOULDER, shoulder("left")],
    [LM.RIGHT_SHOULDER, shoulder("right")],
    [LM.LEFT_ELBOW, arm("left").elbow],
    [LM.RIGHT_ELBOW, arm("right").elbow],
    [LM.LEFT_WRIST, arm("left").wrist],
    [LM.RIGHT_WRIST, arm("right").wrist],
    [LM.LEFT_HIP, { x: 0.12, y: 0, z: 0 }],
    [LM.RIGHT_HIP, { x: -0.12, y: 0, z: 0 }],
  ]);

  const world: Landmark[] = [];
  const landmarks: Landmark[] = [];
  const scale = 0.9;
  for (let index = 0; index < LANDMARK_COUNT; index += 1) {
    let p = points.get(index) ?? { x: 0, y: 0, z: 0 };
    if (pose.trunkLean) p = rotX(p, pose.trunkLean);
    p = rotY(p, pose.bodyYaw ?? 0);
    const isHip = index === LM.LEFT_HIP || index === LM.RIGHT_HIP;
    const visibility = isHip && pose.hipsVisible === false ? 0.1 : 0.98;
    world.push({ ...p, visibility });
    landmarks.push({
      x: 0.5 + (p.x * scale) / aspect,
      y: 0.85 + p.y * scale,
      z: (p.z * scale) / aspect,
      visibility,
    });
  }
  return {
    landmarks,
    world: pose.withoutWorld ? null : world,
    aspect,
    timestamp: pose.timestamp ?? 0,
  };
}

export function baselineFrom(pose: SyntheticPose = {}, view: BaselineView = "front"): Baseline {
  const features = extractFeatures(syntheticFrame(pose));
  if (!features) throw new Error("fixture pose could not be measured");
  return buildBaseline([features], view);
}

/** Small deterministic generator so noise tests never flake. */
export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

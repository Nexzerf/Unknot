import { LM, type FaceDirection, type Landmark, type PoseFrame, type Side } from "@/lib/ai/landmarks";
import { RAD_TO_DEG, angleBetween, jointAngle, length, midpoint, sub, type Vec3 } from "./vector";

export const MIN_VISIBILITY = 0.5;
/** At a desk the model often guesses hips it cannot see, and a guessed hip line reads as a twist. */
const MIN_HIP_VISIBILITY = 0.65;
/**
 * Raised arms against a plain wall are located well but reported with low confidence (0.35 to 0.5
 * for correct positions). Guesses below this, or outside the picture, are still refused.
 */
const MIN_ARM_VISIBILITY = 0.3;
const MIN_SHOULDER_WIDTH = 0.02;

export interface HeadPose {
  /** Degrees. Positive = face turned toward the user's left. */
  yaw: number;
  /** Degrees. Positive = face pointing down. */
  pitch: number;
  /** Degrees. Positive = head tilted toward the left shoulder. */
  roll: number;
  direction: Vec3;
}

export interface ArmFeatures {
  /** Interior elbow angle (shoulder-elbow-wrist). */
  elbowAngle: number;
  /** Upper-arm abduction away from the side of the torso. 0 = hanging, 90 = horizontal. */
  abduction: number;
  /** Forearm angle from straight up. 0 = wrist directly above the elbow. */
  forearmFromVertical: number;
  /** Elbow depth relative to its shoulder, in shoulder widths. Positive = drawn back. */
  elbowBack: number;
  elbowVisible: boolean;
  /** Elbow and wrist are both in view. */
  visible: boolean;
}

export interface SideViewFeatures {
  side: Side;
  /** +1 when the user faces image right, -1 when facing image left. */
  facing: 1 | -1;
  /** Forward offset of the ear over the shoulder divided by ear-shoulder distance. */
  forwardRatio: number;
  /** Ear-to-shoulder distance in units of image height. */
  neckLength: number;
  /** Degrees the nose sits below the ear line. */
  nosePitch: number;
  /** Trunk lean in degrees, null when the hip is out of frame. Positive = leaning forward. */
  trunkLean: number | null;
  earJoint: number;
  shoulderJoint: number;
}

export interface PoseFeatures {
  /** 2D shoulder width in units of image height. */
  shoulderWidth: number;
  /** Vertical ear-to-shoulder distance divided by shoulder width, per side. */
  earShoulderY: Record<Side, number>;
  /** (left shoulder y - right shoulder y) / shoulder width. Positive = left shoulder lower. */
  shoulderSlope: number;
  /** Half the distance between the ears divided by shoulder width. */
  earHalfWidth: number;
  /** Head depth in front of the shoulders, in shoulder widths (front view). */
  cvaProxy: number;
  head: HeadPose;
  /** Direction from the face model, more reliable than `head` when available. */
  face: FaceDirection | null | undefined;
  /** Nose relative to the middle of the shoulders, in units of image height. +x = user's left. */
  nose: { x: number; y: number };
  /** 0 = shoulders square to the camera, 90 = side-on. Unsigned. */
  shoulderYaw: number;
  /** Signed yaw of the shoulder line, used for torso twist without hips. */
  shoulderYawSigned: number;
  /** Shoulder line versus hip line; null when the hips are out of frame. */
  torso: { twist: number; tilt: number } | null;
  arms: Record<Side, ArmFeatures>;
  sideView: SideViewFeatures;
  upperBodyVisible: boolean;
  sideViewVisible: boolean;
}

/** Image landmarks with x scaled to the same unit as y, so distances and angles are true. */
function toPlanar(point: Landmark, aspect: number): Vec3 {
  return { x: point.x * aspect, y: point.y, z: point.z * aspect };
}

const visible = (point: Landmark | undefined): boolean =>
  point !== undefined && point.visibility >= MIN_VISIBILITY;

const hipUsable = (point: Landmark): boolean =>
  point.visibility >= MIN_HIP_VISIBILITY &&
  point.x > 0 &&
  point.x < 1 &&
  point.y > 0 &&
  point.y < 0.98;

const UP: Vec3 = { x: 0, y: -1, z: 0 };
/** Shortest projected forearm, in shoulder widths, whose slope can be read from the picture. */
const MIN_FOREARM_LENGTH = 0.35;

const armVisible = (point: Landmark): boolean =>
  point.visibility >= MIN_ARM_VISIBILITY && inFrame(point);

const inFrame = (point: Landmark): boolean =>
  point.x > -0.05 && point.x < 1.05 && point.y > -0.05 && point.y < 1.05;

/** Signed angle of the right-to-left vector around the vertical axis, in degrees. */
function yawOf(rightToLeft: Vec3): number {
  return Math.atan2(rightToLeft.z, rightToLeft.x) * RAD_TO_DEG;
}

function tiltOf(rightToLeft: Vec3): number {
  return Math.atan2(rightToLeft.y, Math.abs(rightToLeft.x)) * RAD_TO_DEG;
}

function wrapDegrees(angle: number): number {
  return ((((angle + 180) % 360) + 360) % 360) - 180;
}

/**
 * Derives every measurement the coaching rules use from one pose.
 * Joint angles and depth use 3D world landmarks, falling back to image landmarks when the
 * model returns none. Vertical shoulder measures stay in 2D, where the camera is most precise.
 */
export function extractFeatures(frame: PoseFrame): PoseFeatures | null {
  const { landmarks, world, aspect } = frame;
  if (landmarks.length <= LM.RIGHT_HIP) return null;

  const image = (index: number): Vec3 => toPlanar(landmarks[index], aspect);
  const space = (index: number): Vec3 => (world ? world[index] : image(index));

  const leftShoulder2d = image(LM.LEFT_SHOULDER);
  const rightShoulder2d = image(LM.RIGHT_SHOULDER);
  const projectedWidth = Math.hypot(
    leftShoulder2d.x - rightShoulder2d.x,
    leftShoulder2d.y - rightShoulder2d.y,
  );
  if (!Number.isFinite(projectedWidth)) return null;
  // Side-on, both shoulders project to nearly the same point. Floor the divisor so the side-view
  // measures stay usable; front-view rules reject that pose by yaw before reading these ratios.
  const shoulderWidth = Math.max(projectedWidth, MIN_SHOULDER_WIDTH);

  const leftEar2d = image(LM.LEFT_EAR);
  const rightEar2d = image(LM.RIGHT_EAR);

  const leftShoulder = space(LM.LEFT_SHOULDER);
  const rightShoulder = space(LM.RIGHT_SHOULDER);
  const shoulderLine = sub(leftShoulder, rightShoulder);
  const shoulderWidth3d = Math.max(length(shoulderLine), 1e-6);
  const shoulderMid = midpoint(leftShoulder, rightShoulder);

  const leftEar = space(LM.LEFT_EAR);
  const rightEar = space(LM.RIGHT_EAR);
  const earMid = midpoint(leftEar, rightEar);
  const earLine = sub(leftEar, rightEar);
  const faceVector = sub(space(LM.NOSE), earMid);
  const faceLength = Math.max(length(faceVector), 1e-6);
  const direction = {
    x: faceVector.x / faceLength,
    y: faceVector.y / faceLength,
    z: faceVector.z / faceLength,
  };

  const hipsVisible = hipUsable(landmarks[LM.LEFT_HIP]) && hipUsable(landmarks[LM.RIGHT_HIP]);

  const hipLine = sub(space(LM.LEFT_HIP), space(LM.RIGHT_HIP));
  const torsoDown: Vec3 = hipsVisible
    ? sub(midpoint(space(LM.LEFT_HIP), space(LM.RIGHT_HIP)), shoulderMid)
    : { x: 0, y: 1, z: 0 };

  // The picture shows the slope of a forearm to a few degrees, while estimated depth adds up to 30.
  // Only a forearm pointing at the camera, too short to measure, needs the 3D angle.
  const forearmAngle = (elbow: Vec3, wrist: Vec3, angle3d: number): number => {
    const x = wrist.x - elbow.x;
    const up = elbow.y - wrist.y;
    return Math.hypot(x, up) < MIN_FOREARM_LENGTH * shoulderWidth
      ? angle3d
      : Math.abs(Math.atan2(x, up)) * RAD_TO_DEG;
  };

  const arm = (shoulder: number, elbow: number, wrist: number): ArmFeatures => {
    const s = space(shoulder);
    const e = space(elbow);
    const w = space(wrist);
    const elbowVisible = armVisible(landmarks[elbow]);
    return {
      elbowAngle: jointAngle(s, e, w),
      abduction: angleBetween(sub(e, s), torsoDown),
      forearmFromVertical: forearmAngle(image(elbow), image(wrist), angleBetween(sub(w, e), UP)),
      elbowBack: (e.z - s.z) / shoulderWidth3d,
      elbowVisible,
      visible: elbowVisible && armVisible(landmarks[wrist]),
    };
  };

  const earShoulderY = {
    left: (leftShoulder2d.y - leftEar2d.y) / shoulderWidth,
    right: (rightShoulder2d.y - rightEar2d.y) / shoulderWidth,
  };

  const shouldersVisible =
    visible(landmarks[LM.LEFT_SHOULDER]) && visible(landmarks[LM.RIGHT_SHOULDER]);

  return {
    shoulderWidth,
    earShoulderY,
    shoulderSlope: (leftShoulder2d.y - rightShoulder2d.y) / shoulderWidth,
    earHalfWidth:
      Math.hypot(leftEar2d.x - rightEar2d.x, leftEar2d.y - rightEar2d.y) / (2 * shoulderWidth),
    cvaProxy: (shoulderMid.z - earMid.z) / shoulderWidth3d,
    head: {
      yaw: Math.atan2(direction.x, -direction.z) * RAD_TO_DEG,
      pitch: Math.asin(Math.max(-1, Math.min(1, direction.y))) * RAD_TO_DEG,
      roll: Math.atan2(earLine.y, Math.hypot(earLine.x, earLine.z)) * RAD_TO_DEG,
      direction,
    },
    face: frame.face,
    nose: {
      x: image(LM.NOSE).x - (leftShoulder2d.x + rightShoulder2d.x) / 2,
      y: image(LM.NOSE).y - (leftShoulder2d.y + rightShoulder2d.y) / 2,
    },
    shoulderYaw: Math.atan2(Math.abs(shoulderLine.z), Math.abs(shoulderLine.x)) * RAD_TO_DEG,
    shoulderYawSigned: yawOf(shoulderLine),
    torso: hipsVisible
      ? {
          twist: wrapDegrees(yawOf(shoulderLine) - yawOf(hipLine)),
          tilt:
            tiltOf(sub(leftShoulder2d, rightShoulder2d)) -
            tiltOf(sub(image(LM.LEFT_HIP), image(LM.RIGHT_HIP))),
        }
      : null,
    arms: {
      left: arm(LM.LEFT_SHOULDER, LM.LEFT_ELBOW, LM.LEFT_WRIST),
      right: arm(LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW, LM.RIGHT_WRIST),
    },
    sideView: extractSideView(frame, image),
    upperBodyVisible:
      visible(landmarks[LM.NOSE]) && shouldersVisible && inFrame(landmarks[LM.NOSE]),
    sideViewVisible:
      visible(landmarks[LM.NOSE]) &&
      (visible(landmarks[LM.LEFT_EAR]) || visible(landmarks[LM.RIGHT_EAR])) &&
      (visible(landmarks[LM.LEFT_SHOULDER]) || visible(landmarks[LM.RIGHT_SHOULDER])),
  };
}

function extractSideView(frame: PoseFrame, image: (index: number) => Vec3): SideViewFeatures {
  const { landmarks } = frame;
  const nose = image(LM.NOSE);
  // Facing image right always shows the camera the right side. Estimated depth is much noisier
  // than the nose position and made the measured side flip back and forth.
  const facing: 1 | -1 = nose.x >= midpoint(image(LM.LEFT_EAR), image(LM.RIGHT_EAR)).x ? 1 : -1;
  const side: Side = facing === 1 ? "right" : "left";
  const earJoint = side === "left" ? LM.LEFT_EAR : LM.RIGHT_EAR;
  const shoulderJoint = side === "left" ? LM.LEFT_SHOULDER : LM.RIGHT_SHOULDER;
  const hipJoint = side === "left" ? LM.LEFT_HIP : LM.RIGHT_HIP;

  const ear = image(earJoint);
  const shoulder = image(shoulderJoint);
  const hip = image(hipJoint);
  const earShoulder = Math.max(Math.hypot(ear.x - shoulder.x, ear.y - shoulder.y), 1e-6);

  return {
    side,
    facing,
    forwardRatio: (facing * (ear.x - shoulder.x)) / earShoulder,
    neckLength: earShoulder,
    nosePitch: Math.atan2(nose.y - ear.y, Math.abs(nose.x - ear.x)) * RAD_TO_DEG,
    trunkLean: hipUsable(landmarks[hipJoint])
      ? Math.atan2(facing * (shoulder.x - hip.x), hip.y - shoulder.y) * RAD_TO_DEG
      : null,
    earJoint,
    shoulderJoint,
  };
}

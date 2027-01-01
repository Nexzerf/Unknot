/** MediaPipe Pose landmark indices used by Unknot. Left/right are anatomical (the user's own). */
export const LM = {
  NOSE: 0,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
} as const;

export const TRACKED_JOINTS: readonly number[] = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24];
export const LANDMARK_COUNT = 33;

export type Side = "left" | "right";

export interface Landmark {
  x: number;
  y: number;
  z: number;
  visibility: number;
}

/**
 * One detected pose.
 * - `landmarks`: normalized image coordinates (0..1), not mirrored.
 * - `world`: metres, hip-centred. +x = image right (user's left), +y = down, -z = toward camera.
 */
export interface PoseFrame {
  landmarks: Landmark[];
  world: Landmark[] | null;
  /** Source width / height, needed to measure distances in normalized image space. */
  aspect: number;
  /** Milliseconds on a monotonic clock. */
  timestamp: number;
  /**
   * Where the face points. Null: a face seen earlier is out of sight. Absent: not looked for, or
   * never found, so nothing may depend on it.
   */
  face?: FaceDirection | null;
}

/** Degrees. Positive yaw = toward the user's left, positive pitch = down. */
export interface FaceDirection {
  yaw: number;
  pitch: number;
  /** The face is out of sight and this is its last known direction. */
  held?: boolean;
}

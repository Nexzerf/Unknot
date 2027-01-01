import type { FaceDirection, PoseFrame } from "./landmarks";

const DEGREES = 180 / Math.PI;
const SMOOTH_MS = 120;
/** Only a face that was already turned or lowered can have left the view by moving further. */
const AWAY_DEGREES = 15;
/** Longer than any hold, so a stretch is never cut short because the face is hidden. */
const MAX_HOLD_MS = 25_000;
/** How long a movement is assumed to go on after the face disappears, and its fastest pace. */
const CARRY_ON_MS = 700;
const MAX_DEGREES_PER_MS = 0.06;
/**
 * On a head lowered this far the model sometimes takes the forehead for a face, 20 degrees or more
 * off. After losing such a face, only one that is back near rest, or still where it was, counts.
 */
const DEEP_DEGREES = 15;
const BACK_DEGREES = 9;
const SAME_DEGREES = 12;
const BACK_CONFIRM_MS = 250;
/** A body missing for longer than this has left, rather than flickered. */
const GONE_MS = 3000;

/**
 * Reads the direction of the face from MediaPipe's column-major facial transformation matrix,
 * whose third column is the forward axis with y up and z toward the camera.
 */
export function directionFromMatrix(matrix: ArrayLike<number>): FaceDirection | null {
  const x = matrix[8];
  const y = matrix[9];
  const z = matrix[10];
  const size = Math.hypot(x, y, z);
  if (!Number.isFinite(size) || size < 1e-6) return null;
  return {
    yaw: Math.atan2(x, z) * DEGREES,
    pitch: Math.asin(Math.max(-1, Math.min(1, -y / size))) * DEGREES,
  };
}

const apart = (a: FaceDirection, b: FaceDirection): number =>
  Math.hypot(a.yaw - b.yaw, a.pitch - b.pitch);

const clampSpeed = (speed: number): number =>
  Math.max(-MAX_DEGREES_PER_MS, Math.min(MAX_DEGREES_PER_MS, speed));

/**
 * Smooths the direction of the face and remembers it when a deep stretch hides the face. The face
 * model finds a face again as soon as it comes back up, which ends the memory.
 */
export class FaceTracker {
  private last: FaceDirection | null = null;
  private rest: FaceDirection | null = null;
  /** Degrees per millisecond when the face was last seen. */
  private speed = { yaw: 0, pitch: 0 };
  private seenAt = 0;
  private deep = false;
  private backSince: number | null = null;
  private bodyAt = 0;

  apply(frame: PoseFrame | null): PoseFrame | null {
    if (!frame) return null;
    const { timestamp, face } = frame;
    if (timestamp - this.bodyAt > GONE_MS) this.last = null;
    this.bodyAt = timestamp;
    const trusted = face && this.isTrusted(face, timestamp) ? face : null;
    return { ...frame, face: trusted ? this.see(trusted, timestamp) : this.remember(timestamp) };
  }

  reset(): void {
    this.last = null;
    this.rest = null;
    this.deep = false;
  }

  private isTrusted(face: FaceDirection, timestamp: number): boolean {
    const { rest, last } = this;
    if (!this.deep || !rest || !last) return true;
    if (apart(face, last) < SAME_DEGREES) return true;
    if (apart(face, rest) >= BACK_DEGREES) {
      this.backSince = null;
      return false;
    }
    this.backSince ??= timestamp;
    return timestamp - this.backSince >= BACK_CONFIRM_MS;
  }

  private see(face: FaceDirection, timestamp: number): FaceDirection {
    const { last } = this;
    const dt = timestamp - this.seenAt;
    this.seenAt = timestamp;
    this.deep = false;
    this.backSince = null;
    this.speed = { yaw: 0, pitch: 0 };
    if (!last) this.last = face;
    else if (dt > 0) {
      const blend = 1 - Math.exp(-dt / SMOOTH_MS);
      this.last = {
        yaw: last.yaw + (face.yaw - last.yaw) * blend,
        pitch: last.pitch + (face.pitch - last.pitch) * blend,
      };
      this.speed = {
        yaw: clampSpeed((this.last.yaw - last.yaw) / dt),
        pitch: clampSpeed((this.last.pitch - last.pitch) / dt),
      };
    }
    const seen = this.last ?? face;
    this.rest ??= seen;
    return seen;
  }

  private remember(timestamp: number): FaceDirection | null | undefined {
    const { last, rest, speed } = this;
    if (!rest) return undefined;
    const hiddenFor = timestamp - this.seenAt;
    if (!last || hiddenFor > MAX_HOLD_MS) {
      this.deep = false;
      return null;
    }
    // A slow device may see the face only once on its way down, so the movement is carried on.
    const carried = Math.min(hiddenFor, CARRY_ON_MS);
    const yaw = last.yaw + speed.yaw * carried;
    const pitch = last.pitch + speed.pitch * carried;
    const remembered = { yaw, pitch, held: true };
    if (apart(remembered, rest) < AWAY_DEGREES) return null;
    this.deep = pitch - rest.pitch >= DEEP_DEGREES;
    return remembered;
  }
}

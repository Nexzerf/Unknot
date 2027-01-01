import type { PoseFrame } from "@/lib/ai/landmarks";

/** A joint appears once the model is sure of it and stays until the model has clearly lost it. */
export const SHOW_VISIBILITY = 0.65;
export const HIDE_VISIBILITY = 0.45;
/** How far past the last pose the overlay may look ahead. */
const MAX_LOOKAHEAD_MS = 110;
/** Below the first speed (frame heights per second) nothing is predicted; above the second, fully. */
const STILL_SPEED = 0.06;
const MOVING_SPEED = 0.3;
const VELOCITY_MS = 70;
const GLIDE_MS = 45;

/** Frame-rate independent easing toward a target. */
export const ease = (current: number, target: number, dt: number, timeConstant: number): number =>
  current + (target - current) * (1 - Math.exp(-dt / timeConstant));

/**
 * One drawn joint. Poses arrive 10 to 30 times a second and describe a frame that is already
 * history, so a moving joint is carried along its path to where the body is now.
 */
export class JointMotion {
  x = 0;
  y = 0;
  alpha = 0;
  warn = 0;
  private shown = false;
  private target = { x: 0, y: 0 };
  private velocity = { x: 0, y: 0 };
  private poseTime: number | null = null;

  /** @param time same clock as `frame.timestamp` */
  advance(frame: PoseFrame | null, index: number, dt: number, time: number): void {
    const point = frame?.landmarks[index];
    const inView =
      point !== undefined && point.x > -0.02 && point.x < 1.02 && point.y > -0.02 && point.y < 1.02;
    const wasShown = this.shown;
    this.shown =
      inView && point.visibility >= (wasShown ? HIDE_VISIBILITY : SHOW_VISIBILITY);

    if (this.shown && point && frame) {
      this.receive(point.x * frame.aspect, point.y, frame.timestamp, !wasShown);
      const speed = Math.hypot(this.velocity.x, this.velocity.y);
      const trust = Math.min(
        Math.max((speed - STILL_SPEED) / (MOVING_SPEED - STILL_SPEED), 0),
        1,
      );
      const age = Math.min(Math.max(time - frame.timestamp, 0) + GLIDE_MS, MAX_LOOKAHEAD_MS);
      const x = this.target.x + (this.velocity.x * trust * age) / 1000;
      const y = this.target.y + (this.velocity.y * trust * age) / 1000;
      const jump = this.alpha < 0.05;
      this.x = jump ? x : ease(this.x, x, dt, GLIDE_MS);
      this.y = jump ? y : ease(this.y, y, dt, GLIDE_MS);
    }
    this.alpha = ease(this.alpha, this.shown ? 1 : 0, dt, 140);
  }

  private receive(x: number, y: number, timestamp: number, fresh: boolean): void {
    if (timestamp === this.poseTime) return;
    const dt = this.poseTime === null ? 0 : timestamp - this.poseTime;
    if (fresh || dt <= 0 || dt > 500) this.velocity = { x: 0, y: 0 };
    else {
      this.velocity.x = ease(this.velocity.x, ((x - this.target.x) / dt) * 1000, dt, VELOCITY_MS);
      this.velocity.y = ease(this.velocity.y, ((y - this.target.y) / dt) * 1000, dt, VELOCITY_MS);
    }
    this.target = { x, y };
    this.poseTime = timestamp;
  }
}

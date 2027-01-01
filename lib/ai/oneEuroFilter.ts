import { LANDMARK_COUNT, TRACKED_JOINTS, type Landmark, type PoseFrame } from "./landmarks";

export interface OneEuroOptions {
  /** Cutoff (Hz) at rest. Lower = smoother but laggier. */
  minCutoff: number;
  /** How quickly the cutoff opens up with speed. Higher = more responsive. */
  beta: number;
  /** Cutoff (Hz) for the derivative estimate. */
  dCutoff: number;
}

function smoothingFactor(cutoff: number, dt: number): number {
  const r = 2 * Math.PI * cutoff * dt;
  return r / (r + 1);
}

/** One-Euro filter (Casiez et al., CHI 2012) for a single scalar signal. */
export class OneEuroFilter {
  private readonly options: OneEuroOptions;
  private value: number | null = null;
  private derivative = 0;
  private lastTime = 0;

  constructor(options: Partial<OneEuroOptions> = {}) {
    this.options = { minCutoff: 1, beta: 0, dCutoff: 1, ...options };
  }

  /** @param timestamp milliseconds */
  filter(raw: number, timestamp: number): number {
    if (!Number.isFinite(raw)) return this.value ?? 0;
    if (this.value === null) {
      this.value = raw;
      this.lastTime = timestamp;
      return raw;
    }
    const dt = (timestamp - this.lastTime) / 1000;
    if (dt <= 0) return this.value;
    this.lastTime = timestamp;

    const rawDerivative = (raw - this.value) / dt;
    const dAlpha = smoothingFactor(this.options.dCutoff, dt);
    this.derivative += dAlpha * (rawDerivative - this.derivative);

    const cutoff = this.options.minCutoff + this.options.beta * Math.abs(this.derivative);
    this.value += smoothingFactor(cutoff, dt) * (raw - this.value);
    return this.value;
  }

  reset(): void {
    this.value = null;
    this.derivative = 0;
    this.lastTime = 0;
  }
}

/** Fastest believable joint movement, in frame heights (2D) or metres (3D) per second. */
const MAX_SPEED = 2.5;
/** Jumps below this size are left to the filter, whatever their speed. */
const MIN_JUMP = 0.07;
/** A jump that persists this long is real: the model found the joint again. */
const JUMP_CONFIRM_MS = 180;
/** Time constant for visibility, so a joint at the threshold does not blink. */
const VISIBILITY_MS = 220;

class JointFilter {
  private readonly x: OneEuroFilter;
  private readonly y: OneEuroFilter;
  private readonly z: OneEuroFilter;
  private output: Landmark | null = null;
  private acceptedAt = 0;
  private lastTime = 0;

  constructor(plane: Partial<OneEuroOptions>, depth: Partial<OneEuroOptions>) {
    this.x = new OneEuroFilter(plane);
    this.y = new OneEuroFilter(plane);
    this.z = new OneEuroFilter(depth);
  }

  filter(point: Landmark, timestamp: number): Landmark {
    const previous = this.output;
    if (!previous) {
      this.acceptedAt = this.lastTime = timestamp;
      this.output = { ...point };
      this.restart(point, timestamp);
      return this.output;
    }
    const dt = Math.max(timestamp - this.lastTime, 0);
    this.lastTime = timestamp;
    const blend = 1 - Math.exp(-dt / VISIBILITY_MS);
    const visibility = previous.visibility + (point.visibility - previous.visibility) * blend;

    const sinceAccepted = timestamp - this.acceptedAt;
    const jump = Math.hypot(point.x - previous.x, point.y - previous.y);
    if (jump > Math.max(MIN_JUMP, (MAX_SPEED * dt) / 1000)) {
      // Nobody moves that fast: hold still, and follow only if the new place is confirmed.
      if (sinceAccepted < JUMP_CONFIRM_MS) return (this.output = { ...previous, visibility });
      this.restart(point, timestamp);
    }
    this.acceptedAt = timestamp;
    return (this.output = {
      x: this.x.filter(point.x, timestamp),
      y: this.y.filter(point.y, timestamp),
      z: this.z.filter(point.z, timestamp),
      visibility,
    });
  }

  reset(): void {
    this.output = null;
  }

  private restart(point: Landmark, timestamp: number): void {
    for (const axis of ["x", "y", "z"] as const) {
      this[axis].reset();
      this[axis].filter(point[axis], timestamp);
    }
  }
}

class LandmarkSetFilter {
  private readonly filters: ReadonlyMap<number, JointFilter>;

  constructor(plane: Partial<OneEuroOptions>, depth: Partial<OneEuroOptions>) {
    this.filters = new Map(TRACKED_JOINTS.map((joint) => [joint, new JointFilter(plane, depth)]));
  }

  apply(points: Landmark[], timestamp: number): Landmark[] {
    return points.map((point, index) => this.filters.get(index)?.filter(point, timestamp) ?? point);
  }

  reset(): void {
    this.filters.forEach((filter) => filter.reset());
  }
}

/** Gap after which a pose is treated as a new appearance and smoothing starts over. */
const RESET_GAP_MS = 1500;

/**
 * Smooths the tracked upper-body joints of both the 2D and the 3D landmark sets. Depth is guessed
 * from a single camera and far noisier than the image plane, so it is filtered harder.
 */
export class PoseSmoother {
  private readonly image = new LandmarkSetFilter(
    { minCutoff: 0.7, beta: 7 },
    { minCutoff: 0.5, beta: 1 },
  );
  private readonly world = new LandmarkSetFilter(
    { minCutoff: 0.7, beta: 3 },
    { minCutoff: 0.5, beta: 1.5 },
  );
  private lastTimestamp = Number.NEGATIVE_INFINITY;

  apply(frame: PoseFrame): PoseFrame {
    if (frame.timestamp - this.lastTimestamp > RESET_GAP_MS) this.reset();
    this.lastTimestamp = frame.timestamp;
    return {
      ...frame,
      landmarks: this.image.apply(frame.landmarks, frame.timestamp),
      world:
        frame.world && frame.world.length >= LANDMARK_COUNT
          ? this.world.apply(frame.world, frame.timestamp)
          : null,
    };
  }

  reset(): void {
    this.image.reset();
    this.world.reset();
  }
}

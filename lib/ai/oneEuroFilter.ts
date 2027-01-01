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

class LandmarkSetFilter {
  private readonly filters = new Map<number, [OneEuroFilter, OneEuroFilter, OneEuroFilter]>();

  constructor(options: Partial<OneEuroOptions>) {
    for (const joint of TRACKED_JOINTS) {
      this.filters.set(joint, [
        new OneEuroFilter(options),
        new OneEuroFilter(options),
        new OneEuroFilter(options),
      ]);
    }
  }

  apply(points: Landmark[], timestamp: number): Landmark[] {
    return points.map((point, index) => {
      const filters = this.filters.get(index);
      if (!filters) return point;
      return {
        x: filters[0].filter(point.x, timestamp),
        y: filters[1].filter(point.y, timestamp),
        z: filters[2].filter(point.z, timestamp),
        visibility: point.visibility,
      };
    });
  }

  reset(): void {
    for (const filters of this.filters.values()) filters.forEach((filter) => filter.reset());
  }
}

/** Gap after which a pose is treated as a new appearance and smoothing starts over. */
const RESET_GAP_MS = 1500;

/** Smooths the tracked upper-body joints of both the 2D and the 3D landmark sets. */
export class PoseSmoother {
  private readonly image = new LandmarkSetFilter({ minCutoff: 1.4, beta: 6 });
  private readonly world = new LandmarkSetFilter({ minCutoff: 1.2, beta: 3 });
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

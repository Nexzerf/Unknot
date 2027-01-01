export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const RAD_TO_DEG = 180 / Math.PI;

export const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const length = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
export const midpoint = (a: Vec3, b: Vec3): Vec3 => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
  z: (a.z + b.z) / 2,
});
export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** Angle in degrees between two vectors. Degenerate vectors return 0. */
export function angleBetween(a: Vec3, b: Vec3): number {
  const magnitude = length(a) * length(b);
  if (magnitude < 1e-9) return 0;
  return Math.acos(clamp(dot(a, b) / magnitude, -1, 1)) * RAD_TO_DEG;
}

/** Interior angle in degrees at joint `b` of the chain a-b-c. */
export function jointAngle(a: Vec3, b: Vec3, c: Vec3): number {
  return angleBetween(sub(a, b), sub(c, b));
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

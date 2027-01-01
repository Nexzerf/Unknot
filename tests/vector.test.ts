import { describe, expect, it } from "vitest";
import { extractFeatures } from "@/lib/biomechanics/features";
import { angleBetween, jointAngle, median } from "@/lib/biomechanics/vector";
import { syntheticFrame } from "./fixtures";

const v = (x: number, y: number, z = 0) => ({ x, y, z });

describe("vector math", () => {
  it("measures joint angles in 2D and 3D", () => {
    expect(jointAngle(v(0, 1), v(0, 0), v(1, 0))).toBeCloseTo(90);
    expect(jointAngle(v(-1, 0), v(0, 0), v(1, 0))).toBeCloseTo(180);
    expect(jointAngle(v(0, 0, 1), v(0, 0, 0), v(1, 0, 1))).toBeCloseTo(45);
  });

  it("returns 0 rather than NaN for coincident points", () => {
    expect(angleBetween(v(0, 0), v(1, 0))).toBe(0);
    expect(jointAngle(v(1, 1), v(1, 1), v(2, 2))).toBe(0);
  });

  it("is unaffected by limb length and position", () => {
    expect(jointAngle(v(5, 9), v(5, 5), v(5.01, 5))).toBeCloseTo(90);
  });

  it("finds the median of odd, even and empty sets", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBe(0);
  });
});

describe("pose features", () => {
  it.each([false, true])("recovers the posed elbow angle (2D fallback: %s)", (withoutWorld) => {
    const features = extractFeatures(syntheticFrame({ arms: "w", elbowAngle: 90, withoutWorld }))!;
    expect(features.arms.left.elbowAngle).toBeCloseTo(90, 0);
    expect(features.arms.right.elbowAngle).toBeCloseTo(90, 0);
  });

  it("keeps anatomical left and right, independent of any mirroring on screen", () => {
    expect(extractFeatures(syntheticFrame({ headYaw: 40 }))!.head.yaw).toBeCloseTo(40, 0);
    expect(extractFeatures(syntheticFrame({ headYaw: -40 }))!.head.yaw).toBeCloseTo(-40, 0);
    expect(extractFeatures(syntheticFrame({ headRoll: 20 }))!.head.roll).toBeCloseTo(20, 0);
    expect(extractFeatures(syntheticFrame({ hike: { left: 0.03 } }))!.shoulderSlope).toBeLessThan(0);
  });

  it("tells a side view from a front view", () => {
    expect(extractFeatures(syntheticFrame())!.shoulderYaw).toBeCloseTo(0);
    expect(extractFeatures(syntheticFrame({ bodyYaw: 90 }))!.shoulderYaw).toBeCloseTo(90);
  });
});

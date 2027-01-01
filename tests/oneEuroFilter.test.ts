import { describe, expect, it } from "vitest";
import { OneEuroFilter, PoseSmoother } from "@/lib/ai/oneEuroFilter";
import { LM } from "@/lib/ai/landmarks";
import { seededRandom, syntheticFrame } from "./fixtures";

const variance = (values: number[]): number => {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
};

describe("OneEuroFilter", () => {
  it("passes the first sample through and holds a constant signal", () => {
    const filter = new OneEuroFilter();
    expect(filter.filter(0.42, 0)).toBe(0.42);
    for (let t = 33; t < 1000; t += 33) expect(filter.filter(0.42, t)).toBeCloseTo(0.42, 10);
  });

  it("removes most jitter from a still landmark", () => {
    const random = seededRandom(7);
    const filter = new OneEuroFilter({ minCutoff: 1, beta: 0.5 });
    const raw: number[] = [];
    const smooth: number[] = [];
    for (let i = 0; i < 200; i += 1) {
      const sample = 0.5 + (random() - 0.5) * 0.02;
      const out = filter.filter(sample, i * 33);
      if (i > 30) {
        raw.push(sample);
        smooth.push(out);
      }
    }
    expect(variance(smooth)).toBeLessThan(variance(raw) * 0.25);
  });

  it("tracks fast movement with less lag when beta is higher", () => {
    const sluggish = new OneEuroFilter({ minCutoff: 1, beta: 0 });
    const responsive = new OneEuroFilter({ minCutoff: 1, beta: 6 });
    let slow = 0;
    let fast = 0;
    for (let i = 0; i <= 15; i += 1) {
      slow = sluggish.filter(i * 0.03, i * 33);
      fast = responsive.filter(i * 0.03, i * 33);
    }
    expect(Math.abs(0.45 - fast)).toBeLessThan(Math.abs(0.45 - slow) / 2);
  });

  it("ignores duplicate timestamps and non-finite samples", () => {
    const filter = new OneEuroFilter();
    filter.filter(1, 0);
    expect(filter.filter(5, 0)).toBe(1);
    expect(filter.filter(Number.NaN, 33)).toBe(1);
  });
});

describe("PoseSmoother", () => {
  it("smooths both 2D and 3D coordinates of tracked joints", () => {
    const smoother = new PoseSmoother();
    smoother.apply(syntheticFrame({ timestamp: 0 }));
    const jolted = syntheticFrame({ timestamp: 33 });
    jolted.landmarks[LM.NOSE].x += 0.01;
    jolted.world![LM.NOSE].z += 0.05;
    const rest = syntheticFrame();
    const result = smoother.apply(jolted);
    const shift2d = result.landmarks[LM.NOSE].x - rest.landmarks[LM.NOSE].x;
    const shift3d = result.world![LM.NOSE].z - rest.world![LM.NOSE].z;
    expect(shift2d).toBeGreaterThan(0);
    expect(shift2d).toBeLessThan(0.007);
    expect(shift3d).toBeGreaterThan(0);
    expect(shift3d).toBeLessThan(0.03);
  });

  it("ignores a joint that jumps away for a moment, and follows one that stays", () => {
    const smoother = new PoseSmoother();
    const at = (timestamp: number, x?: number) => {
      const frame = syntheticFrame({ timestamp });
      if (x !== undefined) frame.landmarks[LM.LEFT_WRIST].x = x;
      return smoother.apply(frame).landmarks[LM.LEFT_WRIST].x;
    };
    const home = at(0);
    at(50);
    expect(at(100, 0.05)).toBeCloseTo(home, 5);
    expect(at(150)).toBeCloseTo(home, 5);
    for (let t = 200; t <= 350; t += 50) at(t, 0.05);
    expect(at(400, 0.05)).toBeCloseTo(0.05, 5);
  });

  it("starts over after the user leaves and returns", () => {
    const smoother = new PoseSmoother();
    smoother.apply(syntheticFrame({ timestamp: 0 }));
    const returned = syntheticFrame({ timestamp: 5000 });
    returned.landmarks[LM.NOSE].x = 0.9;
    expect(smoother.apply(returned).landmarks[LM.NOSE].x).toBe(0.9);
  });
});

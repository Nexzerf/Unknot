import { describe, expect, it } from "vitest";
import { LM, type Side } from "@/lib/ai/landmarks";
import {
  EXERCISES,
  SHRUG_LIMIT_HEAD_TURNED,
  isShoulderHiked,
  shoulderElevation,
} from "@/lib/biomechanics/exercises";
import { extractFeatures } from "@/lib/biomechanics/features";
import { baselineFrom, syntheticFrame, type SyntheticPose } from "./fixtures";

const baseline = baselineFrom();
const features = (pose: SyntheticPose) => extractFeatures(syntheticFrame(pose))!;

describe("shoulder-shrug detection", () => {
  it("does not flag the calibrated neutral posture", () => {
    expect(shoulderElevation(features({}), baseline, "left")).toBeCloseTo(0);
    expect(isShoulderHiked(features({}), baseline, "left")).toBe(false);
    expect(isShoulderHiked(features({}), baseline, "right")).toBe(false);
  });

  it("flags a bilateral shrug even though the shoulders stay level", () => {
    const shrug = features({ hike: { left: 0.05, right: 0.05 } });
    expect(shrug.shoulderSlope).toBeCloseTo(0);
    expect(isShoulderHiked(shrug, baseline, "left")).toBe(true);
    expect(isShoulderHiked(shrug, baseline, "right")).toBe(true);
  });

  it.each<Side>(["left", "right"])("names the hiked side: %s", (side) => {
    const shrug = features({ hike: { [side]: 0.05 } });
    const other: Side = side === "left" ? "right" : "left";
    expect(isShoulderHiked(shrug, baseline, side)).toBe(true);
    expect(isShoulderHiked(shrug, baseline, other)).toBe(false);
  });

  it("does not depend on how close the user sits to the camera", () => {
    const frame = syntheticFrame({ hike: { left: 0.05 } });
    for (const p of frame.landmarks) {
      p.x = 0.5 + (p.x - 0.5) * 0.6;
      p.y = 0.5 + (p.y - 0.5) * 0.6;
    }
    expect(isShoulderHiked(extractFeatures(frame)!, baseline, "left")).toBe(true);
  });

  it("respects naturally uneven shoulders", () => {
    const uneven: SyntheticPose = { hike: { left: 0.025 } };
    expect(isShoulderHiked(features(uneven), baselineFrom(uneven), "left")).toBe(false);
  });

  it.each([
    { headRoll: 30 },
    { headRoll: -30 },
    { headPitch: 35 },
    { headYaw: 40, headPitch: 30, headRoll: 15 },
  ])("does not mistake head movement %o for a shrug", (pose) => {
    for (const side of ["left", "right"] as const) {
      expect(isShoulderHiked(features(pose), baseline, side, SHRUG_LIMIT_HEAD_TURNED)).toBe(false);
    }
  });
});

describe("anti-cheating inside exercises", () => {
  it("levator stretch: stretched shoulder creeping up is a warning on that joint only", () => {
    const pose: SyntheticPose = { headYaw: -38, headPitch: 32, headRoll: -12 };
    const assess = (extra: SyntheticPose) =>
      EXERCISES["levator-stretch"].assess({
        features: features({ ...pose, ...extra }),
        baseline,
        side: "left",
        slack: 0,
      });
    expect(assess({}).status).toBe("aligned");
    const cheat = assess({ hike: { left: 0.05 } });
    expect(cheat).toMatchObject({
      status: "warning",
      cueCode: "lower_shoulder_left",
      problemJoints: [LM.LEFT_SHOULDER],
      shoulderHike: true,
    });
  });

  it("W-retraction: shrugging with perfect arms is still a warning", () => {
    const assess = (pose: SyntheticPose) =>
      EXERCISES["w-retraction"].assess({
        features: features({ arms: "w", ...pose }),
        baseline,
        side: "left",
        slack: 0,
      });
    expect(assess({}).status).toBe("aligned");
    expect(assess({ hike: { left: 0.05, right: 0.05 } })).toMatchObject({
      status: "warning",
      cueCode: "lower_shoulders",
      problemJoints: [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER],
    });
  });
});

import { describe, expect, it } from "vitest";
import { LM } from "@/lib/ai/landmarks";
import { JointMotion } from "@/lib/canvas/jointMotion";
import { syntheticFrame } from "./fixtures";

const FRAME = 1000 / 60;

function frameWith(timestamp: number, y: number, visibility = 0.98) {
  const frame = syntheticFrame({ timestamp });
  Object.assign(frame.landmarks[LM.LEFT_WRIST], { x: 0.5, y, visibility });
  return frame;
}

/** Poses arrive every 66 ms and describe where the arm was 60 ms earlier. */
function meanError(path: (time: number) => number, poseLatency: number): number {
  const joint = new JointMotion();
  let pose = frameWith(-60, path(-60));
  let nextPose = 0;
  let total = 0;
  let count = 0;
  for (let time = 0; time < 4000; time += FRAME) {
    if (time >= nextPose) {
      pose = frameWith(time - poseLatency, path(time - poseLatency));
      nextPose += 66;
    }
    joint.advance(pose, LM.LEFT_WRIST, FRAME, time);
    if (time > 500) {
      total += Math.abs(joint.y - path(time));
      count += 1;
    }
  }
  return total / count;
}

describe("JointMotion", () => {
  it("keeps the overlay close to a moving arm despite inference latency", () => {
    const wave = (time: number) => 0.5 + 0.2 * Math.sin(time / 500);
    const untouchedLag = 0.2 * (2 / Math.PI) * (100 / 500);
    expect(meanError(wave, 60)).toBeLessThan(untouchedLag * 0.5);
  });

  it("does not amplify the small jitter of a still joint", () => {
    const jitter = (time: number) => 0.5 + 0.001 * Math.sin(time * 1.7);
    expect(meanError(jitter, 60)).toBeLessThan(0.0015);
  });

  it("does not blink when visibility hovers around the threshold", () => {
    const joint = new JointMotion();
    for (let i = 0; i < 60; i += 1) joint.advance(frameWith(i * 50, 0.5, 0.6), LM.LEFT_WRIST, 50, i * 50);
    expect(joint.alpha).toBe(0);
    joint.advance(frameWith(3000, 0.5, 0.8), LM.LEFT_WRIST, 50, 3000);
    for (let i = 61; i < 120; i += 1) {
      joint.advance(frameWith(i * 50, 0.5, i % 2 ? 0.55 : 0.48), LM.LEFT_WRIST, 50, i * 50);
    }
    expect(joint.alpha).toBeGreaterThan(0.95);
    for (let i = 120; i < 160; i += 1) {
      joint.advance(frameWith(i * 50, 0.5, 0.2), LM.LEFT_WRIST, 50, i * 50);
    }
    expect(joint.alpha).toBeLessThan(0.05);
  });

  it("hides joints outside the picture, however confident the model is", () => {
    const joint = new JointMotion();
    joint.advance(frameWith(0, 1.1), LM.LEFT_WRIST, 50, 0);
    expect(joint.alpha).toBe(0);
  });
});

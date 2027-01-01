import { describe, expect, it } from "vitest";
import { FaceTracker, directionFromMatrix } from "@/lib/ai/faceDirection";
import { LM, type FaceDirection, type PoseFrame } from "@/lib/ai/landmarks";
import { fasterModel } from "@/lib/ai/modelChoice";
import { Calibrator, type BaselineView, type CalibrationState } from "@/lib/biomechanics/calibration";
import { EXERCISES } from "@/lib/biomechanics/exercises";
import { extractFeatures } from "@/lib/biomechanics/features";
import { baselineFrom, syntheticFrame, type SyntheticPose } from "./fixtures";

/** What real models return: the picture shows `seen`, while the estimated depth says `guessed`. */
const misjudged = (seen: SyntheticPose, guessed: SyntheticPose): PoseFrame => ({
  ...syntheticFrame(seen),
  world: syntheticFrame(guessed).world,
});

const levator = (frame: PoseFrame, baseline = baselineFrom()) =>
  EXERCISES["levator-stretch"].assess({
    features: extractFeatures(frame)!,
    baseline,
    side: "right",
    slack: 0,
  });

describe("levator stretch with a misjudged head", () => {
  it("accepts a turned and lowered head that the 3D pose reads as level", () => {
    const frame = misjudged({ headYaw: 40, headPitch: 32 }, { headYaw: 21, headPitch: 3 });
    expect(levator(frame).status).toBe("aligned");
  });

  it("still asks for the missing half of the movement", () => {
    expect(levator(syntheticFrame({ headPitch: 32 })).cueCode).toBe("turn_head_left");
    const turnedOnly = levator(syntheticFrame({ headYaw: 40 }));
    expect(turnedOnly.cueCode).toBe("look_armpit_left");
    expect(turnedOnly.remaining!.turn).toBe(0);
    expect(turnedOnly.remaining!.drop).toBeGreaterThan(0.5);
  });

  it("accepts the direction of the face model, and only toward the right side", () => {
    const baseline = { ...baselineFrom(), face: { yaw: 0, pitch: 8 } };
    const withFace = (face: FaceDirection) => levator({ ...syntheticFrame(), face }, baseline);
    expect(withFace({ yaw: 24, pitch: 27 }).status).toBe("aligned");
    expect(withFace({ yaw: -24, pitch: 27 }).status).toBe("idle");
    expect(withFace({ yaw: 27, pitch: 14 }).cueCode).toBe("look_armpit_left");
  });
});

describe("neutral posture", () => {
  const calibrate = (view: BaselineView, frame: PoseFrame, strict = true): CalibrationState => {
    const calibrator = new Calibrator(view, strict);
    let state = calibrator.update(frame, 0);
    for (let time = 100; time <= 4000 && !state.baseline; time += 100) {
      state = calibrator.update(frame, time);
    }
    return state;
  };
  const stretching = misjudged({ headYaw: 40, headPitch: 32 }, { headYaw: 12, headPitch: 3 });

  it("is never taken from a turned head, even when the 3D pose reads it as facing front", () => {
    expect(calibrate("front", stretching)).toMatchObject({ baseline: null, issue: "turn_front" });
    expect(calibrate("front", syntheticFrame()).baseline).not.toBeNull();
  });

  it("is never taken while a known face is out of sight", () => {
    expect(calibrate("front", { ...syntheticFrame(), face: null }).baseline).toBeNull();
    expect(calibrate("front", { ...syntheticFrame(), face: undefined }).baseline).not.toBeNull();
  });

  it("may be turned where the head does not matter, as the camera can stand beside the screen", () => {
    expect(calibrate("desk", stretching, false).baseline).not.toBeNull();
    expect(calibrate("front", stretching, false).baseline).not.toBeNull();
  });
});

describe("raised arms", () => {
  const assessW = (frame: PoseFrame) =>
    EXERCISES["w-retraction"].assess({
      features: extractFeatures(frame)!,
      baseline: baselineFrom(),
      side: "left",
      slack: 0,
    });

  it("count when they are located well but reported with low confidence", () => {
    const frame = syntheticFrame({ arms: "w" });
    for (const joint of [LM.LEFT_ELBOW, LM.RIGHT_ELBOW, LM.LEFT_WRIST, LM.RIGHT_WRIST]) {
      frame.landmarks[joint].visibility = 0.37;
    }
    expect(assessW(frame).status).toBe("aligned");
    frame.landmarks[LM.LEFT_WRIST].visibility = 0.2;
    expect(assessW(frame).cueCode).toBe("show_arms");
  });
});

describe("FaceTracker", () => {
  const body = syntheticFrame();
  const run = (readings: (FaceDirection | null)[], stepMs = 100) => {
    const tracker = new FaceTracker();
    return readings.map((face, i) => tracker.apply({ ...body, timestamp: 1000 + i * stepMs, face })!.face);
  };
  const times = <T,>(count: number, value: T): T[] => Array.from({ length: count }, () => value);
  const rest = { yaw: 0, pitch: 8 };
  const down = [4, 8, 12, 16, 20].map((yaw) => ({ yaw, pitch: 8 + yaw * 1.2 }));

  it("reads the forward axis of the face matrix", () => {
    const facing = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    expect(directionFromMatrix(facing)).toEqual({ yaw: 0, pitch: -0 });
    const turned = [...facing];
    [turned[8], turned[9], turned[10]] = [0.5, -0.5, Math.SQRT1_2];
    const direction = directionFromMatrix(turned)!;
    expect(direction.yaw).toBeGreaterThan(30);
    expect(direction.pitch).toBeCloseTo(30, 0);
  });

  it("remembers a deep stretch that hides the face, and ignores a forehead taken for a face", () => {
    const faces = run([...times(5, rest), ...down, ...times(20, null), ...times(10, { yaw: 11, pitch: 14 }), null]);
    for (const face of faces.slice(10)) {
      expect(face).toMatchObject({ held: true });
      expect(face!.pitch).toBeGreaterThan(25);
    }
  });

  it("lets go once the face is back at rest", () => {
    const faces = run([...times(5, rest), ...down, ...times(10, null), ...times(12, rest)]);
    expect(faces.at(-1)!.held).toBeUndefined();
    expect(faces.at(-1)!.pitch).toBeCloseTo(8, 0);
  });

  it("holds nothing when the face vanishes while facing front or was never found", () => {
    expect(run([...times(5, rest), null, null]).at(-1)).toBeNull();
    expect(run(times(5, null)).at(-1)).toBeUndefined();
  });
});

describe("model choice", () => {
  it("keeps a model that is fast enough and skips one that cannot be", () => {
    expect(fasterModel("heavy", 60)).toBeNull();
    expect(fasterModel("heavy", 170)).toBe("full");
    expect(fasterModel("heavy", 600)).toBe("lite");
    expect(fasterModel("full", 200)).toBe("lite");
    expect(fasterModel("lite", 900)).toBeNull();
  });
});

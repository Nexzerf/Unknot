import { describe, expect, it } from "vitest";
import { Calibrator } from "@/lib/biomechanics/calibration";
import {
  EXERCISES,
  ExerciseMachine,
  alignmentScore,
  type ExerciseEvaluation,
  type ExerciseId,
} from "@/lib/biomechanics/exercises";
import { extractFeatures } from "@/lib/biomechanics/features";
import { LM } from "@/lib/ai/landmarks";
import { PoseSmoother } from "@/lib/ai/oneEuroFilter";
import { CUES, repCue } from "@/lib/content/cues";
import { baselineFrom, seededRandom, syntheticFrame, type SyntheticPose } from "./fixtures";

const STEP = 50;

function assess(id: ExerciseId, pose: SyntheticPose, side: "left" | "right" = "left") {
  const sideView = EXERCISES[id].view === "side";
  const neutral: SyntheticPose = sideView ? { bodyYaw: 90, headForward: 0.05 } : {};
  return EXERCISES[id].assess({
    features: extractFeatures(syntheticFrame({ ...neutral, ...pose }))!,
    baseline: baselineFrom(neutral, sideView ? "side" : "front"),
    side,
    slack: 0,
  });
}

describe("exercise rules", () => {
  it("chin tuck: needs a side view, a retracted ear and a level nose", () => {
    expect(assess("chin-tuck", { bodyYaw: 0 }).cueCode).toBe("turn_side");
    expect(assess("chin-tuck", {}).cueCode).toBe("chin_retract");
    expect(assess("chin-tuck", { headForward: 0.02 }).status).toBe("aligned");
    expect(assess("chin-tuck", { headForward: 0.02, headPitch: 20 }).cueCode).toBe("chin_no_nod");
    expect(assess("chin-tuck", { headForward: 0.02, headPitch: -20 }).cueCode).toBe("chin_no_lift");
  });

  it("chin tuck: works facing either way", () => {
    const neutral: SyntheticPose = { bodyYaw: -90, headForward: 0.05 };
    const result = EXERCISES["chin-tuck"].assess({
      features: extractFeatures(syntheticFrame({ ...neutral, headForward: 0.02 }))!,
      baseline: baselineFrom(neutral, "side"),
      side: "left",
      slack: 0,
    });
    expect(result.status).toBe("aligned");
  });

  it("chin tuck: leaning the trunk back is not a chin tuck", () => {
    expect(assess("chin-tuck", { trunkLean: -9 }).cueCode).toBe("trunk_still");
  });

  it("levator stretch: cues the correct anatomical side", () => {
    expect(assess("levator-stretch", {}, "left").cueCode).toBe("turn_head_right");
    expect(assess("levator-stretch", {}, "right").cueCode).toBe("turn_head_left");
    expect(assess("levator-stretch", { headYaw: -40 }, "left").cueCode).toBe("look_armpit_right");
    const good = { headYaw: -38, headPitch: 32, headRoll: -10 };
    expect(assess("levator-stretch", good, "left").status).toBe("aligned");
    expect(assess("levator-stretch", good, "right").status).toBe("idle");
  });

  it("W-retraction: wants elbows near 90 degrees", () => {
    expect(assess("w-retraction", {}).cueCode).toBe("w_raise");
    expect(assess("w-retraction", { arms: "w", elbowAngle: 90 }).status).toBe("aligned");
    expect(assess("w-retraction", { arms: "w", elbowAngle: 45 }).status).not.toBe("aligned");
  });

  it("chest opener: rejects a twisted torso", () => {
    expect(assess("chest-opener", {}).cueCode).toBe("chest_raise");
    expect(assess("chest-opener", { arms: "open" }).status).toBe("aligned");
    expect(assess("chest-opener", { arms: "open", twist: 28 }).cueCode).toBe("no_twist");
  });

  it("chest opener: still catches a twist when the hips are off screen", () => {
    expect(assess("chest-opener", { arms: "open", hipsVisible: false }).status).toBe("aligned");
    expect(assess("chest-opener", { arms: "open", twist: 28, hipsVisible: false }).cueCode).toBe(
      "no_twist",
    );
  });

  it("chest opener: wrists may leave the picture, elbows may not", () => {
    const hide = (...joints: number[]) => {
      const frame = syntheticFrame({ arms: "open" });
      for (const joint of joints) frame.landmarks[joint].visibility = 0.1;
      return EXERCISES["chest-opener"].assess({
        features: extractFeatures(frame)!,
        baseline: baselineFrom(),
        side: "left",
        slack: 0,
      });
    };
    expect(hide(LM.LEFT_WRIST, LM.RIGHT_WRIST).status).toBe("aligned");
    expect(hide(LM.LEFT_ELBOW).cueCode).toBe("show_arms");
  });

  it("chest opener: ignores a hip line the model is only guessing", () => {
    const frame = syntheticFrame({ arms: "open" });
    for (const joint of [LM.LEFT_HIP, LM.RIGHT_HIP]) frame.landmarks[joint].visibility = 0.55;
    frame.world![LM.LEFT_HIP].z += 0.15;
    const result = EXERCISES["chest-opener"].assess({
      features: extractFeatures(frame)!,
      baseline: baselineFrom(),
      side: "left",
      slack: 0,
    });
    expect(result.status).toBe("aligned");
  });

  it("keeps every spoken cue short", () => {
    const segmenter = new Intl.Segmenter("th", { granularity: "word" });
    for (const text of Object.values(CUES)) {
      const words = [...segmenter.segment(text)].filter((part) => part.isWordLike);
      expect(words.length, text).toBeLessThanOrEqual(8);
    }
  });
});

describe("ExerciseMachine", () => {
  const good: SyntheticPose = { arms: "w" };
  const shrugging: SyntheticPose = { arms: "w", hike: { left: 0.05, right: 0.05 } };

  function runner(reps = 2) {
    const machine = new ExerciseMachine(
      { exerciseId: "w-retraction", reps, side: "both" },
      baselineFrom(),
    );
    let now = 0;
    const events: string[] = [];
    const run = (pose: SyntheticPose | null, ms: number): ExerciseEvaluation => {
      let last!: ExerciseEvaluation;
      for (let t = 0; t < ms; t += STEP) {
        now += STEP;
        last = machine.update(pose ? syntheticFrame(pose) : null, now);
        events.push(...last.events);
      }
      return last;
    };
    return { machine, run, events };
  }

  it("walks SETUP, ALIGNED, HOLDING, REST and COMPLETED in order", () => {
    const { run, events } = runner(2);
    expect(run({}, 200).phase).toBe("SETUP");
    expect(run(good, 100).phase).toBe("ALIGNED");
    expect(run(good, 1000).phase).toBe("HOLDING");
    expect(run(good, 4600).phase).toBe("REST");
    expect(run({}, 3100)).toMatchObject({ phase: "SETUP", reps: 1 });
    expect(run(good, 5600)).toMatchObject({ phase: "COMPLETED", reps: 2, progress: 1 });
    expect(events).toEqual(["aligned", "rep", "aligned", "rep", "completed"]);
  });

  it("pauses the hold the moment the user shrugs, then resumes where it left off", () => {
    const { run, machine } = runner();
    const before = run(good, 2500);
    expect(before.phase).toBe("HOLDING");
    const during = run(shrugging, 2000);
    expect(during.status).toBe("warning");
    expect(during.progress).toBe(before.progress);
    const after = run(good, 1000);
    expect(after.progress).toBeCloseTo(before.progress + 0.2, 1);
    expect(machine.stats.shoulderHikes).toBe(1);
  });

  it("reports one warning event per mistake, not one per frame", () => {
    const { run, events } = runner();
    run(good, 1000);
    run(shrugging, 1500);
    expect(events.filter((event) => event === "warning")).toHaveLength(1);
  });

  it("keeps counting through a brief flicker of the measurement", () => {
    const { run, events } = runner();
    const before = run(good, 2500);
    for (let i = 0; i < 4; i += 1) {
      expect(run(shrugging, 300)).toMatchObject({ status: "aligned", cueCode: "hold" });
      run(good, 100);
    }
    const after = run(good, 50);
    expect(after.progress - before.progress).toBeCloseTo(1650 / 5000, 1);
    expect(events).toEqual(["aligned"]);
  });

  it("says so when the user lets go early, and resumes without announcing a new round", () => {
    const { run, events } = runner();
    const before = run(good, 2500);
    expect(run({}, 2000)).toMatchObject({ phase: "SETUP", reps: 0, progress: before.progress });
    run(good, 1000);
    expect(events).toEqual(["aligned", "released", "resumed"]);
    run(good, 3000);
    expect(events).toEqual(["aligned", "released", "resumed", "rep"]);
  });

  it("holds run in real time on a device that needs 600 ms per pose", () => {
    const machine = new ExerciseMachine(
      { exerciseId: "chest-opener", reps: 3, side: "both" },
      baselineFrom(),
    );
    let last!: ExerciseEvaluation;
    for (let t = 0; t <= 17_400; t += 600) last = machine.update(syntheticFrame({ arms: "open" }), t);
    expect(last.reps).toBe(1);
  });

  it("counts every round of a chest opener with noisy landmarks", () => {
    // About four times the depth noise measured from the real models.
    const random = seededRandom(7);
    const noise = () => (random() + random() + random() - 1.5) * 2;
    const smoother = new PoseSmoother();
    const machine = new ExerciseMachine(
      { exerciseId: "chest-opener", reps: 3, side: "both" },
      baselineFrom(),
    );
    const events: string[] = [];
    let t = 0;
    for (let round = 0; round < 3; round += 1) {
      for (const [arms, ms] of [["open", 18_000], ["down", 6000]] as const) {
        for (let elapsed = 0; elapsed < ms; elapsed += 100) {
          const frame = syntheticFrame({ arms, timestamp: (t += 100) });
          frame.world!.forEach((point, index) => {
            point.z += noise() * (index >= LM.LEFT_HIP ? 0.09 : 0.045);
          });
          events.push(...machine.update(smoother.apply(frame), t).events);
        }
      }
    }
    expect(events.filter((event) => event === "rep")).toHaveLength(3);
    expect(events.filter((event) => event === "aligned")).toHaveLength(3);
  });

  it("never completes a hold from one long gap between frames", () => {
    const { machine, run } = runner();
    run(good, 1000);
    const late = machine.update(syntheticFrame(good), 600_000);
    expect(late.reps).toBe(0);
    expect(late.progress).toBeLessThan(0.3);
  });

  it("does not advance when nobody is in view", () => {
    const { run } = runner();
    expect(run(null, 8000)).toMatchObject({ status: "idle", cueCode: "no_body", progress: 0 });
  });

  it("alternates sides for a two-sided stretch", () => {
    const machine = new ExerciseMachine(
      { exerciseId: "levator-stretch", reps: 2, side: "both" },
      baselineFrom(),
    );
    let now = 0;
    const play = (pose: SyntheticPose, ms: number) => {
      let last!: ExerciseEvaluation;
      for (let t = 0; t < ms; t += STEP) last = machine.update(syntheticFrame(pose), (now += STEP));
      return last;
    };
    expect(play({}, 100).side).toBe("left");
    play({ headYaw: -38, headPitch: 32, headRoll: -10 }, 15_600);
    expect(play({}, 4200)).toMatchObject({ reps: 1, side: "right" });
  });

  it("scores the share of time spent in good form", () => {
    const { run, machine } = runner();
    run(good, 3000);
    run(shrugging, 1000);
    expect(alignmentScore([machine.stats])).toBeGreaterThan(70);
    expect(alignmentScore([machine.stats])).toBeLessThan(80);
    expect(alignmentScore([])).toBeNull();
  });
});

describe("Calibrator", () => {
  it("captures a baseline after three steady seconds", () => {
    const calibrator = new Calibrator("front");
    let state = calibrator.update(syntheticFrame(), 0);
    for (let t = 100; t <= 2900; t += 100) state = calibrator.update(syntheticFrame(), t);
    expect(state.baseline).toBeNull();
    state = calibrator.update(syntheticFrame(), 3000);
    expect(state.baseline?.baselineEarShoulderY).toBeCloseTo(0.17 / 0.36, 1);
    expect(state.baseline?.baselineShoulderSlope).toBeCloseTo(0);
  });

  it("starts over when the user moves and asks them to hold still", () => {
    const calibrator = new Calibrator("front");
    for (let t = 0; t <= 2000; t += 100) calibrator.update(syntheticFrame(), t);
    const moved = calibrator.update(syntheticFrame({ hike: { left: 0.08 } }), 2100);
    expect(moved).toMatchObject({ issue: "hold_still", progress: 0 });
  });

  it("asks for the right view", () => {
    expect(new Calibrator("side").update(syntheticFrame(), 0).issue).toBe("turn_side");
    expect(new Calibrator("front").update(syntheticFrame({ bodyYaw: 90 }), 0).issue).toBe("turn_front");
    expect(new Calibrator("front").update(null, 0).issue).toBe("no_body");
  });
});

describe("repetition cues", () => {
  it("has a spoken count for every repetition a routine can contain", () => {
    for (let reps = 1; reps < 15; reps += 1) expect(repCue(reps)).toBe(`rep_${reps}`);
    expect(repCue(99)).toBe("rest");
  });
});

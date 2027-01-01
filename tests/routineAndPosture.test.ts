import { describe, expect, it } from "vitest";
import { EXERCISES } from "@/lib/biomechanics/exercises";
import { DriftMonitor, assessPosture } from "@/lib/biomechanics/posture";
import {
  PAIN_ZONES,
  ROUTINE_MAX_SECONDS,
  ROUTINE_MIN_SECONDS,
  buildRoutine,
  parseRoutine,
  routineSeconds,
  serializeRoutine,
  type PainZone,
} from "@/lib/biomechanics/routine";
import { baselineFrom, syntheticFrame } from "./fixtures";

const everyZoneCombination: PainZone[][] = Array.from({ length: 2 ** PAIN_ZONES.length }, (_, mask) =>
  PAIN_ZONES.filter((_, bit) => mask & (1 << bit)),
);

describe("routine builder", () => {
  it("always lasts 3-5 minutes and pairs a stretch with an activation", () => {
    for (const zones of everyZoneCombination) {
      const routine = buildRoutine(zones);
      const label = zones.join("+") || "none";
      expect(routineSeconds(routine), label).toBeGreaterThanOrEqual(ROUTINE_MIN_SECONDS);
      expect(routineSeconds(routine), label).toBeLessThanOrEqual(ROUTINE_MAX_SECONDS);
      const kinds = routine.map((step) => EXERCISES[step.exerciseId].kind);
      expect(kinds, label).toContain("stretch");
      expect(kinds, label).toContain("activation");
      expect(kinds.lastIndexOf("stretch"), label).toBeLessThan(kinds.indexOf("activation"));
    }
  });

  it("gives both sides equal work when stretching both", () => {
    for (const zones of everyZoneCombination) {
      const levator = buildRoutine(zones).find((step) => step.exerciseId === "levator-stretch");
      if (levator?.side === "both") expect(levator.reps % 2).toBe(0);
    }
  });

  it("stretches the side that hurts", () => {
    const side = (zones: PainZone[]) =>
      buildRoutine(zones).find((step) => step.exerciseId === "levator-stretch")?.side;
    expect(side(["scapula-left"])).toBe("left");
    expect(side(["trap-right"])).toBe("right");
    expect(side(["trap-right", "scapula-left"])).toBe("both");
  });

  it("round-trips through the URL and ignores junk", () => {
    const routine = buildRoutine(["neck", "chest"]);
    expect(parseRoutine(serializeRoutine(routine))).toEqual(routine);
    expect(parseRoutine("nope.left.3,w-retraction.both.9999,chin-tuck.both.x")).toEqual([
      { exerciseId: "w-retraction", side: "both", reps: 15 },
    ]);
    expect(parseRoutine(null)).toEqual([]);
  });
});

describe("posture guardian", () => {
  const baseline = baselineFrom({}, "desk");

  it("scores neutral high and a slumped head low", () => {
    expect(assessPosture(syntheticFrame(), baseline)).toMatchObject({ state: "good", score: 100 });
    const slump = assessPosture(syntheticFrame({ hike: { left: 0.04, right: 0.04 }, headForward: 0.06 }), baseline);
    expect(slump).toMatchObject({ state: "drifting", reason: "head" });
    expect(slump.score).toBeLessThan(66);
  });

  it("notices uneven shoulders", () => {
    expect(assessPosture(syntheticFrame({ hike: { right: 0.045 } }), baseline)).toMatchObject({
      state: "drifting",
      reason: "tilt",
    });
  });

  it("does not judge someone who is away or turned aside", () => {
    expect(assessPosture(null, baseline).state).toBe("away");
    expect(assessPosture(syntheticFrame({ bodyYaw: 70 }), baseline).state).toBe("away");
  });

  it("alerts once per full delay of sustained poor posture", () => {
    const monitor = new DriftMonitor(180_000);
    const alerts: number[] = [];
    for (let t = 0; t <= 400_000; t += 1000) {
      if (monitor.update("drifting", t).shouldAlert) alerts.push(t);
    }
    expect(alerts).toEqual([180_000, 360_000]);
  });

  it("forgives brief slouches and resets after recovery", () => {
    const monitor = new DriftMonitor(60_000);
    let alerted = false;
    for (let t = 0; t <= 300_000; t += 1000) {
      const state = t % 60_000 < 50_000 ? "drifting" : "good";
      alerted ||= monitor.update(state, t).shouldAlert;
    }
    expect(alerted).toBe(false);
  });

  it("keeps the good streak through a single noisy frame", () => {
    const monitor = new DriftMonitor(60_000);
    for (let t = 0; t < 30_000; t += 1000) monitor.update("good", t);
    monitor.update("drifting", 30_000);
    expect(monitor.update("good", 31_000).goodStreakMs).toBeGreaterThan(29_000);
  });

  it("does not count a break as watched time", () => {
    const monitor = new DriftMonitor(60_000);
    for (let t = 0; t <= 10_000; t += 1000) monitor.update("good", t);
    monitor.pause();
    expect(monitor.update("good", 200_000).goodStreakMs).toBe(10_000);
    expect(monitor.update("good", 201_000).goodStreakMs).toBe(11_000);
  });
});

import { describe, expect, it } from "vitest";
import type { PostureSnapshot, SessionRecord } from "@/lib/db/types";
import { summarise } from "@/lib/progress/aggregate";

const DAYS = ["2026-03-01", "2026-03-02", "2026-03-03", "2026-03-04"];
const at = (day: string, hour = 12) => new Date(`${day}T${String(hour).padStart(2, "0")}:00:00`).getTime();

const session = (day: string, alignmentScore: number | null, durationSeconds = 60): SessionRecord => ({
  id: crypto.randomUUID(),
  ownerId: null,
  startedAt: at(day),
  endedAt: at(day) + durationSeconds * 1000,
  durationSeconds,
  alignmentScore,
  symmetryScore: null,
  exercises: [],
});

const snapshot = (day: string, score: number, durationSeconds: number): PostureSnapshot => ({
  id: crypto.randomUUID(),
  ownerId: null,
  takenAt: at(day, 15),
  durationSeconds,
  score,
  headDrop: 0,
  cvaDelta: 0,
  shoulderTilt: 0,
  goodRatio: 1,
});

const NOTHING = { sessions: [], posture: [], pain: [] };

describe("summarise", () => {
  it("returns empty series instead of zeros when nothing was recorded", () => {
    const summary = summarise(NOTHING, DAYS);
    expect(summary.alignment.map((item) => item.value)).toEqual([null, null, null, null]);
    expect(summary.averageAlignment).toBeNull();
    expect(summary.alignmentChange).toBeNull();
    expect(summary.totalMinutes).toBe(0);
    expect(summary.zones).toEqual([]);
  });

  it("weights practice and monitoring by how long each lasted", () => {
    const history = {
      ...NOTHING,
      sessions: [session(DAYS[0], 100, 60)],
      posture: [snapshot(DAYS[0], 60, 180)],
    };
    expect(summarise(history, DAYS).alignment[0].value).toBe(70);
  });

  it("compares the later half of the range with the earlier half", () => {
    const history = {
      ...NOTHING,
      sessions: [session(DAYS[0], 60), session(DAYS[1], 70), session(DAYS[2], 80), session(DAYS[3], 90)],
    };
    expect(summarise(history, DAYS).alignmentChange).toBe(20);
  });

  it("ignores records outside the range and counts active days once", () => {
    const history = {
      ...NOTHING,
      sessions: [session(DAYS[1], 80, 120), session(DAYS[1], 80, 120), session("2026-02-01", 10, 900)],
    };
    const summary = summarise(history, DAYS);
    expect(summary).toMatchObject({ sessionCount: 2, activeDays: 1, totalMinutes: 4, averageAlignment: 80 });
  });

  it("ranks sore zones by the number of days reported", () => {
    const log = (day: string, zones: ("neck" | "scapula-left")[]) => ({
      id: crypto.randomUUID(),
      ownerId: null,
      day,
      loggedAt: at(day),
      zones,
    });
    const pain = [log(DAYS[0], ["neck", "scapula-left"]), log(DAYS[1], ["scapula-left"]), log(DAYS[2], [])];
    const summary = summarise({ ...NOTHING, pain }, DAYS);
    expect(summary.zones).toEqual([
      { zone: "scapula-left", days: 2 },
      { zone: "neck", days: 1 },
    ]);
    expect(summary.painDays).toBe(2);
  });
});

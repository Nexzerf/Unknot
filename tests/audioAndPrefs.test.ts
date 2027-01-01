import { describe, expect, it } from "vitest";
import { CueGate } from "@/lib/audio/audioCoach";
import { screeningState, type Prefs } from "@/lib/state/prefs";
import { dayKey, formatClock, recentDays } from "@/lib/utils/time";

describe("voice cooldown", () => {
  it("never speaks twice within 3.5 seconds, even for urgent cues", () => {
    const gate = new CueGate();
    expect(gate.allow("hold", 0)).toBe(true);
    expect(gate.allow("lower_shoulders", 3400, true)).toBe(false);
    expect(gate.allow("lower_shoulders", 3500)).toBe(true);
  });

  it("keeps routine cues away from a milestone", () => {
    const gate = new CueGate();
    gate.allow("hold", 0);
    gate.record("rep_1", 1000);
    expect(gate.allow("chest_raise", 4000)).toBe(false);
    expect(gate.allow("chest_raise", 4500)).toBe(true);
  });

  it("waits longer before repeating the same cue", () => {
    const gate = new CueGate();
    gate.allow("turn_side", 0);
    expect(gate.allow("turn_side", 5000)).toBe(false);
    expect(gate.allow("turn_side", 9000)).toBe(true);
  });
});

describe("red-flag screening", () => {
  const prefs = (screening: Prefs["screening"]): Prefs => ({
    theme: "system",
    muted: false,
    alertDelayMinutes: 3,
    screening,
  });
  const day = 86_400_000;

  it("is required at first, expires when clear, and never expires when flagged", () => {
    expect(screeningState(prefs(null))).toBe("needed");
    expect(screeningState(prefs({ status: "clear", at: 0 }), day)).toBe("clear");
    expect(screeningState(prefs({ status: "clear", at: 0 }), 8 * day)).toBe("needed");
    expect(screeningState(prefs({ status: "flagged", at: 0 }), 400 * day)).toBe("flagged");
  });
});

describe("time helpers", () => {
  it("formats clocks and lists consecutive days", () => {
    expect(formatClock(65_400)).toBe("1:05");
    expect(formatClock(3_725_000)).toBe("1:02:05");
    const days = recentDays(3, new Date(2026, 2, 1, 23, 59).getTime());
    expect(days).toEqual(["2026-02-27", "2026-02-28", "2026-03-01"]);
    expect(dayKey(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

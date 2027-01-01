import { symmetryFromTilt } from "@/lib/biomechanics/exercises";
import { PAIN_ZONES, type PainZone } from "@/lib/biomechanics/routine";
import type { History } from "@/lib/db/repository";
import { dayKey } from "@/lib/utils/time";

export interface DayValue {
  day: string;
  value: number | null;
}

export interface ProgressSummary {
  alignment: DayValue[];
  symmetry: DayValue[];
  minutes: DayValue[];
  averageAlignment: number | null;
  averageSymmetry: number | null;
  /** Average of the later half of the range minus the earlier half. */
  alignmentChange: number | null;
  symmetryChange: number | null;
  totalMinutes: number;
  activeDays: number;
  sessionCount: number;
  /** Days on which each zone was reported, most frequent first. */
  zones: { zone: PainZone; days: number }[];
  painDays: number;
}

interface Weighted {
  sum: number;
  weight: number;
}

function add(map: Map<string, Weighted>, day: string, value: number, weight: number): void {
  const entry = map.get(day) ?? { sum: 0, weight: 0 };
  entry.sum += value * weight;
  entry.weight += weight;
  map.set(day, entry);
}

const average = (values: readonly number[]): number | null =>
  values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;

const present = (series: readonly DayValue[]): number[] =>
  series.map((item) => item.value).filter((value): value is number => value !== null);

function change(series: readonly DayValue[]): number | null {
  const middle = Math.floor(series.length / 2);
  const before = average(present(series.slice(0, middle)));
  const after = average(present(series.slice(middle)));
  return before === null || after === null ? null : Math.round(after - before);
}

const roundOrNull = (value: number | null): number | null =>
  value === null ? null : Math.round(value);

/** Reduces raw history to one value per day, weighting by how long each measurement lasted. */
export function summarise(history: History, days: readonly string[]): ProgressSummary {
  const alignment = new Map<string, Weighted>();
  const symmetry = new Map<string, Weighted>();
  const seconds = new Map<string, number>();
  const range = new Set(days);
  let sessionCount = 0;

  for (const session of history.sessions) {
    const day = dayKey(session.startedAt);
    if (!range.has(day)) continue;
    sessionCount += 1;
    const weight = Math.max(session.durationSeconds, 1);
    seconds.set(day, (seconds.get(day) ?? 0) + session.durationSeconds);
    if (session.alignmentScore !== null) add(alignment, day, session.alignmentScore, weight);
    if (session.symmetryScore !== null) add(symmetry, day, session.symmetryScore, weight);
  }
  for (const snapshot of history.posture) {
    const day = dayKey(snapshot.takenAt);
    if (!range.has(day)) continue;
    const weight = Math.max(snapshot.durationSeconds, 1);
    add(alignment, day, snapshot.score, weight);
    add(symmetry, day, symmetryFromTilt(snapshot.shoulderTilt), weight);
  }

  const toSeries = (map: Map<string, Weighted>): DayValue[] =>
    days.map((day) => {
      const entry = map.get(day);
      return { day, value: entry ? Math.round(entry.sum / entry.weight) : null };
    });
  const alignmentSeries = toSeries(alignment);
  const symmetrySeries = toSeries(symmetry);

  const zoneDays = new Map<PainZone, Set<string>>();
  const painDays = new Set<string>();
  for (const log of history.pain) {
    if (!range.has(log.day)) continue;
    for (const zone of log.zones) {
      painDays.add(log.day);
      zoneDays.set(zone, (zoneDays.get(zone) ?? new Set()).add(log.day));
    }
  }

  return {
    alignment: alignmentSeries,
    symmetry: symmetrySeries,
    minutes: days.map((day) => ({
      day,
      value: Math.round(((seconds.get(day) ?? 0) / 60) * 10) / 10,
    })),
    averageAlignment: roundOrNull(average(present(alignmentSeries))),
    averageSymmetry: roundOrNull(average(present(symmetrySeries))),
    alignmentChange: change(alignmentSeries),
    symmetryChange: change(symmetrySeries),
    totalMinutes: Math.round([...seconds.values()].reduce((sum, value) => sum + value, 0) / 60),
    activeDays: seconds.size,
    sessionCount,
    zones: PAIN_ZONES.map((zone) => ({ zone, days: zoneDays.get(zone)?.size ?? 0 }))
      .filter((item) => item.days > 0)
      .sort((a, b) => b.days - a.days),
    painDays: painDays.size,
  };
}

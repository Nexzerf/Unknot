import { EXERCISE_IDS, type ExerciseStats } from "@/lib/biomechanics/exercises";
import { isPainZone } from "@/lib/biomechanics/routine";
import { getDb } from "./database";
import type { PainLog, PostureSnapshot, SessionRecord, SyncedTable } from "./types";

const FORMAT = "unknot-export";
const VERSION = 1;

export interface ExportFile {
  format: typeof FORMAT;
  version: number;
  exportedAt: string;
  sessions: SessionRecord[];
  postureSnapshots: PostureSnapshot[];
  painLogs: PainLog[];
}

export class ImportError extends Error {}

/** Everything the current owner has recorded, as plain JSON. */
export async function exportData(ownerId: string | null): Promise<ExportFile> {
  const db = getDb();
  const mine = (record: { ownerId: string | null }) => record.ownerId === ownerId;
  const [sessions, postureSnapshots, painLogs] = await Promise.all([
    db.sessions.filter(mine).toArray(),
    db.postureSnapshots.filter(mine).toArray(),
    db.painLogs.filter(mine).toArray(),
  ]);
  // Account ids stay out of the file: it describes the person's data, not their account.
  const anonymous = <T extends { ownerId: string | null }>(records: T[]): T[] =>
    records.map((record) => ({ ...record, ownerId: null }));
  return {
    format: FORMAT,
    version: VERSION,
    exportedAt: new Date().toISOString(),
    sessions: anonymous(sessions),
    postureSnapshots: anonymous(postureSnapshots),
    painLogs: anonymous(painLogs),
  };
}

type Json = Record<string, unknown>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const inRange = (value: unknown, min: number, max: number): value is number =>
  isNumber(value) && value >= min && value <= max;
const isScore = (value: unknown): value is number | null =>
  value === null || inRange(value, 0, 100);
const isId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const isTime = (value: unknown): value is number => inRange(value, 1, 8.64e15);

function parseExercise(value: unknown): ExerciseStats | null {
  if (!isObject(value)) return null;
  const exerciseId = EXERCISE_IDS.find((id) => id === value.exerciseId);
  const { completedReps, targetReps, alignedMs, warningMs, shoulderHikes } = value;
  if (
    !exerciseId ||
    !inRange(completedReps, 0, 1000) ||
    !inRange(targetReps, 0, 1000) ||
    !inRange(alignedMs, 0, 1e9) ||
    !inRange(warningMs, 0, 1e9) ||
    !inRange(shoulderHikes, 0, 1e6)
  ) {
    return null;
  }
  const tilt = value.meanShoulderTilt;
  return {
    exerciseId,
    completedReps,
    targetReps,
    alignedMs,
    warningMs,
    shoulderHikes,
    meanShoulderTilt: inRange(tilt, 0, 90) ? tilt : null,
  };
}

/** Rebuilds a session from untrusted JSON, keeping only known fields. Null when invalid. */
export function parseSession(value: unknown, ownerId: string | null): SessionRecord | null {
  if (!isObject(value)) return null;
  const { id, startedAt, endedAt, durationSeconds, alignmentScore, symmetryScore } = value;
  if (
    !isId(id) ||
    !isTime(startedAt) ||
    !isTime(endedAt) ||
    !inRange(durationSeconds, 0, 86_400) ||
    !isScore(alignmentScore) ||
    !isScore(symmetryScore) ||
    !Array.isArray(value.exercises)
  ) {
    return null;
  }
  return {
    id,
    ownerId,
    startedAt,
    endedAt,
    durationSeconds,
    alignmentScore,
    symmetryScore,
    exercises: value.exercises
      .slice(0, 20)
      .map(parseExercise)
      .filter((stats): stats is ExerciseStats => stats !== null),
  };
}

export function parsePosture(value: unknown, ownerId: string | null): PostureSnapshot | null {
  if (!isObject(value)) return null;
  const { id, takenAt, durationSeconds, score, headDrop, cvaDelta, shoulderTilt, goodRatio } = value;
  if (
    !isId(id) ||
    !isTime(takenAt) ||
    !inRange(durationSeconds, 0, 86_400) ||
    !inRange(score, 0, 100) ||
    !inRange(headDrop, -10, 10) ||
    !inRange(cvaDelta, -10, 10) ||
    !inRange(shoulderTilt, -90, 90) ||
    !inRange(goodRatio, 0, 1)
  ) {
    return null;
  }
  return { id, ownerId, takenAt, durationSeconds, score, headDrop, cvaDelta, shoulderTilt, goodRatio };
}

export function parsePain(value: unknown, ownerId: string | null): PainLog | null {
  if (!isObject(value)) return null;
  const { id, day, loggedAt, zones } = value;
  if (!isId(id) || typeof day !== "string" || !DAY.test(day) || !isTime(loggedAt)) return null;
  if (Number.isNaN(new Date(`${day}T12:00:00`).getTime()) || !Array.isArray(zones)) return null;
  return { id, ownerId, day, loggedAt, zones: [...new Set(zones.filter(isPainZone))] };
}

export interface ImportResult {
  imported: number;
  skipped: number;
}

/** Merges an exported file. Existing records win, so importing twice changes nothing. */
export async function importData(text: string, ownerId: string | null): Promise<ImportResult> {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new ImportError("not_json");
  }
  if (!isObject(file) || file.format !== FORMAT) throw new ImportError("wrong_format");
  if (!isNumber(file.version) || file.version > VERSION) throw new ImportError("newer_version");

  const db = getDb();
  const result: ImportResult = { imported: 0, skipped: 0 };

  const merge = async <T extends { id: string }>(
    table: SyncedTable,
    values: unknown,
    parse: (value: unknown, owner: string | null) => T | null,
  ) => {
    const list = Array.isArray(values) ? values : [];
    const valid = list.map((value) => parse(value, ownerId)).filter((r): r is T => r !== null);
    const store = db.table<T, string>(table);
    const existing = new Set(await store.toCollection().primaryKeys());
    const fresh = valid.filter((record) => !existing.has(record.id));
    await store.bulkPut(fresh);
    if (ownerId) {
      await db.syncQueue.bulkPut(
        fresh.map((record) => ({
          id: `${table}:${record.id}`,
          table,
          recordId: record.id,
          ownerId,
          queuedAt: Date.now(),
          attempts: 0,
        })),
      );
    }
    result.imported += fresh.length;
    result.skipped += list.length - fresh.length;
  };

  await db.transaction("rw", [db.sessions, db.postureSnapshots, db.painLogs, db.syncQueue], async () => {
    await merge("sessions", file.sessions, parseSession);
    await merge("postureSnapshots", file.postureSnapshots, parsePosture);
    await merge("painLogs", file.painLogs, parsePain);
  });
  return result;
}

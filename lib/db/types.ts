import type { Baseline } from "@/lib/biomechanics/calibration";
import type { ExerciseStats } from "@/lib/biomechanics/exercises";
import type { PainZone } from "@/lib/biomechanics/routine";

interface OwnedRecord {
  /** Client-generated UUID; the idempotency key for sync. */
  id: string;
  /** Supabase user the record belongs to, or null while in Guest Mode. */
  ownerId: string | null;
}

export interface SessionRecord extends OwnedRecord {
  startedAt: number;
  endedAt: number;
  durationSeconds: number;
  /** 0..100, null when nothing could be measured. */
  alignmentScore: number | null;
  symmetryScore: number | null;
  exercises: ExerciseStats[];
}

/** Averages over a few minutes of Guardian monitoring. Never raw landmarks. */
export interface PostureSnapshot extends OwnedRecord {
  takenAt: number;
  durationSeconds: number;
  score: number;
  headDrop: number;
  cvaDelta: number;
  shoulderTilt: number;
  /** Share of the period spent in good posture, 0..1. */
  goodRatio: number;
}

export interface PainLog extends OwnedRecord {
  /** Local calendar day, YYYY-MM-DD. One log per day. */
  day: string;
  loggedAt: number;
  zones: PainZone[];
}

export const SYNCED_TABLES = ["sessions", "postureSnapshots", "painLogs"] as const;
export type SyncedTable = (typeof SYNCED_TABLES)[number];

export interface SyncQueueItem {
  /** `${table}:${recordId}`, so repeated edits collapse into one upload. */
  id: string;
  table: SyncedTable;
  recordId: string;
  ownerId: string;
  queuedAt: number;
  attempts: number;
}

export type UserBaseline = Baseline;

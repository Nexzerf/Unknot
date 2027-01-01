import { parsePain, parsePosture, parseSession } from "@/lib/db/transfer";
import type { PainLog, PostureSnapshot, SessionRecord, SyncedTable } from "@/lib/db/types";

type Row = Record<string, unknown>;
type AnyRecord = SessionRecord | PostureSnapshot | PainLog;

export const REMOTE_TABLE: Record<SyncedTable, string> = {
  sessions: "therapy_sessions",
  postureSnapshots: "posture_metrics",
  painLogs: "pain_logs",
};

const rounded = (value: number | null): number | null => (value === null ? null : Math.round(value));
const iso = (time: number): string => new Date(time).toISOString();
const ms = (value: unknown): number => (typeof value === "string" ? Date.parse(value) : Number.NaN);

/** Numerical summaries only. Images, video and landmarks do not exist in these types. */
export function toRow(table: SyncedTable, record: AnyRecord, userId: string): Row {
  const base = { client_id: record.id, user_id: userId };
  switch (table) {
    case "sessions": {
      const session = record as SessionRecord;
      return {
        ...base,
        started_at: iso(session.startedAt),
        ended_at: iso(session.endedAt),
        duration_seconds: Math.round(session.durationSeconds),
        alignment_score: rounded(session.alignmentScore),
        symmetry_score: rounded(session.symmetryScore),
        exercises: session.exercises,
      };
    }
    case "postureSnapshots": {
      const posture = record as PostureSnapshot;
      return {
        ...base,
        taken_at: iso(posture.takenAt),
        duration_seconds: Math.round(posture.durationSeconds),
        score: Math.round(posture.score),
        head_drop: posture.headDrop,
        cva_delta: posture.cvaDelta,
        shoulder_tilt: posture.shoulderTilt,
        good_ratio: posture.goodRatio,
      };
    }
    case "painLogs": {
      const pain = record as PainLog;
      return { ...base, day: pain.day, logged_at: iso(pain.loggedAt), zones: pain.zones };
    }
  }
}

/** Remote rows pass through the same validation as imported files. */
export function fromRow(table: SyncedTable, row: Row, userId: string): AnyRecord | null {
  switch (table) {
    case "sessions":
      return parseSession(
        {
          id: row.client_id,
          startedAt: ms(row.started_at),
          endedAt: ms(row.ended_at),
          durationSeconds: row.duration_seconds,
          alignmentScore: row.alignment_score,
          symmetryScore: row.symmetry_score,
          exercises: row.exercises,
        },
        userId,
      );
    case "postureSnapshots":
      return parsePosture(
        {
          id: row.client_id,
          takenAt: ms(row.taken_at),
          durationSeconds: row.duration_seconds,
          score: row.score,
          headDrop: row.head_drop,
          cvaDelta: row.cva_delta,
          shoulderTilt: row.shoulder_tilt,
          goodRatio: row.good_ratio,
        },
        userId,
      );
    case "painLogs":
      return parsePain(
        { id: row.client_id, day: row.day, loggedAt: ms(row.logged_at), zones: row.zones },
        userId,
      );
  }
}

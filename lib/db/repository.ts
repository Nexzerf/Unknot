import type { Baseline, BaselineView } from "@/lib/biomechanics/calibration";
import type { PainZone } from "@/lib/biomechanics/routine";
import { createId } from "@/lib/utils/id";
import { dayKey } from "@/lib/utils/time";
import { getDb } from "./database";
import { SYNCED_TABLES, type PainLog, type PostureSnapshot, type SessionRecord, type SyncedTable } from "./types";

let currentOwner: string | null = null;
let onQueued: (() => void) | null = null;

/** Set by the auth layer. Records written from now on belong to this user. */
export function setCurrentOwner(ownerId: string | null, queued: (() => void) | null = null): void {
  currentOwner = ownerId;
  onQueued = queued;
}

async function enqueue(table: SyncedTable, recordId: string, ownerId: string | null): Promise<void> {
  if (!ownerId) return;
  await getDb().syncQueue.put({
    id: `${table}:${recordId}`,
    table,
    recordId,
    ownerId,
    queuedAt: Date.now(),
    attempts: 0,
  });
  onQueued?.();
}

export async function saveSession(data: Omit<SessionRecord, "id" | "ownerId">): Promise<void> {
  const record: SessionRecord = { ...data, id: createId(), ownerId: currentOwner };
  await getDb().sessions.put(record);
  await enqueue("sessions", record.id, record.ownerId);
}

export async function savePostureSnapshot(
  data: Omit<PostureSnapshot, "id" | "ownerId">,
): Promise<void> {
  const record: PostureSnapshot = { ...data, id: createId(), ownerId: currentOwner };
  await getDb().postureSnapshots.put(record);
  await enqueue("postureSnapshots", record.id, record.ownerId);
}

/** Creates or replaces today's pain log. Clearing every zone keeps an empty log for the day. */
export async function saveTodayPain(zones: PainZone[], now: number = Date.now()): Promise<void> {
  const db = getDb();
  const ownerId = currentOwner;
  const day = dayKey(now);
  const id = await db.transaction("rw", db.painLogs, async () => {
    const existing = (await db.painLogs.where("day").equals(day).toArray())
      .filter((log) => log.ownerId === ownerId)
      .sort((a, b) => b.loggedAt - a.loggedAt)[0];
    if (!existing && zones.length === 0) return null;
    const record: PainLog = { id: existing?.id ?? createId(), ownerId, day, loggedAt: now, zones };
    await db.painLogs.put(record);
    return record.id;
  });
  if (id) await enqueue("painLogs", id, ownerId);
}

export async function getTodayPain(ownerId: string | null, now = Date.now()): Promise<PainZone[]> {
  const logs = await getDb().painLogs.where("day").equals(dayKey(now)).toArray();
  return (
    logs.filter((log) => log.ownerId === ownerId).sort((a, b) => b.loggedAt - a.loggedAt)[0]
      ?.zones ?? []
  );
}

export const saveBaseline = (baseline: Baseline): Promise<unknown> =>
  getDb().userBaseline.put(baseline);

export const getBaseline = (view: BaselineView): Promise<Baseline | undefined> =>
  getDb().userBaseline.get(view);

export interface History {
  sessions: SessionRecord[];
  posture: PostureSnapshot[];
  pain: PainLog[];
}

/** Records of one owner since a point in time, oldest first. */
export async function getHistory(ownerId: string | null, since: number): Promise<History> {
  const db = getDb();
  const mine = (record: { ownerId: string | null }) => record.ownerId === ownerId;
  const [sessions, posture, pain] = await Promise.all([
    db.sessions.where("startedAt").aboveOrEqual(since).filter(mine).sortBy("startedAt"),
    db.postureSnapshots.where("takenAt").aboveOrEqual(since).filter(mine).sortBy("takenAt"),
    db.painLogs.where("day").aboveOrEqual(dayKey(since)).filter(mine).sortBy("day"),
  ]);
  return { sessions, posture, pain };
}

/** Moves Guest Mode records into the account that just signed in, and queues them for upload. */
export async function claimGuestRecords(ownerId: string): Promise<number> {
  const db = getDb();
  return db.transaction("rw", [db.sessions, db.postureSnapshots, db.painLogs, db.syncQueue], async () => {
    let claimed = 0;
    for (const name of SYNCED_TABLES) {
      const ids: string[] = [];
      await db
        .table<{ id: string; ownerId: string | null }, string>(name)
        .filter((record) => record.ownerId === null)
        .modify((record) => {
          record.ownerId = ownerId;
          ids.push(record.id);
        });
      await db.syncQueue.bulkPut(
        ids.map((recordId) => ({
          id: `${name}:${recordId}`,
          table: name,
          recordId,
          ownerId,
          queuedAt: Date.now(),
          attempts: 0,
        })),
      );
      claimed += ids.length;
    }
    return claimed;
  });
}

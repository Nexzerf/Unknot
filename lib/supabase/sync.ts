import type { SupabaseClient } from "@supabase/supabase-js";
import { getDb } from "@/lib/db/database";
import {
  SYNCED_TABLES,
  type PainLog,
  type PostureSnapshot,
  type SessionRecord,
  type SyncedTable,
} from "@/lib/db/types";
import { REMOTE_TABLE, fromRow, toRow } from "./rows";

export type SyncClient = Pick<SupabaseClient, "from">;
type AnyRecord = SessionRecord | PostureSnapshot | PainLog;

const PUSH_BATCH = 200;
const PULL_PAGE = 500;

/**
 * Uploads queued summaries. Upserts are keyed by (user_id, client_id), so retrying after a lost
 * response can never create duplicates.
 */
export async function pushQueue(client: SyncClient, userId: string): Promise<number> {
  const db = getDb();
  let pushed = 0;
  for (const table of SYNCED_TABLES) {
    for (;;) {
      const items = await db.syncQueue
        .filter((item) => item.table === table && item.ownerId === userId)
        .limit(PUSH_BATCH)
        .toArray();
      if (items.length === 0) break;
      const records = await db
        .table<AnyRecord, string>(table)
        .bulkGet(items.map((item) => item.recordId));
      const rows = records
        .filter((record): record is AnyRecord => record?.ownerId === userId)
        .map((record) => toRow(table, record, userId));

      if (rows.length > 0) {
        const { error } = await client
          .from(REMOTE_TABLE[table])
          .upsert(rows, { onConflict: "user_id,client_id" });
        if (error) {
          await db.syncQueue.bulkPut(
            items.map((item) => ({ ...item, attempts: item.attempts + 1 })),
          );
          throw new Error(error.message);
        }
      }
      // An entry that was queued again during the upload holds newer data: leave it in place.
      await db.transaction("rw", db.syncQueue, async () => {
        for (const item of items) {
          const current = await db.syncQueue.get(item.id);
          if (current && current.queuedAt === item.queuedAt) await db.syncQueue.delete(item.id);
        }
      });
      pushed += rows.length;
    }
  }
  return pushed;
}

/** Downloads history from other devices. Records still waiting to upload are not overwritten. */
export async function pullHistory(client: SyncClient, userId: string): Promise<number> {
  const db = getDb();
  let pulled = 0;
  for (const table of SYNCED_TABLES) {
    for (let from = 0; ; from += PULL_PAGE) {
      const { data, error } = await client
        .from(REMOTE_TABLE[table])
        .select("*")
        .order("client_id")
        .range(from, from + PULL_PAGE - 1);
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as Record<string, unknown>[];
      const records = rows
        .map((row) => fromRow(table, row, userId))
        .filter((record): record is AnyRecord => record !== null);
      await db.transaction("rw", [db.table(table), db.syncQueue], async () => {
        const pending = new Set(await db.syncQueue.toCollection().primaryKeys());
        const incoming = records.filter((record) => !pending.has(`${table}:${record.id}`));
        await db.table<AnyRecord, string>(table as SyncedTable).bulkPut(incoming);
        pulled += incoming.length;
      });
      if (rows.length < PULL_PAGE) break;
    }
  }
  return pulled;
}

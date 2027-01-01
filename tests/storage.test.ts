import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db/database";
import {
  claimGuestRecords,
  getHistory,
  getTodayPain,
  savePostureSnapshot,
  saveSession,
  saveTodayPain,
  setCurrentOwner,
} from "@/lib/db/repository";
import { ImportError, exportData, importData } from "@/lib/db/transfer";
import { pullHistory, pushQueue, type SyncClient } from "@/lib/supabase/sync";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

const session = (startedAt = Date.now()) => ({
  startedAt,
  endedAt: startedAt + 200_000,
  durationSeconds: 200,
  alignmentScore: 88,
  symmetryScore: 92,
  exercises: [
    {
      exerciseId: "w-retraction" as const,
      completedReps: 8,
      targetReps: 8,
      alignedMs: 40_000,
      warningMs: 4000,
      shoulderHikes: 2,
      meanShoulderTilt: 1.2,
    },
  ],
});

/** In-memory stand-in for PostgREST, with the same unique key as supabase/schema.sql. */
function fakeRemote() {
  const tables = new Map<string, Map<string, Record<string, unknown>>>();
  const state = { failing: false, requests: 0 };
  const client = {
    from(name: string) {
      const rows = tables.get(name) ?? tables.set(name, new Map()).get(name)!;
      return {
        async upsert(values: Record<string, unknown>[]) {
          state.requests += 1;
          if (state.failing) return { error: { message: "offline" } };
          for (const row of values) rows.set(`${row.user_id}:${row.client_id}`, row);
          return { error: null };
        },
        select: () => ({
          order: () => ({
            range: async (from: number, to: number) => ({
              data: [...rows.values()].slice(from, to + 1),
              error: null,
            }),
          }),
        }),
      };
    },
  };
  return { client: client as unknown as SyncClient, tables, state };
}

beforeEach(async () => {
  setCurrentOwner(null);
  await Promise.all(getDb().tables.map((table) => table.clear()));
});

describe("guest mode", () => {
  it("saves locally and never queues anything for upload", async () => {
    await saveSession(session());
    expect((await getHistory(null, 0)).sessions).toHaveLength(1);
    expect(await getDb().syncQueue.count()).toBe(0);
  });

  it("keeps one pain log per day", async () => {
    await saveTodayPain([]);
    expect(await getDb().painLogs.count()).toBe(0);
    await saveTodayPain(["neck"]);
    await saveTodayPain(["neck", "scapula-left"]);
    expect(await getDb().painLogs.count()).toBe(1);
    expect(await getTodayPain(null)).toEqual(["neck", "scapula-left"]);
  });
});

describe("export and import", () => {
  it("restores everything on another device and is safe to repeat", async () => {
    await saveSession(session());
    await saveTodayPain(["chest"]);
    const text = JSON.stringify(await exportData(null));
    await Promise.all(getDb().tables.map((table) => table.clear()));
    expect(await importData(text, null)).toEqual({ imported: 2, skipped: 0 });
    expect(await importData(text, null)).toEqual({ imported: 0, skipped: 2 });
    expect((await getHistory(null, 0)).sessions[0].exercises[0].completedReps).toBe(8);
  });

  it("does not put the account id in the file", async () => {
    setCurrentOwner(USER);
    await saveSession(session());
    expect(JSON.stringify(await exportData(USER))).not.toContain(USER);
  });

  it("rejects foreign files and drops malformed records", async () => {
    await expect(importData("{oops", null)).rejects.toThrow(ImportError);
    await expect(importData('{"format":"other"}', null)).rejects.toThrow("wrong_format");
    const text = JSON.stringify({
      format: "unknot-export",
      version: 1,
      sessions: [{ id: "x" }, null, { ...session(), id: USER, alignmentScore: 9000 }],
      painLogs: [{ id: USER, day: "2026-01-05", loggedAt: 1, zones: ["neck", "<script>"] }],
    });
    expect(await importData(text, null)).toEqual({ imported: 1, skipped: 3 });
    expect((await getDb().painLogs.toArray())[0].zones).toEqual(["neck"]);
  });
});

describe("account sync", () => {
  it("uploads guest history after sign-in, and repeating it creates no duplicates", async () => {
    const remote = fakeRemote();
    await saveSession(session());
    await saveTodayPain(["neck"]);
    expect(await claimGuestRecords(USER)).toBe(2);
    setCurrentOwner(USER);
    await pushQueue(remote.client, USER);
    expect(await getDb().syncQueue.count()).toBe(0);

    await getDb().syncQueue.put({
      id: "again",
      table: "sessions",
      recordId: (await getDb().sessions.toArray())[0].id,
      ownerId: USER,
      queuedAt: 1,
      attempts: 0,
    });
    await pushQueue(remote.client, USER);
    expect(remote.tables.get("therapy_sessions")?.size).toBe(1);
    expect(remote.tables.get("pain_logs")?.size).toBe(1);
  });

  it("keeps the queue when the network fails and delivers it later", async () => {
    const remote = fakeRemote();
    setCurrentOwner(USER);
    await saveSession(session());
    remote.state.failing = true;
    await expect(pushQueue(remote.client, USER)).rejects.toThrow("offline");
    expect(await getDb().syncQueue.count()).toBe(1);
    remote.state.failing = false;
    expect(await pushQueue(remote.client, USER)).toBe(1);
  });

  it("restores history on a new device", async () => {
    const remote = fakeRemote();
    setCurrentOwner(USER);
    const original = session(1_790_000_000_000);
    await saveSession(original);
    await savePostureSnapshot({
      takenAt: 1_790_000_000_000,
      durationSeconds: 300,
      score: 81,
      headDrop: 0.05,
      cvaDelta: 0.02,
      shoulderTilt: -1.5,
      goodRatio: 0.9,
    });
    await pushQueue(remote.client, USER);
    await Promise.all(getDb().tables.map((table) => table.clear()));
    expect(await pullHistory(remote.client, USER)).toBe(2);
    const history = await getHistory(USER, 0);
    expect(history.sessions[0]).toMatchObject(original);
    expect(history.posture[0]).toMatchObject({ score: 81, shoulderTilt: -1.5 });
  });

  it("never mixes two people who share a computer", async () => {
    const remote = fakeRemote();
    setCurrentOwner(USER);
    await saveSession(session());
    setCurrentOwner(OTHER);
    expect(await claimGuestRecords(OTHER)).toBe(0);
    await pushQueue(remote.client, OTHER);
    expect(remote.state.requests).toBe(0);
    expect((await getHistory(OTHER, 0)).sessions).toHaveLength(0);
    expect((await getHistory(null, 0)).sessions).toHaveLength(0);
  });

  it("sends only numerical summaries", async () => {
    const remote = fakeRemote();
    setCurrentOwner(USER);
    await saveSession(session());
    await pushQueue(remote.client, USER);
    const [row] = remote.tables.get("therapy_sessions")!.values();
    expect(Object.keys(row).sort()).toEqual([
      "alignment_score",
      "client_id",
      "duration_seconds",
      "ended_at",
      "exercises",
      "started_at",
      "symmetry_score",
      "user_id",
    ]);
  });
});

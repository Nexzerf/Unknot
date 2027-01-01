import { Dexie, type EntityTable } from "dexie";
import type {
  PainLog,
  PostureSnapshot,
  SessionRecord,
  SyncQueueItem,
  UserBaseline,
} from "./types";

export class UnknotDatabase extends Dexie {
  sessions!: EntityTable<SessionRecord, "id">;
  postureSnapshots!: EntityTable<PostureSnapshot, "id">;
  painLogs!: EntityTable<PainLog, "id">;
  userBaseline!: EntityTable<UserBaseline, "view">;
  syncQueue!: EntityTable<SyncQueueItem, "id">;

  constructor(name = "unknot") {
    super(name);
    this.version(1).stores({
      sessions: "id, startedAt",
      postureSnapshots: "id, takenAt",
      painLogs: "id, day",
      userBaseline: "view",
      syncQueue: "id, queuedAt",
    });
  }
}

let instance: UnknotDatabase | null = null;

/** Opened on first use, so importing this module is safe during server rendering. */
export function getDb(): UnknotDatabase {
  instance ??= new UnknotDatabase();
  return instance;
}

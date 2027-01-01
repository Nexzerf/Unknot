"use client";

import type { User } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { claimGuestRecords, setCurrentOwner } from "@/lib/db/repository";
import { supabaseConfig } from "@/lib/supabase/config";

export type SyncStatus = "idle" | "syncing" | "synced" | "error";

interface AccountValue {
  /** False when the deployment has no Supabase project: the account UI stays hidden. */
  available: boolean;
  /** False until the stored session has been read. */
  resolved: boolean;
  email: string | null;
  /** Owner of the records to show: a user id, or null for Guest Mode. */
  ownerId: string | null;
  sync: SyncStatus;
  syncNow: () => Promise<void>;
  sendMagicLink: (email: string) => Promise<boolean>;
  signInWithGoogle: () => Promise<boolean>;
  signOut: () => Promise<void>;
}

const AccountContext = createContext<AccountValue | null>(null);

export function useAccount(): AccountValue {
  const value = useContext(AccountContext);
  if (!value) throw new Error("useAccount must be used inside AccountProvider");
  return value;
}

/** Loaded on demand, so guests never download the Supabase client. */
const loadClient = async () => (await import("@/lib/supabase/client")).getSupabase();
const callbackUrl = () => `${window.location.origin}/auth/callback`;
const PUSH_DELAY_MS = 1500;

export function AccountProvider({ children }: { children: ReactNode }) {
  const available = supabaseConfig !== null;
  const [user, setUser] = useState<User | null>(null);
  const [resolved, setResolved] = useState(!available);
  const [sync, setSync] = useState<SyncStatus>("idle");
  const syncing = useRef<Promise<void> | null>(null);

  const runSync = useCallback((userId: string, pull: boolean): Promise<void> => {
    const run = async () => {
      setSync("syncing");
      try {
        const [client, { pushQueue, pullHistory }] = await Promise.all([
          loadClient(),
          import("@/lib/supabase/sync"),
        ]);
        if (!client) return;
        await pushQueue(client, userId);
        if (pull) await pullHistory(client, userId);
        setSync("synced");
      } catch (error) {
        console.warn("[unknot] Sync postponed", error);
        setSync("error");
      }
    };
    // One sync at a time; a request made meanwhile runs right after.
    const queued = (syncing.current ?? Promise.resolve()).then(run);
    syncing.current = queued;
    return queued;
  }, []);

  useEffect(() => {
    if (!available) return;
    let active = true;
    let unsubscribe = () => undefined as void;
    const connect = async () => {
      const client = await loadClient();
      if (!client || !active) return;
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        // Only local state here: awaiting Supabase calls inside this callback deadlocks the client.
        const next = session?.user ?? null;
        setUser((current) => (current?.id === next?.id ? current : next));
        setResolved(true);
      });
      unsubscribe = () => data.subscription.unsubscribe();
    };
    connect().catch(() => {
      // Offline on first load: local history must still open.
      if (active) setResolved(true);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [available]);

  const userId = user?.id ?? null;
  useEffect(() => {
    if (!userId) {
      setCurrentOwner(null);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pushSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void runSync(userId, false), PUSH_DELAY_MS);
    };
    setCurrentOwner(userId, pushSoon);
    void claimGuestRecords(userId).then(() => runSync(userId, true));
    window.addEventListener("online", pushSoon);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("online", pushSoon);
      setCurrentOwner(null);
    };
  }, [userId, runSync]);

  const value = useMemo<AccountValue>(
    () => ({
      available,
      resolved,
      email: user?.email ?? null,
      ownerId: userId,
      sync,
      syncNow: () => (userId ? runSync(userId, true) : Promise.resolve()),
      sendMagicLink: async (email) => {
        const client = await loadClient();
        if (!client) return false;
        const { error } = await client.auth.signInWithOtp({
          email,
          options: { emailRedirectTo: callbackUrl() },
        });
        return !error;
      },
      signInWithGoogle: async () => {
        const client = await loadClient();
        if (!client) return false;
        const { error } = await client.auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo: callbackUrl() },
        });
        return !error;
      },
      signOut: async () => {
        const client = await loadClient();
        // "local" keeps the user's other devices signed in, and works offline.
        await client?.auth.signOut({ scope: "local" });
        setSync("idle");
      },
    }),
    [available, resolved, runSync, sync, user?.email, userId],
  );

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

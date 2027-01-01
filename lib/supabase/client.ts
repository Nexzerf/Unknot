import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

function isHttpUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** False means Local-Only Guest Mode: no account UI, no network calls. */
export const isSupabaseConfigured = isHttpUrl(url) && Boolean(anonKey);

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (!isHttpUrl(url) || !anonKey || typeof window === "undefined") return null;
  client ??= createBrowserClient(url, anonKey);
  return client;
}

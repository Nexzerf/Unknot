import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseConfig } from "./config";

let client: SupabaseClient | null = null;

/** Browser client, or null in Guest Mode. Import lazily: guests never download this code. */
export function getSupabase(): SupabaseClient | null {
  if (!supabaseConfig || typeof window === "undefined") return null;
  client ??= createBrowserClient(supabaseConfig.url, supabaseConfig.anonKey);
  return client;
}

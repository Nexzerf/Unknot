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

/** Null means Local-Only Guest Mode: no account UI and no network calls. */
export const supabaseConfig: { url: string; anonKey: string } | null =
  isHttpUrl(url) && anonKey ? { url, anonKey } : null;

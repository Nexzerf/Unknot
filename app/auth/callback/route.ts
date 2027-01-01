import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseConfig } from "@/lib/supabase/config";

/** Completes Magic Link and Google sign-in by exchanging the one-time code for a session. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const destination = new URL("/progress", request.nextUrl.origin);
  const code = request.nextUrl.searchParams.get("code");
  if (!supabaseConfig || !code) {
    destination.searchParams.set("auth", "error");
    return NextResponse.redirect(destination);
  }

  const cookieStore = await cookies();
  const supabase = createServerClient(supabaseConfig.url, supabaseConfig.anonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (items) =>
        items.forEach(({ name, value, options }) => cookieStore.set(name, value, options)),
    },
  });
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  destination.searchParams.set("auth", error ? "error" : "success");
  return NextResponse.redirect(destination);
}

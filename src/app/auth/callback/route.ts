import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Ritorno del login di Supabase Auth (PKCE): scambia il codice con la
 * sessione. I cookie di sessione li scrive `createServerSupabase`.
 *
 * Il login attuale del sito resta quello di Firebase: questa rotta serve
 * quando si attiva anche Supabase Auth.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code") || "";
  const next = url.searchParams.get("next") || "";
  const target = next.startsWith("/") && !next.startsWith("//") ? next : "/area";
  if (code) {
    try {
      const supabase = await createServerSupabase();
      await supabase.auth.exchangeCodeForSession(code);
    } catch {
      return NextResponse.redirect(new URL("/login?errore=accesso-supabase-non-riuscito", url.origin));
    }
  }
  return NextResponse.redirect(new URL(target, url.origin));
}

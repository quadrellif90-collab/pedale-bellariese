import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabasePublishableKey, supabaseUrl } from "./config";

/**
 * Client Supabase per pagine, Server Actions e route handler.
 *
 * Legge e aggiorna i cookie di sessione di Supabase Auth: è il client da
 * usare quando si fanno query per conto dell'utente collegato (le RLS valgono
 * come nel browser). Per operazioni amministrative c'è `createAdminSupabase`.
 */
export async function createServerSupabase(): Promise<SupabaseClient> {
  const cookieStore = await cookies();
  return createServerClient(supabaseUrl(), supabasePublishableKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Nei Server Component i cookie sono in sola lettura:
          // l'aggiornamento avviene nella Server Action o nel route handler.
        }
      },
    },
  });
}

import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseSecretKey, supabaseUrl } from "./config";

/**
 * Client Supabase con la chiave secret (service role): bypassa le RLS.
 *
 * Solo server e solo per compiti amministrativi (manutenzione, import,
 * job). La chiave sta nelle schede protette dell'hosting: se manca, il
 * messaggio dice quale variabile aggiungere.
 */
export function createAdminSupabase(): SupabaseClient {
  const key = supabaseSecretKey();
  if (!key) {
    throw new Error("SUPABASE_SECRET_KEY mancante: aggiungila nelle variabili d'ambiente dell'hosting.");
  }
  return createClient(supabaseUrl(), key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

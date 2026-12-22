import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabasePublishableKey, supabaseUrl } from "./config";

/**
 * Client Supabase per il browser (componenti `"use client"`).
 *
 * Usa la chiave pubblicabile: chiunque può vederla, ma le policy RLS
 * limitano righe e operazioni. Per dati riservati usare il client del server.
 */
export function createBrowserSupabase(): SupabaseClient {
  return createBrowserClient(supabaseUrl(), supabasePublishableKey());
}

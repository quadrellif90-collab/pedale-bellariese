/**
 * Configurazione Supabase del progetto «pedale», letta dalle variabili
 * d'ambiente con i default pubblici di `src/lib/project-defaults.ts`.
 *
 * - URL e chiave pubblicabile sono pubblici: possono stare nel browser.
 * - La chiave secret (service role) è un segreto: arriva solo dalle schede
 *   protette dell'hosting e resta sul server (`src/lib/supabase/documents.ts`).
 *
 * File senza `server-only`: lo usano sia il client del browser sia il server.
 */

import { SUPABASE_DEFAULTS } from "@/lib/project-defaults";

/** URL del progetto Supabase, senza barra finale. */
export function supabaseUrl(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || SUPABASE_DEFAULTS.url)
    .trim()
    .replace(/\/+$/, "");
}

/** Chiave pubblicabile: è fatta per stare nel browser, limitata dalle RLS. */
export function supabasePublishableKey(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    SUPABASE_DEFAULTS.publishableKey
  ).trim();
}

/** Chiave secret (service role): solo server, bypassa le RLS. */
export function supabaseSecretKey(): string {
  return (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
}

/** URL delle chiavi pubbliche JWKS per verificare i JWT utente sul server. */
export function supabaseJwksUrl(): string {
  return (
    process.env.SUPABASE_JWKS_URL || `${supabaseUrl()}/auth/v1/.well-known/jwks.json`
  ).trim();
}

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseUrl() && supabasePublishableKey());
}

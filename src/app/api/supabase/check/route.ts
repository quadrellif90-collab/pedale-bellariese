import { NextResponse } from "next/server";
import { getSessionUser, hasPermission } from "@/lib/auth";
import { createClient } from "@supabase/supabase-js";
import {
  isSupabaseConfigured,
  supabasePublishableKey,
  supabaseSecretKey,
  supabaseUrl,
} from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

/**
 * Verifica della connessione a Supabase (solo lettura, solo staff settings.manage).
 *
 * - Senza parametri: controlla che il progetto risponda (`/auth/v1/health`) e,
 *   se c'è la chiave secret, elenca le tabelle esposte dall'API REST.
 * - Con `?table=nome&limit=3`: legge alcune righe di quella tabella con la
 *   chiave pubblicabile (valgono le RLS, come nel browser).
 *
 * Nota: l'API REST accetta la chiave pubblicabile sulle rotte delle tabelle;
 * la radice `/rest/v1/` (elenco tabelle) vuole la chiave secret. Le chiavi
 * pubblicabili e secret viaggiano sull'header `apikey`, non su `Authorization`.
 */
export async function GET(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "Non autenticato." }, { status: 401 });
  }
  if (!hasPermission(session, "settings.manage")) {
    return NextResponse.json({ ok: false, error: "Non autorizzato." }, { status: 403 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { ok: false, configured: false, error: "Configurazione Supabase mancante." },
      { status: 503 },
    );
  }
  const url = supabaseUrl();
  const publishableKey = supabasePublishableKey();
  const secretKey = supabaseSecretKey();
  const project = url.replace(/^https?:\/\//, "").replace(/\.supabase\.co$/, "");
  const params = new URL(request.url).searchParams;
  const table = String(params.get("table") || "").trim();

  if (table) {
    if (!/^[a-z0-9_]+$/.test(table)) {
      return NextResponse.json(
        { ok: false, configured: true, project, error: "Nome tabella non valido." },
        { status: 400 },
      );
    }
    const limit = Math.min(Math.max(Number(params.get("limit") || 3) || 3, 1), 10);
    try {
      const supabase = createClient(url, publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await supabase.from(table).select("*").limit(limit);
      return NextResponse.json({
        ok: !error,
        configured: true,
        project,
        table,
        rows: data ?? [],
        error: error?.message || "",
      });
    } catch (error: any) {
      return NextResponse.json({
        ok: false,
        configured: true,
        project,
        table,
        rows: [],
        error: String(error?.message || error),
      });
    }
  }

  let reachable = false;
  let reachError = "";
  try {
    const res = await fetch(`${url}/auth/v1/health`, {
      headers: { apikey: publishableKey },
      cache: "no-store",
    });
    reachable = res.ok;
    if (!res.ok) reachError = `Auth health ${res.status}`;
  } catch (error: any) {
    reachError = String(error?.message || error);
  }

  let tables: string[] | null = null;
  let tablesError = "";
  if (secretKey) {
    try {
      const res = await fetch(`${url}/rest/v1/`, {
        headers: { apikey: secretKey, Accept: "application/openapi+json" },
        cache: "no-store",
      });
      if (res.ok) {
        const spec: any = await res.json().catch(() => ({}));
        tables = Object.keys(spec?.definitions || spec?.components?.schemas || {}).filter((name) =>
          /^[a-z0-9_]+$/.test(name),
        );
      } else {
        tablesError = `API REST ${res.status}`;
      }
    } catch (error: any) {
      tablesError = String(error?.message || error);
    }
  }

  return NextResponse.json({
    ok: reachable,
    configured: true,
    project,
    reachable,
    tables,
    tablesNeedsSecretKey: !secretKey,
    error: reachError || tablesError,
    at: new Date().toISOString(),
  });
}

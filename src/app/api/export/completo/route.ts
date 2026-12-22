import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, hasPermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { listAllDocs, COLLECTIONS } from "@/lib/firebase/firestore";
import { getErrorMessage } from "@/lib/utils";
import { redactSecrets } from "@/lib/export-redact";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

/** Chiavi della riga `settings/system` che non devono mai uscire dal server.
 *  Sono i segreti generati dal bootstrap (`*_secret`) più le chiavi push. */
const REDACTED_SETTING_KEYS = new Set([
  "cron_secret",
  "unsubscribe_secret",
  "unsubscribe_legacy_secret",
  "email_secret",
  "telegram_webhook_secret",
  "brevo_webhook_secret",
  "sendgrid_webhook_secret",
  "vapid_private_key",
]);

function isSecretSettingKey(key: string): boolean {
  return REDACTED_SETTING_KEYS.has(key) || /(^|_)secret$/i.test(key) || /secret_?key$/i.test(key);
}

function stripedRow(collectionId: string, row: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(row || {})) {
    if (key.startsWith("_")) continue;
    out[key] = redactSecrets(value);
  }
  if (collectionId === "settings" && out.id === "system") {
    let parsed: any = out.value;
    if (typeof parsed === "string") {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        parsed = null;
      }
    }
    if (parsed && typeof parsed === "object") {
      for (const key of Object.keys(parsed)) {
        if (isSecretSettingKey(key)) parsed[key] = "[rimosso nell'export]";
      }
      out.value = JSON.stringify(parsed);
    }
  }
  return out;
}

/**
 * Export completo del database in NDJSON (una riga JSON per record), per portabilità:
 * un file leggibile riga per riga, importabile in un altro progetto Firebase o altrove.
 * Richiede `settings.manage`; i segreti di sistema vengono oscurati.
 */
export async function GET(_req: NextRequest) {
  const session = await getSessionUser();
  if (!session) return new NextResponse("Accesso richiesto", { status: 401 });
  if (!hasPermission(session, "settings.manage")) return new NextResponse("Non autorizzato", { status: 403 });

  const encoder = new TextEncoder();
  const tables = Object.values(COLLECTIONS);
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (value: Record<string, any>) => controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
      emit({
        type: "meta",
        project_id: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "pedale-bellariese",
        exported_at: new Date().toISOString(),
        tables,
        counts: {},
      });
      const counts: Record<string, number> = {};
      for (const tableId of tables) {
        let rows: Record<string, any>[] = [];
        try {
          rows = await listAllDocs<Record<string, any>>(tableId, [], null, 100000);
        } catch (error) {
          emit({ type: "error", table: tableId, message: getErrorMessage(error) });
          counts[tableId] = 0;
          continue;
        }
        counts[tableId] = rows.length;
        for (const row of rows) emit({ type: "row", table: tableId, data: stripedRow(tableId, row) });
      }
      emit({ type: "end", exported_at: new Date().toISOString(), counts });
      controller.close();
    },
  });

  try {
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "database.export",
      entityType: "database",
      entityId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "pedale-bellariese",
      summary: "Export completo del database (NDJSON)",
    });
  } catch (error) {
    console.warn("[export completo] audit:", getErrorMessage(error));
  }

  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Content-Disposition": `attachment; filename="backup-${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'pedale-bellariese'}-${stamp}.ndjson"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
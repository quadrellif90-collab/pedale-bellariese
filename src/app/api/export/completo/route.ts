import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, hasPermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { listAllRows } from "@/lib/appwrite/server";
import { DATABASE_ID, TABLE_IDS } from "@/lib/appwrite/schema";
import { getErrorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

/** Chiavi della riga `settings/system` che non devono mai uscire dal server. */
const REDACTED_SETTING_KEYS = new Set([
  "cron_secret",
  "unsubscribe_secret",
  "telegram_webhook_secret",
  "brevo_webhook_secret",
  "vapid_private_key",
]);

function stripedRow(tableId: string, row: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(row || {})) {
    if (key === "$permissions") continue;
    out[key] = value;
  }
  if (tableId === "settings" && out.$id === "system") {
    let parsed: any = out.value;
    if (typeof parsed === "string") {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        parsed = null;
      }
    }
    if (parsed && typeof parsed === "object") {
      for (const key of REDACTED_SETTING_KEYS) {
        if (key in parsed) parsed[key] = "[rimosso nell'export]";
      }
      out.value = JSON.stringify(parsed);
    }
  }
  return out;
}

/**
 * Export completo del database in NDJSON (una riga JSON per record), per portabilitÃ :
 * un file leggibile riga per riga, importabile in un altro progetto Appwrite o altrove.
 * Richiede `settings.manage`; i segreti di sistema vengono oscurati.
 */
export async function GET(_req: NextRequest) {
  const session = await getSessionUser();
  if (!session) return new NextResponse("Accesso richiesto", { status: 401 });
  if (!hasPermission(session, "settings.manage")) return new NextResponse("Non autorizzato", { status: 403 });

  const encoder = new TextEncoder();
  const tables = [...TABLE_IDS];
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (value: Record<string, any>) => controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
      emit({
        type: "meta",
        database_id: DATABASE_ID,
        exported_at: new Date().toISOString(),
        tables,
        counts: {},
      });
      const counts: Record<string, number> = {};
      for (const tableId of tables) {
        let rows: Record<string, any>[] = [];
        try {
          rows = await listAllRows<Record<string, any>>(tableId, [], 100000);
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
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "database.export",
      entityType: "database",
      entityId: DATABASE_ID,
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
      "Content-Disposition": `attachment; filename="backup-${DATABASE_ID}-${stamp}.ndjson"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}


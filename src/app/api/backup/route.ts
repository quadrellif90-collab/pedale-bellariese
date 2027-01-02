import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, hasPermission } from "@/lib/auth";
import { logSensitiveAccess } from "@/lib/audit";
import { getSystemConfig } from "@/lib/notifications";
import { isBackupKey } from "@/lib/storage-keys";
import { getErrorMessage } from "@/lib/utils";
import { buildBackupZip, downloadScheduledBackup, recordManualBackup } from "@/lib/backup-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

function zipResponse(bytes: ArrayBuffer | Uint8Array, fileName: string): NextResponse {
  const safeName = String(fileName || "backup.zip").replace(/[^\w.\-]+/g, "-") || "backup.zip";
  const body = bytes instanceof Uint8Array ? Buffer.from(bytes) : Buffer.from(new Uint8Array(bytes));
  return new NextResponse(body as any, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${safeName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * Backup completo del club in ZIP: manifest.json, data.ndjson (con segreti
 * oscurati) e file del bucket in files/. Con `?ultimo=1` scarica l'ultimo
 * backup pianificato salvato dal cron in backups/.
 */
export async function GET(req: NextRequest) {
  const session = await getSessionUser();
  if (!session) return new NextResponse("Accesso richiesto", { status: 401 });
  if (!hasPermission(session, "system.manage")) return new NextResponse("Non autorizzato", { status: 403 });

  const latest = new URL(req.url).searchParams.get("ultimo") === "1";
  try {
    if (latest) {
      const system = await getSystemConfig();
      const key = String(system?.last_backup_key || "");
      if (!isBackupKey(key)) {
        return new NextResponse("Nessun backup pianificato disponibile.", { status: 404 });
      }
      await logSensitiveAccess({ actorUserId: session.uid, actorName: session.displayName || session.email || "", action: "backup.scarica", entityType: "backup", entityId: "ultimo-pianificato", summary: "Download ultimo backup pianificato" });
      const file = await downloadScheduledBackup(key);
      return zipResponse(file.buffer, key.split("/").pop() || "backup.zip");
    }
    const built = await buildBackupZip(new Date());
    const collectionErrors = built.manifest.data.errors;
    if (collectionErrors.length) {
      // ZIP parziale: si scarica comunque (meglio di niente), ma non si
      // registra come ultimo backup riuscito.
      console.warn("[backup] collezioni non lette:", collectionErrors.map((e) => e.table).join(", "));
    } else await recordManualBackup({
      fileName: built.fileName,
      size: built.zip.byteLength,
      files: built.manifest.files.count,
      documents: built.manifest.data.documents,
    }).catch((error) => console.warn("[backup] registrazione ultimo backup:", getErrorMessage(error)));
    await logSensitiveAccess({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "backup.scarica",
      entityType: "backup",
      entityId: built.manifest.project_id,
      summary: `Backup completo scaricato: ${built.manifest.data.documents} documenti, ${built.manifest.files.count} file${collectionErrors.length ? ` (parziale, collezioni non lette: ${collectionErrors.map((e) => e.table).join(", ")})` : ""}`,
    });
    return zipResponse(built.zip, built.fileName);
  } catch (error) {
    return new NextResponse("Backup non riuscito", { status: 500 });
  }
}

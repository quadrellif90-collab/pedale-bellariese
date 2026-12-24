import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, hasPermission } from "@/lib/auth";
import { BACKUP_MAX_RESTORE_BYTES } from "@/lib/backup";
import { restoreBackupZip } from "@/lib/backup-server";
import { getErrorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Ripristino guidato da un backup ZIP: riceve il file e i flag `restore_data` /
 * `restore_files`, con conferma esplicita `confirm=RIPRISTINA`. Richiede
 * `settings.manage`; i segreti attuali di `settings/system` restano quelli del server.
 */
export async function POST(req: NextRequest) {
  const session = await getSessionUser();
  if (!session) return NextResponse.json({ ok: false, error: "Accesso richiesto." }, { status: 401 });
  if (!hasPermission(session, "settings.manage")) {
    return NextResponse.json({ ok: false, error: "Non autorizzato." }, { status: 403 });
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "Richiesta non valida." }, { status: 400 });
  }
  const confirm = String(form.get("confirm") || "").trim();
  if (confirm !== "RIPRISTINA") {
    return NextResponse.json({ ok: false, error: "Scrivi RIPRISTINA per confermare." }, { status: 400 });
  }
  const restoreData = String(form.get("restore_data") || "").trim() !== "";
  const restoreFiles = String(form.get("restore_files") || "").trim() !== "";
  if (!restoreData && !restoreFiles) {
    return NextResponse.json({ ok: false, error: "Scegli almeno cosa ripristinare: dati o file." }, { status: 400 });
  }
  const uploaded = form.get("file");
  if (!uploaded || typeof uploaded === "string") {
    return NextResponse.json({ ok: false, error: "Scegli il file ZIP del backup." }, { status: 400 });
  }
  const file = uploaded as File;
  if (!file.size) {
    return NextResponse.json({ ok: false, error: "Il file ZIP scelto è vuoto." }, { status: 400 });
  }
  if (file.size > BACKUP_MAX_RESTORE_BYTES) {
    return NextResponse.json({ ok: false, error: "Backup troppo grande (massimo 120 MB)." }, { status: 400 });
  }
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await restoreBackupZip(
      bytes,
      { restoreData, restoreFiles },
      { userId: session.uid, name: session.displayName || session.email || "" },
    );
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch (error) {
    return NextResponse.json({ ok: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

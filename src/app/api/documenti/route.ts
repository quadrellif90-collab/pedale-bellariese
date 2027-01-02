import { NextRequest, NextResponse } from "next/server";
import { getDoc, listDocs, where, COLLECTIONS } from "@/lib/data/db";
import { downloadPrivateFile } from "@/lib/storage";
import { getSessionUser, hasPermission } from "@/lib/auth";
import { logSensitiveAccess } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Download privato di certificati, documenti del socio e ricevute di spesa.
 *  Proprietario (scheda socio collegata all'account) oppure operatore con permesso:
 *  certificato → `certificates.verify`, altro documento → `members.write`/`myacsi.manage`,
 *  ricevuta di spesa → `finance.manage`.
 *  Ogni accesso è registrato nel registro attività. */
export async function GET(req: NextRequest) {
  const session = await getSessionUser();
  if (!session) return new NextResponse("Accesso richiesto", { status: 401 });
  const kind = req.nextUrl.searchParams.get("tipo") || "";
  const id = req.nextUrl.searchParams.get("id") || "";
  if (!id || !["certificato", "documento", "spesa"].includes(kind)) {
    return new NextResponse("Richiesta non valida", { status: 400 });
  }

  try {
    if (kind === "spesa") {
      if (!hasPermission(session, "finance.manage")) return new NextResponse("Non autorizzato", { status: 403 });
      const expense = await getDoc(COLLECTIONS.expenses, id);
      if (!expense || !expense.receiptFileId) return new NextResponse("File non trovato", { status: 404 });
      const name = String(expense.receiptName || `ricevuta-${id}.pdf`).replace(/["\r\n]/g, "_");
      await logSensitiveAccess({
        actorUserId: session.uid,
        actorName: session.displayName || session.email,
        action: "spesa.ricevuta-download",
        entityType: "expense",
        entityId: id,
        summary: "Accesso alla ricevuta di spesa",
      });
      const buffer = await downloadPrivateFile(expense.receiptFileId);
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          "Content-Type": expense.receiptMime || "application/pdf",
          "Content-Disposition": `inline; filename="${name}"`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const collection = kind === "certificato" ? COLLECTIONS.medicalCertificates : COLLECTIONS.memberDocuments;
    const row = await getDoc(collection, id);
    if (!row || !row.fileId) return new NextResponse("File non trovato", { status: 404 });

    let isOwner = false;
    if (row.memberId) {
      const linked = await listDocs(COLLECTIONS.members, [where("userId", "==", session.uid)], null, 1).catch(() => []);
      isOwner = Boolean(linked[0] && linked[0].id === row.memberId);
    }
    const canRead =
      isOwner ||
      (kind === "certificato" ? hasPermission(session, "certificates.verify") : hasPermission(session, "members.write") || hasPermission(session, "myacsi.manage"));
    if (!canRead) return new NextResponse("File non trovato", { status: 404 });

    const name = String(row.fileName || (kind === "certificato" ? "certificato.pdf" : "documento.pdf")).replace(/["\r\n]/g, "_");
    await logSensitiveAccess({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: kind === "certificato" ? "certificato.download" : "documento.download",
      entityType: kind,
      entityId: id,
      summary: kind === "certificato" ? "Accesso a certificato medico" : "Accesso a documento socio",
    });
    const buffer = await downloadPrivateFile(row.fileId);
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": row.mimeType || "application/octet-stream",
        "Content-Disposition": `inline; filename="${name}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("[documenti] errore recupero file");
    return new NextResponse("Errore nel recupero del file", { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { getDoc, COLLECTIONS } from "@/lib/firebase/firestore";
import { downloadPrivateFile } from "@/lib/firebase/storage";
import { getSessionUser, hasPermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const session = await getSessionUser();
  if (!session) return new NextResponse("Accesso richiesto", { status: 401 });
  const kind = req.nextUrl.searchParams.get("tipo") || "";
  const id = req.nextUrl.searchParams.get("id") || "";
  if (!id || !["certificato", "documento"].includes(kind)) return new NextResponse("Richiesta non valida", { status: 400 });

  try {
    const collection = kind === "certificato" ? COLLECTIONS.medicalCertificates : COLLECTIONS.memberDocuments;
    const row = await getDoc(collection, id);
    if (!row || !row.file_id) return new NextResponse("File non trovato", { status: 404 });

    const isOwner = Boolean(session.member && session.member.id === row.member_id);
    const canRead =
      isOwner ||
      (kind === "certificato" ? hasPermission(session, "certificates.verify") : hasPermission(session, "members.read"));
    if (!canRead) return new NextResponse("Non autorizzato", { status: 403 });

    const buffer = await downloadPrivateFile(row.file_id);
    const name = String(row.file_name || (kind === "certificato" ? "certificato.pdf" : "documento.pdf")).replace(/["\r\n]/g, "_");
    await logAudit({
      actorUserId: session.user.id,
      actorName: session.user.name || session.user.email,
      action: kind === "certificato" ? "certificato.download" : "documento.download",
      entityType: kind,
      entityId: id,
      summary: `Accesso al file ${name}`,
    });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": row.mime_type || "application/octet-stream",
        "Content-Disposition": `inline; filename="${name}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("[documents]", error);
    return new NextResponse("Errore nel recupero del file", { status: 500 });
  }
}
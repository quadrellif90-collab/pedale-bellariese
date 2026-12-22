import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, hasPermission } from "@/lib/auth";
import { listDocs, where, COLLECTIONS } from "@/lib/firebase/firestore";
import { buildMemberExport } from "@/lib/gdpr";
import { logAudit } from "@/lib/audit";
import { getErrorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Scheda socio collegata all'account: `getSessionUser` non la include. */
async function linkedMemberId(userId: string): Promise<string> {
  const rows = await listDocs(COLLECTIONS.members, [where("userId", "==", userId)], null, 1).catch(() => []);
  return rows[0]?.id || "";
}

export async function GET(req: NextRequest) {
  const session = await getSessionUser();
  if (!session) return new NextResponse("Accesso richiesto", { status: 401 });
  const requestedId = req.nextUrl.searchParams.get("id") || "";
  let memberId = "";
  if (requestedId) {
    if (!hasPermission(session, "members.read")) return new NextResponse("Non autorizzato", { status: 403 });
    memberId = requestedId;
  } else {
    memberId = await linkedMemberId(session.uid);
    if (!memberId) return new NextResponse("Nessuna scheda socio collegata", { status: 404 });
  }
  try {
    const data = await buildMemberExport(memberId);
    const suffix = memberId.replace(/[^a-zA-Z0-9]/g, "").slice(-8) || "socio";
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "socio.export",
      entityType: "member",
      entityId: memberId,
      summary: requestedId ? "Export dati socio da gestione" : "Export dei propri dati (area soci)",
    });
    return new NextResponse(JSON.stringify(data, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="dati-socio-${suffix}.json"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("[export socio]", error);
    return new NextResponse(getErrorMessage(error), { status: 500 });
  }
}


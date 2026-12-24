import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, hasPermission } from "@/lib/auth";
import { listDocs, where, COLLECTIONS } from "@/lib/firebase/firestore";
import { buildMemberExport } from "@/lib/gdpr";
import { logAudit } from "@/lib/audit";
import { getErrorMessage } from "@/lib/utils";
import { buildMemberCardExport, exportFilename, toSectionedCsv } from "@/lib/exports";
import { buildXlsxWorkbook } from "@/lib/xlsx-export";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Scheda socio collegata all'account: `getSessionUser` non la include. */
async function linkedMemberId(userId: string): Promise<string> {
  const rows = await listDocs(COLLECTIONS.members, [where("userId", "==", userId)], null, 1).catch(() => []);
  return rows[0]?.id || "";
}

/**
 * Esporta i dati di un socio: JSON completo per il diritto di accesso GDPR
 * (senza `formato`) oppure scheda del socio in CSV/XLSX (`formato=csv|xlsx`)
 * con anagrafica, certificati, tesseramenti, quote e ordini.
 */
export async function GET(req: NextRequest) {
  const session = await getSessionUser();
  if (!session) return new NextResponse("Accesso richiesto", { status: 401 });
  const requestedId = req.nextUrl.searchParams.get("id") || "";
  const format = (req.nextUrl.searchParams.get("formato") || "").toLowerCase();
  if (format && format !== "csv" && format !== "xlsx") return new NextResponse("Formato non supportato", { status: 400 });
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
    if (format === "csv" || format === "xlsx") {
      const sections = buildMemberCardExport({
        member: data.member,
        certificates: data.medical_certificates,
        memberships: data.memberships,
        payments: data.payments,
        orders: data.clothing_orders,
        orderItems: data.order_items,
      });
      const slug =
        [data.member.lastName, data.member.firstName]
          .map((value) => String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-"))
          .filter(Boolean)
          .join("-")
          .slice(0, 40) || suffix;
      const filename = exportFilename("socio", format, slug);
      const headers = {
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      };
      if (format === "xlsx") {
        const buffer = await buildXlsxWorkbook(
          sections.map((section) => ({ name: section.title, columns: section.columns, rows: section.rows })),
        );
        return new NextResponse(buffer as any, {
          status: 200,
          headers: { ...headers, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
        });
      }
      return new NextResponse(`\uFEFF${toSectionedCsv(sections)}`, {
        status: 200,
        headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" },
      });
    }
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


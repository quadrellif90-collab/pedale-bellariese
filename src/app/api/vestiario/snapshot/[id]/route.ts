import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, hasPermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { COLLECTIONS, getDoc } from "@/lib/data";
import { buildOrderDocumentSections, buildOrderPdf, type OrderDocumentKind } from "@/lib/order-flow";
import { loadCampaignOrderData } from "@/lib/order-flow-server";
import { toSectionedCsv } from "@/lib/exports";
import { downloadPrivateFile } from "@/lib/storage";
import { getErrorMessage } from "@/lib/utils";
import { buildXlsxWorkbook } from "@/lib/xlsx-export";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function sectionsContainGenericCapo(sections: any[]): boolean {
  return JSON.stringify(sections || []).includes('"Capo"') || JSON.stringify(sections || []).includes(" Capo");
}

/**
 * Download snapshot: solo clothing.manage, audit.
 * Nuovi snapshot: Excel+PDF completi; CSV generato al download dalle sezioni.
 * Snapshot storici con fallback "Capo": sezioni rigenerate/mappate dal
 * catalogo corrente per mostrare articolo/tipo/taglia reali.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) return new NextResponse("Accesso richiesto", { status: 401 });
  if (!hasPermission(session, "clothing.manage")) return new NextResponse("Non autorizzato", { status: 403 });
  const { id } = await params;
  const snapshot = await getDoc(COLLECTIONS.orderSnapshots, id).catch(() => null);
  if (!snapshot) return new NextResponse("Snapshot non trovato", { status: 404 });
  const requestedKind = (req.nextUrl.searchParams.get("tipo") || "completo") as OrderDocumentKind;
  const format = req.nextUrl.searchParams.get("formato") || "xlsx";
  if (!["completo", "riepilogo", "distributore", "soci"].includes(requestedKind) || !["xlsx", "csv", "pdf"].includes(format)) {
    return new NextResponse("Documento non supportato", { status: 400 });
  }
  const kind: OrderDocumentKind = requestedKind === "riepilogo" ? "completo" : requestedKind;
  const storedSections = snapshot.sectionsByKind?.[kind] || snapshot.sectionsByKind?.completo || snapshot.sectionsByKind?.riepilogo || [];
  const file = (snapshot.files || []).find((f: any) => (f.kind === kind || (kind === "completo" && f.kind === "riepilogo")) && f.format === format);
  try {
    let buffer: Buffer;
    let filename = file?.name || `ordini-vestiario-completi.${format}`;
    let contentType = file?.contentType || (format === "pdf" ? "application/pdf" : format === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    const needsRegeneration = !file?.fileId || format === "csv" || sectionsContainGenericCapo(storedSections) || kind === "completo" && !(snapshot.files || []).some((f: any) => f.kind === "completo");
    if (file?.fileId && !needsRegeneration) {
      buffer = Buffer.from(await downloadPrivateFile(file.fileId));
    } else {
      let sections = storedSections;
      if (sectionsContainGenericCapo(sections) || !sections.length) {
        const data = await loadCampaignOrderData(snapshot.campaignId);
        sections = buildOrderDocumentSections({ ...data, generatedAt: snapshot.generatedAt })[kind];
        filename = `ordini-vestiario-completi-rigenerato.${format}`;
      }
      if (!sections.length) return new NextResponse("File snapshot non trovato", { status: 404 });
      if (format === "xlsx") {
        buffer = await buildXlsxWorkbook(sections.map((section: any) => ({
          name: String(section.title || "Foglio").slice(0, 31),
          columns: section.columns,
          rows: section.rows,
        })));
      } else if (format === "csv") {
        buffer = Buffer.from(`\uFEFF${toSectionedCsv(sections)}`, "utf8");
      } else {
        buffer = buildOrderPdf(`Ordini vestiario completi · ${snapshot.campaignName || "Vestiario"}`, sections);
      }
    }
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "vestiario.snapshot-download",
      entityType: "order_snapshot",
      entityId: id,
      summary: `Scaricato snapshot ${filename}`,
      metadata: { campaignId: snapshot.campaignId, kind, format, regenerated: needsRegeneration },
    });
    return new NextResponse(buffer as any, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${String(filename).replace(/["\r\n]/g, "_")}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return new NextResponse(getErrorMessage(error), { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, hasPermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { COLLECTIONS, getDoc } from "@/lib/data";
import { buildOrderPdf, type OrderDocumentKind } from "@/lib/order-flow";
import { toSectionedCsv } from "@/lib/exports";
import { downloadPrivateFile } from "@/lib/storage";
import { getErrorMessage } from "@/lib/utils";
import { buildXlsxWorkbook } from "@/lib/xlsx-export";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Download snapshot documenti vestiario: solo clothing.manage, con audit. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) return new NextResponse("Accesso richiesto", { status: 401 });
  if (!hasPermission(session, "clothing.manage")) return new NextResponse("Non autorizzato", { status: 403 });
  const { id } = await params;
  const snapshot = await getDoc(COLLECTIONS.orderSnapshots, id).catch(() => null);
  if (!snapshot) return new NextResponse("Snapshot non trovato", { status: 404 });
  const kind = (req.nextUrl.searchParams.get("tipo") || "riepilogo") as OrderDocumentKind;
  const format = req.nextUrl.searchParams.get("formato") || "xlsx";
  if (!["riepilogo", "distributore", "soci"].includes(kind) || !["xlsx", "csv", "pdf"].includes(format)) {
    return new NextResponse("Documento non supportato", { status: 400 });
  }
  const file = (snapshot.files || []).find((f: any) => f.kind === kind && f.format === format);
  if (!file) return new NextResponse("File snapshot non trovato", { status: 404 });
  try {
    let buffer: Buffer;
    if (file.fileId) {
      buffer = Buffer.from(await downloadPrivateFile(file.fileId));
    } else {
      const sections = snapshot.sectionsByKind?.[kind] || [];
      if (format === "xlsx") {
        buffer = await buildXlsxWorkbook(sections.map((section: any) => ({
          name: String(section.title || "Foglio").slice(0, 31),
          columns: section.columns,
          rows: section.rows,
        })));
      } else if (format === "csv") {
        buffer = Buffer.from(`\uFEFF${toSectionedCsv(sections)}`, "utf8");
      } else {
        buffer = buildOrderPdf(`${kind} · ${snapshot.campaignName || "Vestiario"}`, sections);
      }
    }
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "vestiario.snapshot-download",
      entityType: "order_snapshot",
      entityId: id,
      summary: `Scaricato snapshot ${file.name}`,
      metadata: { campaignId: snapshot.campaignId, kind, format },
    });
    return new NextResponse(buffer as any, {
      status: 200,
      headers: {
        "Content-Type": file.contentType || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${String(file.name).replace(/["\r\n]/g, "_")}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return new NextResponse(getErrorMessage(error), { status: 500 });
  }
}

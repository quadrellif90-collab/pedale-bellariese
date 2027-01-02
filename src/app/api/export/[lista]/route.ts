import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, hasPermission } from "@/lib/auth";
import { COLLECTIONS, getDoc, listAllDocs, where } from "@/lib/data";
import { getErrorMessage } from "@/lib/utils";
import {
  ATTENDANCE_COLUMNS,
  EXPORT_LISTS,
  MEMBER_COLUMNS,
  MEMBERSHIP_COLUMNS,
  MIAASD_MEMBER_COLUMNS,
  ORDER_COLUMNS,
  PAYMENT_COLUMNS,
  buildAttendanceExport,
  buildMembersExport,
  buildMembershipsExport,
  buildMiaasdMembersExport,
  buildOrdersExport,
  buildDistributorExport,
  DISTRIBUTOR_COLUMNS,
  buildPaymentsExport,
  buildRegistrationsExport,
  exportFilename,
  isExportList,
  registrationExportColumns,
  toCsv,
  toSectionedCsv,
  type ExportColumn,
  type ExportList,
  type ExportRow,
  type ExportSection,
} from "@/lib/exports";
import { parseCustomFields } from "@/lib/event-custom-fields";
import { AUDIT_COLUMNS, buildAuditExportRows } from "@/lib/audit-export";
import {
  CERTIFICATE_730_COLUMNS,
  buildTaxCertificate,
  buildTaxCertificateExportRows,
} from "@/lib/tax-certificate";
import {
  PAYMENT_SUMMARY_COLUMNS,
  buildPaymentSummary,
  buildPaymentSummaryExportRows,
} from "@/lib/payment-summary";
import {
  PRIMA_NOTA_COLUMNS,
  buildPrimaNotaExportRows,
  buildPrimaNotaSections,
} from "@/lib/accounting-export";
import { loadPrimaNota } from "@/lib/prima-nota-server";
import { EXPENSE_COLUMNS, buildExpensesExport } from "@/lib/expenses-export";
import { SUPPLIER_COLUMNS, buildSuppliersExport } from "@/lib/suppliers-export";
import { REIMBURSEMENT_COLUMNS, buildReimbursementsExport } from "@/lib/reimbursements-export";
import { CAMPAIGN_COLUMNS, buildCampaignsExport } from "@/lib/campaigns-export";
import { CONTACT_MESSAGE_COLUMNS, buildContactMessagesExport } from "@/lib/contact-messages-export";
import { buildAnnualBalance } from "@/lib/annual-balance";
import { buildAnnualBalanceComparison } from "@/lib/annual-balance-compare";
import { normalizeBalancePeriod } from "@/lib/annual-balance-period";
import { buildAnnualBalanceCompareSections, buildAnnualBalanceSections } from "@/lib/annual-balance-export";
import { buildXlsxBuffer, buildXlsxWorkbook } from "@/lib/xlsx-export";
import { buildOrderDocumentSections, buildOrderPdf } from "@/lib/order-flow";
import { MEMBERS_BOOK_COLUMNS, buildMembersBook, buildMembersBookExportRows } from "@/lib/members-book";
import { FAMILY_COLUMNS, buildFamiliesExport } from "@/lib/families-export";
import { isValidSeasonYear } from "@/lib/seasons";
import { getActiveSeasonYear } from "@/lib/seasons-server";
import { logSensitiveAccess } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

type BuiltExport = { columns: ExportColumn[]; rows: ExportRow[]; suffix?: string; sections?: ExportSection[] };

/** Righe dell'elenco scelto, con gli stessi filtri e ordinamento della pagina del gestionale. */
async function buildExport(list: ExportList, query: URLSearchParams): Promise<BuiltExport | NextResponse> {
  if (list === "librosoci") {
    const [members, memberships] = await Promise.all([
      listAllDocs(COLLECTIONS.members, [], null, 5000),
      listAllDocs(COLLECTIONS.memberships, [], null, 5000),
    ]);
    const requestedSeason = Number(query.get("stagione"));
    const seasonYear =
      Number.isInteger(requestedSeason) && requestedSeason >= 2000 && requestedSeason <= 2100
        ? requestedSeason
        : await getActiveSeasonYear();
    const book = buildMembersBook({ members, memberships, seasonYear });
    return {
      columns: MEMBERS_BOOK_COLUMNS,
      rows: buildMembersBookExportRows(book.rows),
      suffix: String(book.seasonYear),
    };
  }
  if (list === "famiglie") {
    const [members, memberships, payments] = await Promise.all([
      listAllDocs(COLLECTIONS.members, [], null, 5000),
      listAllDocs(COLLECTIONS.memberships, [], null, 5000),
      listAllDocs(COLLECTIONS.payments, [], null, 5000),
    ]);
    const requestedSeason = Number(query.get("stagione"));
    const seasonYear = isValidSeasonYear(requestedSeason)
      ? Math.trunc(requestedSeason)
      : await getActiveSeasonYear();
    return {
      columns: FAMILY_COLUMNS,
      rows: buildFamiliesExport({ members, memberships, payments, seasonYear }),
      suffix: String(seasonYear),
    };
  }
  if (list === "riepilogo") {
    const payments = await listAllDocs(COLLECTIONS.payments, [], null, 5000);
    const summary = buildPaymentSummary({ payments, year: query.get("anno") || "" });
    return {
      columns: PAYMENT_SUMMARY_COLUMNS,
      rows: buildPaymentSummaryExportRows(summary),
      suffix: summary.year,
    };
  }
  if (list === "bilancio") {
    const [primaNotaResult, expenses] = await Promise.all([
      loadPrimaNota({}),
      listAllDocs(COLLECTIONS.expenses, [], null, 5000),
    ]);
    const primaNotaRows = primaNotaResult?.primaNota?.rows || [];
    const period = normalizeBalancePeriod(query.get("dal"), query.get("al"));
    const compareYear = (query.get("confronta") || "").trim();
    if (compareYear) {
      const comparison = buildAnnualBalanceComparison({
        year: query.get("anno") || "",
        compareYear,
        primaNotaRows,
        expenses,
        fromMonth: period.fromMonth,
        toMonth: period.toMonth,
      });
      const sections = buildAnnualBalanceCompareSections(comparison);
      return {
        columns: sections[0].columns,
        rows: sections[0].rows,
        sections,
        suffix: `${comparison.year}-confronto-${comparison.compareYear}`,
      };
    }
    const balance = buildAnnualBalance({
      year: query.get("anno") || "",
      primaNotaRows,
      expenses,
      fromMonth: period.fromMonth,
      toMonth: period.toMonth,
    });
    const sections = buildAnnualBalanceSections(balance);
    return {
      columns: sections[0].columns,
      rows: sections[0].rows,
      sections,
      suffix: balance.year,
    };
  }
  if (list === "audit") {
    const entries = await listAllDocs(COLLECTIONS.auditLog, [], null, 1000);
    return { columns: AUDIT_COLUMNS, rows: buildAuditExportRows(entries) };
  }
  if (list === "pagamenti") {
    const [payments, members] = await Promise.all([
      listAllDocs(COLLECTIONS.payments, [], null, 5000),
      listAllDocs(COLLECTIONS.members, [], null, 5000),
    ]);
    return {
      columns: PAYMENT_COLUMNS,
      rows: buildPaymentsExport(payments, members, {
        q: query.get("q") || "",
        anno: query.get("anno") || "",
        tipo: query.get("tipo") || "",
        metodo: query.get("metodo") || "",
      }),
    };
  }
  if (list === "spese") {
    const expenses = await listAllDocs(COLLECTIONS.expenses, [], null, 5000);
    return {
      columns: EXPENSE_COLUMNS,
      rows: buildExpensesExport(expenses, {
        anno: query.get("anno") || "",
        categoria: query.get("categoria") || "",
        fornitore: query.get("fornitore") || "",
        q: query.get("q") || "",
        metodo: query.get("metodo") || "",
        dal: query.get("dal") || "",
        al: query.get("al") || "",
      }),
    };
  }
  if (list === "fornitori") {
    const [suppliers, expenses] = await Promise.all([
      listAllDocs(COLLECTIONS.suppliers, [], null, 500),
      listAllDocs(COLLECTIONS.expenses, [], null, 5000),
    ]);
    return {
      columns: SUPPLIER_COLUMNS,
      rows: buildSuppliersExport(suppliers, expenses, {
        q: query.get("q") || "",
        stato: query.get("stato") || "",
      }),
    };
  }
  if (list === "rimborsi") {
    const reimbursements = await listAllDocs(COLLECTIONS.reimbursements, [], null, 5000);
    return {
      columns: REIMBURSEMENT_COLUMNS,
      rows: buildReimbursementsExport(reimbursements, {
        anno: query.get("anno") || "",
        stato: query.get("stato") || "",
      }),
    };
  }
  if (list === "comunicazioni") {
    const messages = await listAllDocs(COLLECTIONS.messages, [], null, 1000);
    return {
      columns: CAMPAIGN_COLUMNS,
      rows: buildCampaignsExport(messages, {
        stato: query.get("stato") || "",
        testo: query.get("testo") || "",
        dal: query.get("dal") || "",
        al: query.get("al") || "",
      }),
    };
  }
  if (list === "messaggi") {
    const messages = await listAllDocs(COLLECTIONS.contactMessages, [], null, 2000);
    return {
      columns: CONTACT_MESSAGE_COLUMNS,
      rows: buildContactMessagesExport(messages, {
        stato: query.get("stato") || "",
        testo: query.get("testo") || "",
      }),
    };
  }
  if (list === "primanota") {
    const { primaNota } = await loadPrimaNota({
      stagione: query.get("stagione") || "",
      dal: query.get("dal") || "",
      al: query.get("al") || "",
    });
    return {
      columns: PRIMA_NOTA_COLUMNS,
      rows: buildPrimaNotaExportRows(primaNota),
      sections: buildPrimaNotaSections(primaNota),
      suffix: primaNota.filters.season,
    };
  }
  if (list === "certificazione730") {
    const [payments, members] = await Promise.all([
      listAllDocs(COLLECTIONS.payments, [], null, 5000),
      listAllDocs(COLLECTIONS.members, [], null, 5000),
    ]);
    const certificate = buildTaxCertificate({ payments, members, year: query.get("anno") || "" });
    return {
      columns: CERTIFICATE_730_COLUMNS,
      rows: buildTaxCertificateExportRows(certificate),
      suffix: certificate.year,
    };
  }
  if (list === "soci") {
    const [members, certs, memberships] = await Promise.all([
      listAllDocs(COLLECTIONS.members, [], null, 5000),
      listAllDocs(COLLECTIONS.medicalCertificates, [], null, 5000),
      listAllDocs(COLLECTIONS.memberships, [], null, 5000),
    ]);
    return {
      columns: MEMBER_COLUMNS,
      rows: buildMembersExport(members, certs, memberships, {
        q: query.get("q") || "",
        stato: query.get("stato") || "",
      }),
    };
  }
  if (list === "miaasd") {
    const [members, certs, memberships] = await Promise.all([
      listAllDocs(COLLECTIONS.members, [], null, 5000),
      listAllDocs(COLLECTIONS.medicalCertificates, [], null, 5000),
      listAllDocs(COLLECTIONS.memberships, [], null, 5000),
    ]);
    return {
      columns: MIAASD_MEMBER_COLUMNS,
      rows: buildMiaasdMembersExport(members, certs, memberships, {
        q: query.get("q") || "",
        stato: query.get("stato") || "",
      }),
    };
  }
  if (list === "tesseramenti") {
    const [memberships, members] = await Promise.all([
      listAllDocs(COLLECTIONS.memberships, [], null, 5000),
      listAllDocs(COLLECTIONS.members, [], null, 5000),
    ]);
    return {
      columns: MEMBERSHIP_COLUMNS,
      rows: buildMembershipsExport(memberships, members, {
        stagione: query.get("stagione") || "",
        tipo: query.get("tipo") || "",
        pagamento: query.get("pagamento") || "",
      }),
    };
  }
  if (list === "ordini" || list === "distributore" || list === "campagna-vestiario") {
    const [orders, orderItems, members, campaigns, garments, variants, campaignItems] = await Promise.all([
      listAllDocs(COLLECTIONS.clothingOrders, [], null, 3000),
      listAllDocs(COLLECTIONS.orderItems, [], null, 10000),
      listAllDocs(COLLECTIONS.members, [], null, 5000),
      listAllDocs(COLLECTIONS.orderCampaigns, [], null, 500),
      listAllDocs(COLLECTIONS.garments, [], null, 1000),
      listAllDocs(COLLECTIONS.garmentVariants, [], null, 3000),
      listAllDocs(COLLECTIONS.campaignItems, [], null, 1000),
    ]);
    const garmentsById = new Map(garments.map((garment) => [garment.id, garment]));
    const catalogFor = (campaignId: string) => campaignItems
      .filter((item) => item.campaignId === campaignId)
      .map((campaignItem) => ({
        campaignItem,
        garment: garmentsById.get(campaignItem.garmentId),
        variants: variants.filter((variant) => variant.garmentId === campaignItem.garmentId),
      }))
      .filter((entry) => entry.garment);
    const filters = { campagna: query.get("campagna") || "", stato: query.get("stato") || "" };
    if (list === "campagna-vestiario") {
      const campaign = campaigns.find((c) => c.id === filters.campagna) || campaigns[0];
      if (!campaign) return new NextResponse("Campagna non trovata", { status: 404 });
      const campaignOrders = orders.filter((o) => o.campaignId === campaign.id);
      const orderIds = new Set(campaignOrders.map((o) => o.id));
      const sections = buildOrderDocumentSections({
        campaign,
        orders: campaignOrders,
        items: orderItems.filter((item) => orderIds.has(item.orderId)),
        members,
        catalog: catalogFor(campaign.id),
      }).completo;
      return { columns: sections[0].columns, rows: sections[0].rows, sections, suffix: String(campaign.season || campaign.id).slice(0, 40) };
    }
    const catalog = filters.campagna
      ? catalogFor(filters.campagna)
      : campaigns.flatMap((campaign) => catalogFor(campaign.id));
    return {
      columns: list === "distributore" ? DISTRIBUTOR_COLUMNS : ORDER_COLUMNS,
      rows: list === "distributore"
        ? buildDistributorExport(orders, orderItems, filters, catalog)
        : buildOrdersExport(orders, orderItems, filters, members, campaigns, catalog),
    };
  }
  const eventId = (query.get("evento") || "").trim();
  if (!eventId) return new NextResponse("Evento mancante", { status: 400 });
  const event = await getDoc(COLLECTIONS.events, eventId).catch(() => null);
  if (!event) return new NextResponse("Evento non trovato", { status: 404 });
  const [registrations, members] = await Promise.all([
    listAllDocs(COLLECTIONS.eventRegistrations, [where("eventId", "==", eventId)], null, 5000),
    listAllDocs(COLLECTIONS.members, [], null, 5000),
  ]);
  const slug = String(event.slug || "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  if (list === "presenze") {
    return { columns: ATTENDANCE_COLUMNS, rows: buildAttendanceExport(registrations, members), suffix: slug };
  }
  const customFields = parseCustomFields(event.customFields);
  return {
    columns: registrationExportColumns(customFields),
    rows: buildRegistrationsExport(registrations, members, customFields),
    suffix: slug,
  };
}

/**
 * Download in CSV o XLSX delle liste del gestionale: soci, tesseramenti e quote,
 * ordini di vestiario, iscrizioni e presenze agli eventi, pagamenti, prima nota
 * contabile, riepilogo incassi, bilancio annuale e confronto tra due anni (anche filtrati per periodo con `dal`/`al`), registro spese (con filtri per anno, periodo, categoria, fornitore, testo e metodo), anagrafica fornitori (con ricerca e filtro per stato), registro rimborsi (con filtri per anno e stato), comunicazioni inviate (con filtri per stato, periodo e testo), messaggi dal sito (con filtri per stato e testo), nuclei familiari (per stagione), scheda del singolo socio e registro attività.
 * Il file arriva dallo stesso sito, con i filtri correnti della pagina e lo
 * stesso permesso che apre la pagina. Per la prima nota il CSV contiene due
 * sezioni e l'XLSX due fogli: movimenti e riepilogo per conto.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ lista: string }> }) {
  const { lista } = await params;
  if (!isExportList(lista)) return new NextResponse("Elenco non trovato", { status: 404 });
  const session = await getSessionUser();
  if (!session) return new NextResponse("Accesso richiesto", { status: 401 });
  const config = EXPORT_LISTS[lista];
  if (!hasPermission(session, config.permission)) return new NextResponse("Non autorizzato", { status: 403 });
  const format = (req.nextUrl.searchParams.get("formato") || "csv").toLowerCase();
  if (!["csv", "xlsx", "pdf"].includes(format)) return new NextResponse("Formato non supportato", { status: 400 });
  if (format === "pdf" && !["ordini", "distributore", "campagna-vestiario"].includes(lista)) {
    return new NextResponse("PDF disponibile per i documenti vestiario", { status: 400 });
  }

  try {
    const built = await buildExport(lista, req.nextUrl.searchParams);
    if (built instanceof NextResponse) return built;
    await logSensitiveAccess({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "export.download",
      entityType: "export",
      entityId: lista,
      summary: `Download export ${lista} (${format}, ${built.rows.length} righe)`,
      metadata: { list: lista, format, rows: built.rows.length, permission: config.permission },
    });
    const filename = exportFilename(lista, format as "csv" | "xlsx" | "pdf", built.suffix || "");
    const headers = {
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    };
    if (format === "pdf") {
      const sections = built.sections?.length ? built.sections : [{ title: config.sheet, columns: built.columns, rows: built.rows }];
      const buffer = buildOrderPdf(config.sheet, sections);
      return new NextResponse(buffer as any, {
        status: 200,
        headers: { ...headers, "Content-Type": "application/pdf" },
      });
    }
    if (built.sections && built.sections.length) {
      if (format === "xlsx") {
        const buffer = await buildXlsxWorkbook(
          built.sections.map((section) => ({
            name: section.title.slice(0, 31),
            columns: section.columns,
            rows: section.rows,
          })),
        );
        return new NextResponse(buffer as any, {
          status: 200,
          headers: { ...headers, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
        });
      }
      return new NextResponse(`\uFEFF${toSectionedCsv(built.sections)}`, {
        status: 200,
        headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" },
      });
    }
    if (format === "xlsx") {
      const buffer = await buildXlsxBuffer(config.sheet, built.columns, built.rows);
      return new NextResponse(buffer as any, {
        status: 200,
        headers: { ...headers, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
      });
    }
    // BOM UTF-8: Excel legge accenti e lettere accentate senza garbugli.
    return new NextResponse(`\uFEFF${toCsv(built.columns, built.rows)}`, {
      status: 200,
      headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" },
    });
  } catch (error) {
    console.error("[export elenco]", error);
    return new NextResponse("Errore nella generazione dell'export", { status: 500 });
  }
}

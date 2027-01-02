import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  PRIMA_NOTA_COLUMNS,
  PRIMA_NOTA_INCOME_TYPE_LABELS,
  PRIMA_NOTA_SUMMARY_COLUMNS,
  buildPrimaNota,
  buildPrimaNotaExportRows,
  buildPrimaNotaSections,
  buildPrimaNotaSummaryExportRows,
  normalizePrimaNotaFilters,
  primaNotaAccountKey,
  primaNotaAmounts,
  primaNotaIncomeTypeLabel,
  primaNotaSeasonOptions,
} from "../src/lib/accounting-export";
import { EXPORT_LISTS, exportFilename, exportUrl, toSectionedCsv } from "../src/lib/exports";
import { buildXlsxWorkbook } from "../src/lib/xlsx-export";

const MEMBERS = [
  { id: "m1", firstName: "Mario", lastName: "Rossi" },
  { id: "m2", firstName: "Anna", lastName: "Bianchi" },
];

const MEMBERSHIPS = [
  { id: "ms1", memberId: "m1", seasonYear: 2026 },
  { id: "ms2", memberId: "m2", seasonYear: 2025 },
];

const CAMPAIGNS = [
  { id: "c1", season: "2026", opensAt: "2026-03-01T00:00:00Z" },
  { id: "c2", season: "2025", opensAt: "2025-03-01T00:00:00Z" },
];

const ORDERS = [
  { id: "o1", orderNumber: "PB-2026-1", memberId: "m1", campaignId: "c1", submittedAt: "2026-04-01T10:00:00Z" },
  { id: "o2", orderNumber: "PB-2025-2", memberId: "m2", campaignId: "c2", submittedAt: "2025-04-01T10:00:00Z" },
];

const EVENTS = [
  { id: "e1", title: "Giro Colline", startAt: "2026-06-15T08:00:00Z" },
  { id: "e2", title: "Festa 2025", startAt: "2025-06-15T08:00:00Z" },
];

const REGISTRATIONS = [
  { id: "r1", eventId: "e1", memberId: "m1" },
  { id: "r2", eventId: "e2", memberId: "m2" },
];

const PAYMENTS = [
  { id: "p1", memberId: "m1", targetType: "membership", targetId: "ms1", amountCents: 5000, method: "bonifico", paidOn: "2026-01-15", receiptNo: "R-001", reference: "CRO123", reason: "Quota 2026" },
  { id: "p2", memberId: "m2", targetType: "clothing_order", targetId: "o2", amountCents: 7000, method: "contanti", paidOn: "2025-04-02", receiptNo: "R-002" },
  { id: "p3", memberId: "m1", targetType: "clothing_order", targetId: "o1", amountCents: 4500, method: "pos", paidOn: "2026-05-10", feeCents: 50, receiptNo: "R-003" },
  { id: "p4", memberId: "m2", targetType: "event_registration", targetId: "r1", amountCents: 1500, method: "stripe", paidOn: "2026-06-01", reference: "cs_test_123", stripeSessionId: "cs_test_123", receiptNo: "R-004" },
  { id: "p5", memberId: "m1", targetType: "event_registration", targetId: "r2", amountCents: 1200, method: "carta", paidOn: "2025-06-02", netCents: 1150, receiptNo: "R-005" },
  { id: "p6", memberId: "m1", targetType: "membership", targetId: "ms1", amountCents: 1000, method: "altro", paidOn: "2025-12-31", receiptNo: "R-006" },
  { id: "p7", memberId: "m2", targetType: "membership", targetId: "mancante", amountCents: 800, method: "", paidOn: "2026-02-01" },
  { id: "p8", memberId: "m1", targetType: "membership", targetId: "ms1", amountCents: 999, method: "contanti", paidOn: "data-non-valida" },
];

function baseInput(filters: Record<string, any> = {}) {
  return {
    payments: PAYMENTS,
    members: MEMBERS,
    memberships: MEMBERSHIPS,
    clothingOrders: ORDERS,
    orderCampaigns: CAMPAIGNS,
    eventRegistrations: REGISTRATIONS,
    events: EVENTS,
    filters,
    today: "2026-12-28",
  };
}

describe("filtri e classificazione della prima nota", () => {
  it("normalizza stagione e periodo con alias e valori validi", () => {
    expect(normalizePrimaNotaFilters({ stagione: " 2026 ", dal: "2026-01-01", al: "2026-03-31" })).toEqual({
      season: "2026",
      from: "2026-01-01",
      to: "2026-03-31",
    });
    expect(normalizePrimaNotaFilters({ season: "1999", from: "2026-02-30", to: "x" })).toEqual({
      season: "",
      from: "",
      to: "",
    });
    expect(normalizePrimaNotaFilters({})).toEqual({ season: "", from: "", to: "" });
  });

  it("mappa metodo e tipo incasso nelle etichette del commercialista", () => {
    expect(primaNotaAccountKey("contanti")).toBe("cassa");
    expect(primaNotaAccountKey("bonifico")).toBe("banca");
    expect(primaNotaAccountKey("assegno")).toBe("banca");
    expect(primaNotaAccountKey("POS")).toBe("pos");
    expect(primaNotaAccountKey("carta")).toBe("pos");
    expect(primaNotaAccountKey("stripe")).toBe("stripe");
    expect(primaNotaAccountKey("bancomat")).toBe("altro");
    expect(primaNotaAccountKey("")).toBe("altro");
    expect(primaNotaIncomeTypeLabel("membership")).toBe(PRIMA_NOTA_INCOME_TYPE_LABELS.membership);
    expect(primaNotaIncomeTypeLabel("clothing_order")).toBe("Ordine vestiario");
    expect(primaNotaIncomeTypeLabel("event_registration")).toBe("Iscrizione evento");
    expect(primaNotaIncomeTypeLabel("altro_tipo")).toBe("altro_tipo");
    expect(primaNotaIncomeTypeLabel("")).toBe("Altro");
  });

  it("calcola lordo e netto con commissioni o netto espliciti", () => {
    expect(primaNotaAmounts({ amountCents: 5000 })).toEqual({ grossCents: 5000, netCents: 5000 });
    expect(primaNotaAmounts({ amountCents: 5000, feeCents: 150 })).toEqual({ grossCents: 5000, netCents: 4850 });
    expect(primaNotaAmounts({ amountCents: 5000, feeCents: 150, netCents: 4900 })).toEqual({ grossCents: 5000, netCents: 4900 });
    expect(primaNotaAmounts({ amountCents: 100, feeCents: 250 })).toEqual({ grossCents: 100, netCents: 0 });
    expect(primaNotaAmounts({ amountCents: "non-valido" })).toEqual({ grossCents: 0, netCents: 0 });
  });
});

describe("costruzione righe e totali della prima nota", () => {
  it("costruisce una riga per incasso con stagione, soggetto, conto e riferimento Stripe", () => {
    const primaNota = buildPrimaNota(baseInput());
    expect(primaNota.rows.map((row) => row.paymentId)).toEqual(["p2", "p5", "p6", "p1", "p7", "p3", "p4"]);
    expect(primaNota.rows.map((row) => row.season)).toEqual(["2025", "2025", "2026", "2026", "2026", "2026", "2026"]);

    const membership = primaNota.rows.find((row) => row.paymentId === "p1");
    expect(membership).toMatchObject({
      date: "2026-01-15",
      dateLabel: "15/01/2026",
      season: "2026",
      incomeType: "membership",
      incomeTypeLabel: "Quota tesseramento",
      reason: "Quota 2026",
      subject: "Mario Rossi",
      account: "banca",
      accountLabel: "Banca (bonifico/assegno)",
      grossCents: 5000,
      netCents: 5000,
      method: "bonifico",
      receiptNo: "R-001",
      stripeReference: "",
    });

    const order = primaNota.rows.find((row) => row.paymentId === "p3");
    expect(order).toMatchObject({
      subject: "PB-2026-1 · Mario Rossi",
      account: "pos",
      grossCents: 4500,
      netCents: 4450,
    });

    const cashOrder = primaNota.rows.find((row) => row.paymentId === "p2");
    expect(cashOrder).toMatchObject({
      subject: "PB-2025-2 · Anna Bianchi",
      account: "cassa",
      season: "2025",
    });

    const stripe = primaNota.rows.find((row) => row.paymentId === "p4");
    expect(stripe).toMatchObject({
      subject: "Anna Bianchi · Giro Colline",
      account: "stripe",
      stripeReference: "cs_test_123",
      grossCents: 1500,
      netCents: 1500,
    });

    const event = primaNota.rows.find((row) => row.paymentId === "p5");
    expect(event).toMatchObject({
      subject: "Mario Rossi · Festa 2025",
      account: "pos",
      grossCents: 1200,
      netCents: 1150,
    });

    const fallback = primaNota.rows.find((row) => row.paymentId === "p7");
    expect(fallback).toMatchObject({
      subject: "Anna Bianchi",
      season: "2026",
      account: "altro",
      grossCents: 800,
      netCents: 800,
    });
  });

  it("filtra per stagione e per periodo inclusivo", () => {
    expect(buildPrimaNota(baseInput({ stagione: "2025" })).rows.map((row) => row.paymentId)).toEqual(["p2", "p5"]);
    expect(buildPrimaNota(baseInput({ stagione: "2026" })).rows.map((row) => row.paymentId)).toEqual([
      "p6",
      "p1",
      "p7",
      "p3",
      "p4",
    ]);
    expect(
      buildPrimaNota(baseInput({ dal: "2026-01-01", al: "2026-05-31" })).rows.map((row) => row.paymentId),
    ).toEqual(["p1", "p7", "p3"]);
    expect(
      buildPrimaNota(baseInput({ stagione: "2026", dal: "2026-01-01", al: "2026-03-31" })).rows.map(
        (row) => row.paymentId,
      ),
    ).toEqual(["p1", "p7"]);
    expect(buildPrimaNota(baseInput()).rows.map((row) => row.paymentId)).not.toContain("p8");
  });

  it("totali e riepilogo per conto sommano lordo, netto e movimenti", () => {
    const primaNota = buildPrimaNota(baseInput());
    expect(primaNota.summary).toEqual({
      count: 7,
      totalGrossCents: 21000,
      totalNetCents: 20900,
      accounts: [
        { account: "cassa", label: "Cassa (contanti)", count: 1, grossCents: 7000, netCents: 7000 },
        { account: "banca", label: "Banca (bonifico/assegno)", count: 1, grossCents: 5000, netCents: 5000 },
        { account: "pos", label: "POS / carta", count: 2, grossCents: 5700, netCents: 5600 },
        { account: "stripe", label: "Stripe", count: 1, grossCents: 1500, netCents: 1500 },
        { account: "altro", label: "Altro / non indicato", count: 2, grossCents: 1800, netCents: 1800 },
      ],
    });
  });

  it("propone gli anni di stagione disponibili in ordine decrescente", () => {
    expect(
      primaNotaSeasonOptions({
        activeYear: 2027,
        seasons: [{ year: 2026 }],
        memberships: MEMBERSHIPS,
        events: EVENTS,
        orders: ORDERS,
        campaigns: CAMPAIGNS,
        payments: PAYMENTS,
      }),
    ).toEqual(["2027", "2026", "2025"]);
  });
});

describe("export CSV/XLSX della prima nota", () => {
  it("espone le colonne richieste e due sezioni con il riepilogo per conto", () => {
    expect(PRIMA_NOTA_COLUMNS.map((column) => column.header)).toEqual([
      "Data",
      "Stagione",
      "Tipo incasso",
      "Causale",
      "Socio / ordine",
      "Conto",
      "Importo lordo",
      "Importo netto",
      "Metodo",
      "Numero ricevuta",
      "Riferimento Stripe",
    ]);
    expect(PRIMA_NOTA_SUMMARY_COLUMNS.map((column) => column.header)).toEqual([
      "Conto",
      "Movimenti",
      "Totale lordo",
      "Totale netto",
    ]);
    const primaNota = buildPrimaNota(baseInput());
    const rows = buildPrimaNotaExportRows(primaNota);
    expect(rows).toHaveLength(7);
    expect(rows[0]).toMatchObject({
      date: "02/04/2025",
      season: "2025",
      incomeType: "Ordine vestiario",
      subject: "PB-2025-2 · Anna Bianchi",
      account: "Cassa (contanti)",
      grossAmount: 70,
      netAmount: 70,
      method: "contanti",
      receiptNo: "R-002",
      stripeReference: "",
    });
    expect(rows.find((row) => row.receiptNo === "R-004")).toMatchObject({
      incomeType: "Iscrizione evento",
      account: "Stripe",
      grossAmount: 15,
      netAmount: 15,
      stripeReference: "cs_test_123",
    });
    const summaryRows = buildPrimaNotaSummaryExportRows(primaNota.summary);
    expect(summaryRows).toEqual([
      { account: "Cassa (contanti)", count: 1, grossAmount: 70, netAmount: 70 },
      { account: "Banca (bonifico/assegno)", count: 1, grossAmount: 50, netAmount: 50 },
      { account: "POS / carta", count: 2, grossAmount: 57, netAmount: 56 },
      { account: "Stripe", count: 1, grossAmount: 15, netAmount: 15 },
      { account: "Altro / non indicato", count: 2, grossAmount: 18, netAmount: 18 },
    ]);
    const sections = buildPrimaNotaSections(primaNota);
    expect(sections.map((section) => section.title)).toEqual(["Prima nota", "Riepilogo per conto"]);
    const csv = toSectionedCsv(sections);
    expect(csv).toContain("Prima nota\r\nData;Stagione;Tipo incasso");
    expect(csv).toContain("\r\n\r\nRiepilogo per conto\r\nConto;Movimenti;Totale lordo;Totale netto");
  });

  it("registra l'elenco prima nota con permesso pagamenti e link con i filtri", () => {
    expect(EXPORT_LISTS.primanota).toMatchObject({ permission: "payments.manage", filename: "prima-nota" });
    expect(exportUrl("primanota", "csv", { stagione: "2026", dal: "2026-01-01", al: "2026-03-31", vuoto: "" })).toBe(
      "/api/export/primanota?formato=csv&stagione=2026&dal=2026-01-01&al=2026-03-31",
    );
    expect(exportFilename("primanota", "xlsx", "2026", "2026-12-28")).toBe("prima-nota-2026-2026-12-28.xlsx");
  });

  it("genera un XLSX con i due fogli di movimenti e riepilogo", async () => {
    const sections = buildPrimaNotaSections(buildPrimaNota(baseInput()));
    const buffer = await buildXlsxWorkbook(
      sections.map((section) => ({ name: section.title, columns: section.columns, rows: section.rows })),
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    expect(wb.worksheets.map((ws) => ws.name)).toEqual(["Prima nota", "Riepilogo per conto"]);
    const movimenti = wb.getWorksheet("Prima nota")!;
    expect(movimenti.getRow(1).getCell(7).value).toBe("Importo lordo");
    expect(movimenti.getRow(1).getCell(8).value).toBe("Importo netto");
    expect(movimenti.getRow(2).getCell(7).value).toBe(70);
    expect(movimenti.getRow(2).getCell(7).numFmt).toBe("€ #,##0.00");
    const riepilogo = wb.getWorksheet("Riepilogo per conto")!;
    expect(riepilogo.getRow(1).getCell(1).value).toBe("Conto");
    expect(riepilogo.getRow(2).getCell(1).value).toBe("Cassa (contanti)");
    expect(riepilogo.getRow(2).getCell(3).value).toBe(70);
  });
});

import { describe, expect, it } from "vitest";
import { EXPORT_LISTS, exportFilename, exportUrl, toCsv } from "../src/lib/exports";
import {
  PAYMENT_SUMMARY_COLUMNS,
  availablePaymentYears,
  buildPaymentSummary,
  buildPaymentSummaryExportRows,
} from "../src/lib/payment-summary";

const PAYMENTS = [
  { id: "p1", targetType: "membership", amountCents: 5000, method: "bonifico", paidOn: "2026-01-15" },
  { id: "p2", targetType: "membership", amountCents: 5000, method: "bonifico", paidOn: "2026-01-20" },
  { id: "p3", targetType: "clothing_order", amountCents: 7000, method: "contanti", paidOn: "2026-03-02" },
  { id: "p4", targetType: "event_registration", amountCents: 1500, method: "pos", paidOn: "2026-03-10" },
  { id: "p5", targetType: "membership", amountCents: 2000, method: "", paidOn: "2026-06-01" },
  { id: "p6", targetType: "membership", amountCents: 3000, method: "assegno", paidOn: "2026-12-31" },
  { id: "p7", targetType: "membership", amountCents: 9000, method: "bonifico", paidOn: "2025-12-20" },
  { id: "p8", targetType: "membership", amountCents: 1000, method: "bonifico", paidOn: "" },
  { id: "p9", targetType: "clothing_order", amountCents: 1000, method: "bonifico", paidOn: "2026-13-01" },
];

describe("riepilogo incassi", () => {
  it("aggrega i dodici mesi dell'anno scelto per categoria e calcola totali e media", () => {
    const summary = buildPaymentSummary({ payments: PAYMENTS, year: "2026" });
    expect(summary.year).toBe("2026");
    expect(summary.months).toHaveLength(12);
    expect(summary.months.map((m) => m.monthLabel)).toEqual([
      "Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno",
      "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre",
    ]);
    expect(summary.totalCents).toBe(23500);
    expect(summary.paymentCount).toBe(6);
    expect(summary.averageCents).toBe(3917);

    const january = summary.months[0];
    expect(january).toMatchObject({ quotaCents: 10000, clothingCents: 0, eventCents: 0, totalCents: 10000, count: 2 });
    const march = summary.months[2];
    expect(march).toMatchObject({ quotaCents: 0, clothingCents: 7000, eventCents: 1500, totalCents: 8500, count: 2 });
    const june = summary.months[5];
    expect(june).toMatchObject({ quotaCents: 2000, totalCents: 2000, count: 1 });
    const december = summary.months[11];
    expect(december).toMatchObject({ quotaCents: 3000, totalCents: 3000, count: 1 });
  });

  it("calcola la barra proporzionale al mese con l'incasso più alto", () => {
    const summary = buildPaymentSummary({ payments: PAYMENTS, year: "2026" });
    expect(summary.months[0].barPercent).toBe(100);
    expect(summary.months[2].barPercent).toBe(85);
    expect(summary.months[5].barPercent).toBe(20);
    expect(summary.months[11].barPercent).toBe(30);
    expect(summary.months[1].barPercent).toBe(0);
  });

  it("filtra per anno: un altro anno riparte dai propri mesi", () => {
    const summary = buildPaymentSummary({ payments: PAYMENTS, year: "2025" });
    expect(summary.totalCents).toBe(9000);
    expect(summary.paymentCount).toBe(1);
    expect(summary.averageCents).toBe(9000);
    expect(summary.months[11]).toMatchObject({ quotaCents: 9000, totalCents: 9000, count: 1, barPercent: 100 });
    expect(summary.months[0].totalCents).toBe(0);
  });

  it("riassume per metodo di pagamento ordinando per importo", () => {
    const summary = buildPaymentSummary({ payments: PAYMENTS, year: "2026" });
    expect(summary.methods).toEqual([
      { method: "bonifico", label: "Bonifico", count: 2, totalCents: 10000 },
      { method: "contanti", label: "Contanti", count: 1, totalCents: 7000 },
      { method: "assegno", label: "assegno", count: 1, totalCents: 3000 },
      { method: "non_indicato", label: "Non indicato", count: 1, totalCents: 2000 },
      { method: "pos", label: "POS", count: 1, totalCents: 1500 },
    ]);
  });

  it("con nessun pagamento restituisce dodici mesi a zero e nessun metodo", () => {
    const summary = buildPaymentSummary({ payments: [], year: "2026", today: "2026-12-24" });
    expect(summary.totalCents).toBe(0);
    expect(summary.paymentCount).toBe(0);
    expect(summary.averageCents).toBe(0);
    expect(summary.months).toHaveLength(12);
    expect(summary.months.every((m) => m.totalCents === 0 && m.barPercent === 0)).toBe(true);
    expect(summary.methods).toEqual([]);
  });

  it("usa l'anno corrente quando manca o non è valido", () => {
    expect(buildPaymentSummary({ payments: PAYMENTS, today: "2026-12-24" }).year).toBe("2026");
    expect(buildPaymentSummary({ payments: PAYMENTS, year: "non valido", today: "2026-12-24" }).year).toBe("2026");
  });

  it("propone anno corrente, anno richiesto e anni con pagamenti", () => {
    expect(availablePaymentYears(PAYMENTS, "2026", "2024")).toEqual(["2026", "2025", "2024"]);
    expect(availablePaymentYears(PAYMENTS, "2026")).toEqual(["2026", "2025"]);
    expect(availablePaymentYears([], "2026", "2023")).toEqual(["2026", "2023"]);
  });
});

describe("export riepilogo incassi", () => {
  it("esporta gli stessi dodici mesi con importi numerici in euro", () => {
    const summary = buildPaymentSummary({ payments: PAYMENTS, year: "2026" });
    expect(PAYMENT_SUMMARY_COLUMNS.map((c) => c.header)).toEqual(["Mese", "Quota", "Vestiario", "Eventi", "Totale"]);
    const rows = buildPaymentSummaryExportRows(summary);
    expect(rows).toHaveLength(12);
    expect(rows[0]).toMatchObject({ month: "Gennaio", quota: 100, clothing: 0, events: 0, total: 100 });
    expect(rows[2]).toMatchObject({ month: "Marzo", quota: 0, clothing: 70, events: 15, total: 85 });
    const csv = toCsv(PAYMENT_SUMMARY_COLUMNS, rows).split("\r\n");
    expect(csv[0]).toBe("Mese;Quota;Vestiario;Eventi;Totale");
    expect(csv[3]).toBe("Marzo;0,00;70,00;15,00;85,00");
  });

  it("registra l'elenco riepilogo con permesso pagamenti e filtro anno", () => {
    expect(EXPORT_LISTS.riepilogo.permission).toBe("payments.manage");
    expect(exportUrl("riepilogo", "csv", { anno: "2026" })).toBe("/api/export/riepilogo?formato=csv&anno=2026");
    expect(exportFilename("riepilogo", "xlsx", "2026", "2026-12-24")).toBe("riepilogo-incassi-2026-2026-12-24.xlsx");
  });
});

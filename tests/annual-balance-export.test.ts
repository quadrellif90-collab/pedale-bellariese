import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildAnnualBalance } from "../src/lib/annual-balance";
import {
  ANNUAL_BALANCE_CATEGORY_COLUMNS,
  ANNUAL_BALANCE_MONTH_COLUMNS,
  annualBalanceComparisonColumns,
  buildAnnualBalanceCategoryRows,
  buildAnnualBalanceComparisonRows,
  buildAnnualBalanceMonthRows,
  buildAnnualBalanceSections,
} from "../src/lib/annual-balance-export";
import { EXPORT_LISTS, exportFilename, exportUrl, toSectionedCsv } from "../src/lib/exports";
import { buildXlsxWorkbook } from "../src/lib/xlsx-export";

const ROWS = [
  { date: "2026-01-15", grossCents: 10000 },
  { date: "2026-03-10", grossCents: 5000 },
  { date: "2025-12-20", grossCents: 8000 },
  { date: "non-valida", grossCents: 9999 },
];

const EXPENSES = [
  { id: "x1", date: "2026-01-20", category: "quota_federale", amountCents: 4000 },
  { id: "x2", date: "2026-02-05", category: "materiale", amountCents: 2000 },
  { id: "x3", date: "2025-11-01", category: "eventi", amountCents: 3000 },
];

describe("export bilancio annuale: colonne e righe", () => {
  it("definisce le colonne di mesi, categorie e confronto", () => {
    expect(ANNUAL_BALANCE_MONTH_COLUMNS.map((column) => column.header)).toEqual(["Mese", "Incassi", "Spese", "Saldo"]);
    expect(ANNUAL_BALANCE_MONTH_COLUMNS.filter((column) => column.money).map((column) => column.key)).toEqual([
      "income",
      "expense",
      "balance",
    ]);
    expect(ANNUAL_BALANCE_CATEGORY_COLUMNS.map((column) => column.header)).toEqual(["Categoria", "Movimenti", "Totale"]);
    expect(ANNUAL_BALANCE_CATEGORY_COLUMNS.find((column) => column.key === "total")?.money).toBe(true);

    const balance = buildAnnualBalance({ year: 2026, primaNotaRows: ROWS, expenses: EXPENSES });
    const columns = annualBalanceComparisonColumns(balance);
    expect(columns.map((column) => column.header)).toEqual([
      "Voce",
      "Anno 2025",
      "Anno 2026",
      "Variazione",
      "Variazione %",
    ]);
    expect(columns.filter((column) => column.money).map((column) => column.key)).toEqual(["previous", "current", "delta"]);
  });

  it("compone i dodici mesi con incassi, spese e saldo in euro", () => {
    const balance = buildAnnualBalance({ year: 2026, primaNotaRows: ROWS, expenses: EXPENSES });
    const rows = buildAnnualBalanceMonthRows(balance);
    expect(rows).toHaveLength(12);
    expect(rows[0]).toEqual({ month: "Gennaio", income: 100, expense: 40, balance: 60 });
    expect(rows[1]).toEqual({ month: "Febbraio", income: 0, expense: 20, balance: -20 });
    expect(rows[2]).toEqual({ month: "Marzo", income: 50, expense: 0, balance: 50 });
    expect(rows[11]).toEqual({ month: "Dicembre", income: 0, expense: 0, balance: 0 });
  });

  it("compone categorie e confronto con l'anno precedente", () => {
    const balance = buildAnnualBalance({ year: 2026, primaNotaRows: ROWS, expenses: EXPENSES });
    expect(buildAnnualBalanceCategoryRows(balance)).toEqual([
      { category: "Quota federale", count: 1, total: 40 },
      { category: "Materiale", count: 1, total: 20 },
    ]);
    expect(buildAnnualBalanceComparisonRows(balance)).toEqual([
      { item: "Incassato", previous: 80, current: 150, delta: 70, percent: "+88%" },
      { item: "Spese", previous: 30, current: 60, delta: 30, percent: "+100%" },
      { item: "Saldo", previous: 50, current: 90, delta: 40, percent: "+80%" },
    ]);
  });

  it("gestisce anno senza dati con percentuali vuote e nessuna categoria", () => {
    const balance = buildAnnualBalance({ year: "2024", primaNotaRows: ROWS, expenses: EXPENSES });
    expect(buildAnnualBalanceCategoryRows(balance)).toEqual([]);
    expect(buildAnnualBalanceComparisonRows(balance)).toEqual([
      { item: "Incassato", previous: 0, current: 0, delta: 0, percent: "" },
      { item: "Spese", previous: 0, current: 0, delta: 0, percent: "" },
      { item: "Saldo", previous: 0, current: 0, delta: 0, percent: "" },
    ]);
  });
});

describe("export bilancio annuale: sezioni, CSV e XLSX", () => {
  const balance = buildAnnualBalance({ year: 2026, primaNotaRows: ROWS, expenses: EXPENSES });

  it("crea le tre sezioni distinte", () => {
    const sections = buildAnnualBalanceSections(balance);
    expect(sections.map((section) => section.title)).toEqual([
      "Incassi e spese per mese",
      "Spese per categoria",
      "Confronto con l'anno precedente",
    ]);
    expect(sections.map((section) => section.rows.length)).toEqual([12, 2, 3]);
  });

  it("scrive il CSV a sezioni con le stesse righe", () => {
    const csv = toSectionedCsv(buildAnnualBalanceSections(balance)).split("\r\n");
    expect(csv[0]).toBe("Incassi e spese per mese");
    expect(csv[1]).toBe("Mese;Incassi;Spese;Saldo");
    expect(csv[2]).toBe("Gennaio;100,00;40,00;60,00");
    expect(csv).toContain("Spese per categoria");
    expect(csv).toContain("Categoria;Movimenti;Totale");
    expect(csv).toContain("Quota federale;1;40,00");
    expect(csv).toContain("Confronto con l'anno precedente");
    expect(csv).toContain("Voce;Anno 2025;Anno 2026;Variazione;Variazione %");
    expect(csv).toContain("Incassato;80,00;150,00;70,00;+88%");
  });

  it("scrive l'XLSX con un foglio per sezione", async () => {
    const sections = buildAnnualBalanceSections(balance);
    const buffer = await buildXlsxWorkbook(
      sections.map((section) => ({ name: section.title.slice(0, 31), columns: section.columns, rows: section.rows })),
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const months = wb.getWorksheet("Incassi e spese per mese");
    expect(months).toBeTruthy();
    expect(months!.getRow(1).getCell(1).value).toBe("Mese");
    expect(months!.getRow(2).getCell(1).value).toBe("Gennaio");
    expect(months!.getRow(2).getCell(2).value).toBe(100);
    expect(months!.getRow(2).getCell(4).value).toBe(60);
    const categories = wb.getWorksheet("Spese per categoria");
    expect(categories).toBeTruthy();
    expect(categories!.getRow(2).getCell(1).value).toBe("Quota federale");
    const comparison = wb.getWorksheet("Confronto con l'anno precedente");
    expect(comparison).toBeTruthy();
    expect(comparison!.getRow(1).getCell(2).value).toBe("Anno 2025");
    expect(comparison!.getRow(2).getCell(1).value).toBe("Incassato");
    expect(comparison!.getRow(2).getCell(5).value).toBe("+88%");
  });

  it("registra l'elenco bilancio con permesso pagamenti, nome file e link", () => {
    expect(EXPORT_LISTS.bilancio).toEqual({ permission: "payments.manage", filename: "bilancio", sheet: "Bilancio" });
    expect(exportUrl("bilancio", "csv", { anno: "2026" })).toBe("/api/export/bilancio?formato=csv&anno=2026");
    expect(exportUrl("bilancio", "xlsx", { anno: "" })).toBe("/api/export/bilancio?formato=xlsx");
    expect(exportFilename("bilancio", "csv", "2026", "2026-12-28")).toBe("bilancio-2026-2026-12-28.csv");
    expect(exportFilename("bilancio", "xlsx", "2026", "2026-12-28")).toBe("bilancio-2026-2026-12-28.xlsx");
  });
});


describe("export bilancio annuale: filtro per periodo", () => {
  const balance = buildAnnualBalance({
    year: 2026,
    primaNotaRows: ROWS,
    expenses: EXPENSES,
    fromMonth: 2,
    toMonth: 3,
  });

  it("limita mesi, categorie e confronto al periodo scelto", () => {
    expect(balance.period).toEqual({ fromMonth: 2, toMonth: 3 });
    expect(ANNUAL_BALANCE_MONTH_COLUMNS.map((column) => column.header)).toEqual(["Mese", "Incassi", "Spese", "Saldo"]);
    expect(buildAnnualBalanceMonthRows(balance)).toEqual([
      { month: "Febbraio", income: 0, expense: 20, balance: -20 },
      { month: "Marzo", income: 50, expense: 0, balance: 50 },
    ]);
    expect(buildAnnualBalanceCategoryRows(balance)).toEqual([{ category: "Materiale", count: 1, total: 20 }]);
    expect(buildAnnualBalanceComparisonRows(balance)).toEqual([
      { item: "Incassato", previous: 0, current: 50, delta: 50, percent: "" },
      { item: "Spese", previous: 0, current: 20, delta: 20, percent: "" },
      { item: "Saldo", previous: 0, current: 30, delta: 30, percent: "" },
    ]);
  });

  it("scrive sezioni, CSV e XLSX con le sole righe del periodo", async () => {
    const sections = buildAnnualBalanceSections(balance);
    expect(sections.map((section) => section.rows.length)).toEqual([2, 1, 3]);
    const csv = toSectionedCsv(sections).split("\r\n");
    expect(csv[1]).toBe("Mese;Incassi;Spese;Saldo");
    expect(csv[2]).toBe("Febbraio;0,00;20,00;-20,00");
    expect(csv[3]).toBe("Marzo;50,00;0,00;50,00");
    expect(csv.join("\r\n")).not.toContain("Gennaio");
    expect(csv.join("\r\n")).not.toContain("Quota federale");

    const buffer = await buildXlsxWorkbook(
      sections.map((section) => ({ name: section.title.slice(0, 31), columns: section.columns, rows: section.rows })),
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const months = wb.getWorksheet("Incassi e spese per mese");
    expect(months!.getRow(2).getCell(1).value).toBe("Febbraio");
    expect(months!.getRow(3).getCell(1).value).toBe("Marzo");
    expect(months!.actualRowCount).toBe(3);
    const categories = wb.getWorksheet("Spese per categoria");
    expect(categories!.getRow(2).getCell(1).value).toBe("Materiale");
    expect(categories!.actualRowCount).toBe(2);
  });

  it("riporta dal e al nei link di export", () => {
    expect(exportUrl("bilancio", "csv", { anno: "2026", dal: 2, al: 3 })).toBe(
      "/api/export/bilancio?formato=csv&anno=2026&dal=2&al=3",
    );
    expect(exportUrl("bilancio", "xlsx", { anno: "2026", confronta: "2024", dal: 2, al: 3 })).toBe(
      "/api/export/bilancio?formato=xlsx&anno=2026&confronta=2024&dal=2&al=3",
    );
  });
});

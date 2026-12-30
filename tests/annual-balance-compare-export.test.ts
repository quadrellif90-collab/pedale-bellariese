import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildAnnualBalanceComparison } from "../src/lib/annual-balance-compare";
import {
  annualBalanceCompareCategoryColumns,
  annualBalanceCompareMonthColumns,
  annualBalanceCompareSummaryColumns,
  buildAnnualBalanceCompareCategoryRows,
  buildAnnualBalanceCompareMonthRows,
  buildAnnualBalanceCompareSections,
  buildAnnualBalanceCompareSummaryRows,
} from "../src/lib/annual-balance-export";
import { exportFilename, exportUrl, toSectionedCsv } from "../src/lib/exports";
import { buildXlsxWorkbook } from "../src/lib/xlsx-export";

const ROWS = [
  { date: "2026-01-15", grossCents: 10000 },
  { date: "2026-03-10", grossCents: 5000 },
  { date: "2024-04-01", grossCents: 4000 },
];

const EXPENSES = [
  { id: "x1", date: "2026-01-20", category: "quota_federale", amountCents: 4000 },
  { id: "x2", date: "2026-02-05", category: "materiale", amountCents: 2000 },
  { id: "x4", date: "2024-04-15", category: "eventi", amountCents: 1000 },
];

const comparison = buildAnnualBalanceComparison({
  year: "2026",
  compareYear: "2024",
  primaNotaRows: ROWS,
  expenses: EXPENSES,
});

describe("export confronto bilancio: colonne e righe", () => {
  it("definisce colonne e righe del riepilogo affiancato", () => {
    const columns = annualBalanceCompareSummaryColumns(comparison);
    expect(columns.map((column) => column.header)).toEqual([
      "Voce",
      "Anno 2024",
      "Anno 2026",
      "Differenza",
      "Differenza %",
    ]);
    expect(columns.filter((column) => column.money).map((column) => column.key)).toEqual([
      "compare",
      "selected",
      "delta",
    ]);
    expect(buildAnnualBalanceCompareSummaryRows(comparison)).toEqual([
      { item: "Incassato", compare: 40, selected: 150, delta: 110, percent: "+275%" },
      { item: "Spese", compare: 10, selected: 60, delta: 50, percent: "+500%" },
      { item: "Saldo", compare: 30, selected: 90, delta: 60, percent: "+200%" },
    ]);
  });

  it("affianca le spese per categoria con differenze in euro e percentuale", () => {
    const columns = annualBalanceCompareCategoryColumns(comparison);
    expect(columns.map((column) => column.header)).toEqual([
      "Categoria",
      "Anno 2024",
      "Anno 2026",
      "Differenza",
      "Differenza %",
    ]);
    expect(columns.filter((column) => column.money).map((column) => column.key)).toEqual([
      "compare",
      "selected",
      "delta",
    ]);
    expect(buildAnnualBalanceCompareCategoryRows(comparison)).toEqual([
      { category: "Quota federale", compare: 0, selected: 40, delta: 40, percent: "" },
      { category: "Materiale", compare: 0, selected: 20, delta: 20, percent: "" },
      { category: "Eventi", compare: 10, selected: 0, delta: -10, percent: "-100%" },
    ]);
  });

  it("compone le variazioni mese per mese di incassi, spese e saldo", () => {
    const columns = annualBalanceCompareMonthColumns(comparison);
    expect(columns.map((column) => column.header)).toEqual([
      "Mese",
      "Incassi 2024",
      "Incassi 2026",
      "Variazione incassi",
      "Spese 2024",
      "Spese 2026",
      "Variazione spese",
      "Saldo 2024",
      "Saldo 2026",
      "Variazione saldo",
    ]);
    expect(columns.filter((column) => column.money)).toHaveLength(9);
    const rows = buildAnnualBalanceCompareMonthRows(comparison);
    expect(rows).toHaveLength(12);
    expect(rows[0]).toEqual({
      month: "Gennaio",
      compareIncome: 0,
      selectedIncome: 100,
      incomeDelta: 100,
      compareExpense: 0,
      selectedExpense: 40,
      expenseDelta: 40,
      compareBalance: 0,
      selectedBalance: 60,
      balanceDelta: 60,
    });
    expect(rows[3]).toEqual({
      month: "Aprile",
      compareIncome: 40,
      selectedIncome: 0,
      incomeDelta: -40,
      compareExpense: 10,
      selectedExpense: 0,
      expenseDelta: -10,
      compareBalance: 30,
      selectedBalance: 0,
      balanceDelta: -30,
    });
  });

  it("gestisce il confronto senza categorie", () => {
    const empty = buildAnnualBalanceComparison({ year: "2023", compareYear: "2022", today: "2026-12-28" });
    expect(buildAnnualBalanceCompareCategoryRows(empty)).toEqual([]);
    expect(buildAnnualBalanceCompareSummaryRows(empty).map((row) => row.percent)).toEqual(["", "", ""]);
  });
});

describe("export confronto bilancio: sezioni, CSV, XLSX e link", () => {
  it("crea tre sezioni distinte", () => {
    const sections = buildAnnualBalanceCompareSections(comparison);
    expect(sections.map((section) => section.title)).toEqual([
      "Riepilogo confronto",
      "Spese per categoria",
      "Variazioni per mese",
    ]);
    expect(sections.map((section) => section.rows.length)).toEqual([3, 3, 12]);
  });

  it("scrive il CSV a sezioni con riepilogo, categorie e variazioni mensili", () => {
    const sections = buildAnnualBalanceCompareSections(comparison);
    const csv = toSectionedCsv(sections).split("\r\n");
    expect(csv[0]).toBe("Riepilogo confronto");
    expect(csv[1]).toBe("Voce;Anno 2024;Anno 2026;Differenza;Differenza %");
    expect(csv[2]).toBe("Incassato;40,00;150,00;110,00;+275%");
    expect(csv).toContain("Spese per categoria");
    expect(csv).toContain("Categoria;Anno 2024;Anno 2026;Differenza;Differenza %");
    expect(csv).toContain("Eventi;10,00;0,00;-10,00;-100%");
    expect(csv).toContain("Variazioni per mese");
    expect(csv).toContain(
      "Mese;Incassi 2024;Incassi 2026;Variazione incassi;Spese 2024;Spese 2026;Variazione spese;Saldo 2024;Saldo 2026;Variazione saldo",
    );
    expect(csv).toContain("Gennaio;0,00;100,00;100,00;0,00;40,00;40,00;0,00;60,00;60,00");
  });

  it("scrive l'XLSX con un foglio per sezione", async () => {
    const sections = buildAnnualBalanceCompareSections(comparison);
    const buffer = await buildXlsxWorkbook(
      sections.map((section) => ({ name: section.title.slice(0, 31), columns: section.columns, rows: section.rows })),
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const summary = wb.getWorksheet("Riepilogo confronto");
    expect(summary).toBeTruthy();
    expect(summary!.getRow(1).getCell(2).value).toBe("Anno 2024");
    expect(summary!.getRow(2).getCell(1).value).toBe("Incassato");
    expect(summary!.getRow(2).getCell(3).value).toBe(150);
    const categories = wb.getWorksheet("Spese per categoria");
    expect(categories).toBeTruthy();
    expect(categories!.getRow(2).getCell(1).value).toBe("Quota federale");
    const months = wb.getWorksheet("Variazioni per mese");
    expect(months).toBeTruthy();
    expect(months!.getRow(2).getCell(1).value).toBe("Gennaio");
    expect(months!.getRow(2).getCell(10).value).toBe(60);
  });

  it("genera il link con il secondo anno e il nome file del confronto", () => {
    expect(exportUrl("bilancio", "csv", { anno: "2026", confronta: "2024" })).toBe(
      "/api/export/bilancio?formato=csv&anno=2026&confronta=2024",
    );
    expect(exportUrl("bilancio", "xlsx", { anno: "2026", confronta: "" })).toBe(
      "/api/export/bilancio?formato=xlsx&anno=2026",
    );
    expect(exportFilename("bilancio", "xlsx", "2026-confronto-2024", "2026-12-28")).toBe(
      "bilancio-2026-confronto-2024-2026-12-28.xlsx",
    );
  });
});


describe("export confronto bilancio: filtro per periodo", () => {
  const filtered = buildAnnualBalanceComparison({
    year: "2026",
    compareYear: "2024",
    primaNotaRows: ROWS,
    expenses: EXPENSES,
    fromMonth: 1,
    toMonth: 2,
  });

  it("limita riepilogo, categorie e variazioni ai mesi del periodo", () => {
    expect(filtered.period).toEqual({ fromMonth: 1, toMonth: 2 });
    expect(buildAnnualBalanceCompareSummaryRows(filtered)).toEqual([
      { item: "Incassato", compare: 0, selected: 100, delta: 100, percent: "" },
      { item: "Spese", compare: 0, selected: 60, delta: 60, percent: "" },
      { item: "Saldo", compare: 0, selected: 40, delta: 40, percent: "" },
    ]);
    expect(buildAnnualBalanceCompareCategoryRows(filtered)).toEqual([
      { category: "Quota federale", compare: 0, selected: 40, delta: 40, percent: "" },
      { category: "Materiale", compare: 0, selected: 20, delta: 20, percent: "" },
    ]);
    const rows = buildAnnualBalanceCompareMonthRows(filtered);
    expect(rows).toEqual([
      {
        month: "Gennaio",
        compareIncome: 0,
        selectedIncome: 100,
        incomeDelta: 100,
        compareExpense: 0,
        selectedExpense: 40,
        expenseDelta: 40,
        compareBalance: 0,
        selectedBalance: 60,
        balanceDelta: 60,
      },
      {
        month: "Febbraio",
        compareIncome: 0,
        selectedIncome: 0,
        incomeDelta: 0,
        compareExpense: 0,
        selectedExpense: 20,
        expenseDelta: 20,
        compareBalance: 0,
        selectedBalance: -20,
        balanceDelta: -20,
      },
    ]);
  });

  it("scrive sezioni, CSV e XLSX con le sole righe del periodo", async () => {
    const sections = buildAnnualBalanceCompareSections(filtered);
    expect(sections.map((section) => section.rows.length)).toEqual([3, 2, 2]);
    const csv = toSectionedCsv(sections).split("\r\n");
    expect(csv.join("\r\n")).toContain("Gennaio;0,00;100,00;100,00;0,00;40,00;40,00;0,00;60,00;60,00");
    expect(csv.join("\r\n")).toContain("Febbraio;0,00;0,00;0,00;0,00;20,00;20,00;0,00;-20,00;-20,00");
    expect(csv.join("\r\n")).not.toContain("Marzo");
    expect(csv.join("\r\n")).not.toContain("Aprile");
    expect(csv.join("\r\n")).not.toContain("Eventi");

    const buffer = await buildXlsxWorkbook(
      sections.map((section) => ({ name: section.title.slice(0, 31), columns: section.columns, rows: section.rows })),
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const months = wb.getWorksheet("Variazioni per mese");
    expect(months!.getRow(2).getCell(1).value).toBe("Gennaio");
    expect(months!.getRow(3).getCell(1).value).toBe("Febbraio");
    expect(months!.actualRowCount).toBe(3);
    const categories = wb.getWorksheet("Spese per categoria");
    expect(categories!.actualRowCount).toBe(3);
  });

  it("riporta dal e al nei link del confronto", () => {
    expect(exportUrl("bilancio", "csv", { anno: "2026", confronta: "2024", dal: 1, al: 2 })).toBe(
      "/api/export/bilancio?formato=csv&anno=2026&confronta=2024&dal=1&al=2",
    );
  });
});

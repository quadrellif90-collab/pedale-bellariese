import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { EXPORT_LISTS, exportFilename, exportUrl, toCsv } from "../src/lib/exports";
import { EXPENSE_COLUMNS, buildExpensesExport } from "../src/lib/expenses-export";
import { buildXlsxBuffer } from "../src/lib/xlsx-export";

const EXPENSES = [
  {
    id: "x1",
    date: "2026-03-10",
    category: "quota_federale",
    description: "Quota federale 2026",
    supplier: "FCI",
    amountCents: 12000,
    method: "bonifico",
    documentNumber: "DOC-1",
  },
  {
    id: "x2",
    date: "2026-02-01",
    category: "materiale",
    description: "Maglie",
    supplier: "Fornitore",
    amountCents: 4500,
    method: "carta",
  },
  {
    id: "x3",
    date: "2026-02-20",
    category: "eventi",
    description: "Ristori evento",
    supplier: "",
    amountCents: 3000,
    method: "contanti",
    document_number: "DOC-3",
  },
  {
    id: "x4",
    date: "2025-12-15",
    category: "quota_federale",
    description: "Quota federale 2025",
    amountCents: 11000,
    method: "bonifico",
  },
  {
    id: "x5",
    date: "2026-02-05",
    category: "sconosciuta",
    description: "Altro",
    amountCents: 500,
    method: "altro",
  },
];

describe("export registro spese", () => {
  it("definisce le colonne delle spese", () => {
    expect(EXPENSE_COLUMNS.map((column) => column.header)).toEqual([
      "Data",
      "Categoria",
      "Descrizione",
      "Fornitore",
      "Metodo",
      "Documento",
      "Importo",
    ]);
    expect(EXPENSE_COLUMNS.find((column) => column.key === "amount")?.money).toBe(true);
  });

  it("compone righe e valori con gli stessi filtri e ordinamento della pagina", () => {
    const rows = buildExpensesExport(EXPENSES);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual({
      date: "10/03/2026",
      category: "Quota federale",
      description: "Quota federale 2026",
      supplier: "FCI",
      method: "bonifico",
      document: "DOC-1",
      amount: 120,
    });
    expect(rows[1]).toMatchObject({
      date: "20/02/2026",
      category: "Eventi",
      supplier: "",
      method: "contanti",
      document: "DOC-3",
      amount: 30,
    });
    expect(rows[2]).toMatchObject({ date: "05/02/2026", category: "Altro", document: "", amount: 5 });
    expect(rows[4]).toMatchObject({ date: "15/12/2025", category: "Quota federale", document: "", amount: 110 });
  });

  it("filtra per anno e categoria come la pagina Spese", () => {
    expect(buildExpensesExport(EXPENSES, { anno: "2026" }).map((row) => row.description)).toEqual([
      "Quota federale 2026",
      "Ristori evento",
      "Altro",
      "Maglie",
    ]);
    expect(buildExpensesExport(EXPENSES, { anno: "2026", categoria: "materiale" }).map((row) => row.description)).toEqual([
      "Maglie",
    ]);
    expect(buildExpensesExport(EXPENSES, { anno: "2025" }).map((row) => row.description)).toEqual(["Quota federale 2025"]);
    expect(buildExpensesExport(EXPENSES, { categoria: "eventi" }).map((row) => row.description)).toEqual(["Ristori evento"]);
    expect(buildExpensesExport(EXPENSES, { anno: "2024" })).toEqual([]);
  });

  it("filtra per intervallo di date e riporta dal/al nei link di export", () => {
    expect(
      buildExpensesExport(EXPENSES, { dal: "2026-02-01", al: "2026-02-28" }).map((row) => row.description),
    ).toEqual(["Ristori evento", "Altro", "Maglie"]);
    expect(
      buildExpensesExport(EXPENSES, { anno: "2026", dal: "2026-02-10", al: "2026-02-28" }).map((row) => row.description),
    ).toEqual(["Ristori evento"]);
    expect(
      exportUrl("spese", "csv", { anno: "2026", categoria: "materiale", dal: "2026-02-01", al: "2026-02-28" }),
    ).toBe("/api/export/spese?formato=csv&anno=2026&categoria=materiale&dal=2026-02-01&al=2026-02-28");
  });

  it("scrive CSV e XLSX con le stesse righe", async () => {
    const rows = buildExpensesExport(EXPENSES, { anno: "2026" });
    const csv = toCsv(EXPENSE_COLUMNS, rows).split("\r\n");
    expect(csv[0]).toBe("Data;Categoria;Descrizione;Fornitore;Metodo;Documento;Importo");
    expect(csv[1]).toBe("10/03/2026;Quota federale;Quota federale 2026;FCI;bonifico;DOC-1;120,00");
    expect(csv[3]).toBe("05/02/2026;Altro;Altro;;altro;;5,00");

    const buffer = await buildXlsxBuffer("Spese", EXPENSE_COLUMNS, rows);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const ws = wb.getWorksheet("Spese");
    expect(ws).toBeTruthy();
    expect(ws!.getRow(1).getCell(1).value).toBe("Data");
    expect(ws!.getRow(2).getCell(3).value).toBe("Quota federale 2026");
    expect(ws!.getRow(2).getCell(7).value).toBe(120);
  });

  it("registra l'elenco spese con permesso pagamenti, nome file e link", () => {
    expect(EXPORT_LISTS.spese).toEqual({ permission: "payments.manage", filename: "spese", sheet: "Spese" });
    expect(exportUrl("spese", "csv", { anno: "2026", categoria: "materiale" })).toBe(
      "/api/export/spese?formato=csv&anno=2026&categoria=materiale",
    );
    expect(exportUrl("spese", "xlsx", { anno: "", categoria: "" })).toBe("/api/export/spese?formato=xlsx");
    expect(exportFilename("spese", "csv", "", "2026-12-28")).toBe("spese-2026-12-28.csv");
    expect(exportFilename("spese", "xlsx", "", "2026-12-28")).toBe("spese-2026-12-28.xlsx");
  });
});

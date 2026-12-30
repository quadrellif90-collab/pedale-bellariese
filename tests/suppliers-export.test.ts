import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { EXPORT_LISTS, exportFilename, exportUrl, isExportList, toCsv } from "../src/lib/exports";
import { SUPPLIER_COLUMNS, buildSuppliersExport } from "../src/lib/suppliers-export";
import { buildXlsxBuffer } from "../src/lib/xlsx-export";

const SUPPLIERS = [
  {
    id: "s1",
    name: "Ciclismo Store",
    contactName: "Mario Rossi",
    email: "Info@CiclismoStore.it",
    phone: "333 1234567",
    taxId: "IT 01234567890",
    iban: "it60 x054 2811 1010 0000 0123 456",
    notes: "Maglie e ricambi",
    active: true,
  },
  {
    id: "s2",
    name: "FCI",
    contactName: "Segreteria federale",
    email: "segreteria@fci.it",
    phone: "",
    taxId: "",
    iban: "",
    notes: "",
    active: true,
  },
  {
    id: "s3",
    name: "Fornitore Dismesso",
    active: false,
  },
];

const EXPENSES = [
  { id: "x1", date: "2026-03-10", supplier: "FCI", amountCents: 12000 },
  { id: "x2", date: "2026-02-01", supplier: "ciclismo store ", amountCents: 4500 },
  { id: "x3", date: "2026-02-20", supplier: "Panificio Rossi", amountCents: 3000 },
  { id: "x4", date: "2025-12-15", supplier: "  fci", amountCents: 11000 },
];

describe("export anagrafica fornitori: colonne e righe", () => {
  it("definisce le colonne dell'anagrafica con totale speso e movimenti", () => {
    expect(SUPPLIER_COLUMNS.map((column) => column.header)).toEqual([
      "Ragione sociale",
      "Referente",
      "Email",
      "Telefono",
      "P.IVA/CF",
      "IBAN",
      "Note",
      "Attivo",
      "Totale speso",
      "Movimenti",
    ]);
    expect(SUPPLIER_COLUMNS.filter((column) => column.money).map((column) => column.key)).toEqual(["spent"]);
  });

  it("esporta l'anagrafica con stato attivo, totale speso e numero movimenti", () => {
    const rows = buildSuppliersExport(SUPPLIERS, EXPENSES);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({
      name: "Ciclismo Store",
      contactName: "Mario Rossi",
      email: "info@ciclismostore.it",
      phone: "333 1234567",
      taxId: "IT01234567890",
      iban: "IT60X0542811101000000123456",
      notes: "Maglie e ricambi",
      active: "Sì",
      spent: 45,
      expenseCount: 1,
    });
    expect(rows[1]).toEqual({
      name: "FCI",
      contactName: "Segreteria federale",
      email: "segreteria@fci.it",
      phone: "",
      taxId: "",
      iban: "",
      notes: "",
      active: "Sì",
      spent: 230,
      expenseCount: 2,
    });
    expect(rows[2]).toMatchObject({
      name: "Fornitore Dismesso",
      active: "No",
      spent: 0,
      expenseCount: 0,
    });
    expect(rows.some((row) => row.name === "Panificio Rossi")).toBe(false);
  });

  it("gestisce anagrafica vuota e fornitori senza spese", () => {
    expect(buildSuppliersExport([], EXPENSES)).toEqual([]);
    const withoutExpenses = buildSuppliersExport(SUPPLIERS, []);
    expect(withoutExpenses).toHaveLength(3);
    expect(withoutExpenses.every((row) => row.spent === 0 && row.expenseCount === 0)).toBe(true);
    expect(buildSuppliersExport()).toEqual([]);
  });

  it("filtra per testo e stato ed esporta le stesse righe filtrate", () => {
    expect(buildSuppliersExport(SUPPLIERS, EXPENSES, { q: "ciclismo" }).map((row) => row.name)).toEqual([
      "Ciclismo Store",
    ]);
    expect(
      buildSuppliersExport(SUPPLIERS, EXPENSES, { q: "segreteria", stato: "active" }).map((row) => row.name),
    ).toEqual(["FCI"]);
    const inactive = buildSuppliersExport(SUPPLIERS, EXPENSES, { stato: "inactive" });
    expect(inactive).toHaveLength(1);
    expect(inactive[0]).toMatchObject({ name: "Fornitore Dismesso", active: "No" });
    expect(buildSuppliersExport(SUPPLIERS, EXPENSES, { q: "fci", stato: "inactive" })).toEqual([]);
    expect(buildSuppliersExport(SUPPLIERS, EXPENSES, { q: "fci", stato: "active" })[0]).toMatchObject({
      name: "FCI",
      spent: 230,
      expenseCount: 2,
    });
    expect(exportUrl("fornitori", "csv", { q: "ciclismo", stato: "active" })).toBe(
      "/api/export/fornitori?formato=csv&q=ciclismo&stato=active",
    );
  });
});

describe("export anagrafica fornitori: CSV, XLSX e link", () => {
  const rows = buildSuppliersExport(SUPPLIERS, EXPENSES);

  it("scrive il CSV con intestazioni e valori dell'anagrafica", () => {
    const csv = toCsv(SUPPLIER_COLUMNS, rows).split("\r\n");
    expect(csv[0]).toBe(
      "Ragione sociale;Referente;Email;Telefono;P.IVA/CF;IBAN;Note;Attivo;Totale speso;Movimenti",
    );
    expect(csv[1]).toBe(
      [
        "Ciclismo Store",
        "Mario Rossi",
        "info@ciclismostore.it",
        "333 1234567",
        "IT01234567890",
        "IT60X0542811101000000123456",
        "Maglie e ricambi",
        "Sì",
        "45,00",
        "1",
      ].join(";"),
    );
    expect(csv[2]).toBe(
      ["FCI", "Segreteria federale", "segreteria@fci.it", "", "", "", "", "Sì", "230,00", "2"].join(";"),
    );
    expect(csv[3]).toContain("Fornitore Dismesso;");
    expect(csv[3]).toContain(";No;0,00;0");
  });

  it("scrive l'XLSX con il foglio Fornitori", async () => {
    const buffer = await buildXlsxBuffer("Fornitori", SUPPLIER_COLUMNS, rows);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const ws = wb.getWorksheet("Fornitori");
    expect(ws).toBeTruthy();
    expect(ws!.getRow(1).getCell(1).value).toBe("Ragione sociale");
    expect(ws!.getRow(1).getCell(9).value).toBe("Totale speso");
    expect(ws!.getRow(1).getCell(10).value).toBe("Movimenti");
    expect(ws!.getRow(2).getCell(1).value).toBe("Ciclismo Store");
    expect(ws!.getRow(2).getCell(8).value).toBe("Sì");
    expect(ws!.getRow(2).getCell(9).value).toBe(45);
    expect(ws!.getRow(2).getCell(10).value).toBe(1);
    expect(ws!.getRow(3).getCell(1).value).toBe("FCI");
    expect(ws!.getRow(3).getCell(9).value).toBe(230);
  });

  it("registra l'elenco fornitori con permesso pagamenti, nome file e link", () => {
    expect(EXPORT_LISTS.fornitori).toEqual({ permission: "payments.manage", filename: "fornitori", sheet: "Fornitori" });
    expect(isExportList("fornitori")).toBe(true);
    expect(exportUrl("fornitori", "csv")).toBe("/api/export/fornitori?formato=csv");
    expect(exportUrl("fornitori", "xlsx")).toBe("/api/export/fornitori?formato=xlsx");
    expect(exportFilename("fornitori", "csv", "", "2026-12-28")).toBe("fornitori-2026-12-28.csv");
    expect(exportFilename("fornitori", "xlsx", "", "2026-12-28")).toBe("fornitori-2026-12-28.xlsx");
  });
});

import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { EXPORT_LISTS, exportFilename, exportUrl, toCsv } from "../src/lib/exports";
import { REIMBURSEMENT_COLUMNS, buildReimbursementsExport } from "../src/lib/reimbursements-export";
import { buildXlsxBuffer } from "../src/lib/xlsx-export";

const REIMBURSEMENTS = [
  {
    id: "r1",
    date: "2026-03-10",
    memberName: "Mario Rossi",
    description: "Trasferta gara",
    amountCents: 12000,
    method: "bonifico",
    notes: "Rimborso approvato",
    status: "da_rimborsare",
  },
  {
    id: "r2",
    date: "2026-02-01",
    memberName: "Lucia Bianchi",
    description: "Materiale",
    amountCents: 4500,
    method: "carta",
    notes: "",
    expenseId: "exp-1",
  },
  {
    id: "r3",
    date: "2026-02-20",
    memberName: "Anna Verdi",
    description: "Quota gara",
    amountCents: 3000,
    method: "contanti",
    notes: "Con ricevuta",
    status: "rimborsato",
  },
  {
    id: "r4",
    date: "2025-12-15",
    memberName: "Paolo Neri",
    description: "Rimborso 2025",
    amountCents: 11000,
    method: "bonifico",
    notes: "",
    status: "da_rimborsare",
  },
];

describe("export registro rimborsi", () => {
  it("definisce le colonne dei rimborsi", () => {
    expect(REIMBURSEMENT_COLUMNS.map((column) => column.header)).toEqual([
      "Data",
      "Socio",
      "Causale",
      "Importo",
      "Metodo",
      "Note",
      "Stato",
    ]);
    expect(REIMBURSEMENT_COLUMNS.find((column) => column.key === "amount")?.money).toBe(true);
  });

  it("compone righe e valori con gli stessi filtri e ordinamento della pagina", () => {
    const rows = buildReimbursementsExport(REIMBURSEMENTS);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual({
      date: "10/03/2026",
      member: "Mario Rossi",
      description: "Trasferta gara",
      amount: 120,
      method: "bonifico",
      notes: "Rimborso approvato",
      status: "Da rimborsare",
    });
    expect(rows[1]).toMatchObject({
      date: "20/02/2026",
      member: "Anna Verdi",
      description: "Quota gara",
      amount: 30,
      method: "contanti",
      notes: "Con ricevuta",
      status: "Rimborsato",
    });
    expect(rows[2]).toMatchObject({
      date: "01/02/2026",
      member: "Lucia Bianchi",
      amount: 45,
      method: "carta",
      notes: "",
      status: "Rimborsato",
    });
    expect(rows[3]).toMatchObject({
      date: "15/12/2025",
      member: "Paolo Neri",
      description: "Rimborso 2025",
      amount: 110,
      status: "Da rimborsare",
    });
  });

  it("filtra per anno e stato come la pagina Rimborsi", () => {
    expect(buildReimbursementsExport(REIMBURSEMENTS, { anno: "2026" }).map((row) => row.description)).toEqual([
      "Trasferta gara",
      "Quota gara",
      "Materiale",
    ]);
    expect(
      buildReimbursementsExport(REIMBURSEMENTS, { anno: "2026", stato: "da_rimborsare" }).map((row) => row.description),
    ).toEqual(["Trasferta gara"]);
    expect(buildReimbursementsExport(REIMBURSEMENTS, { stato: "rimborsato" }).map((row) => row.description)).toEqual([
      "Quota gara",
      "Materiale",
    ]);
    expect(buildReimbursementsExport(REIMBURSEMENTS, { anno: "2025" }).map((row) => row.description)).toEqual([
      "Rimborso 2025",
    ]);
    expect(buildReimbursementsExport(REIMBURSEMENTS, { anno: "2024" })).toEqual([]);
  });

  it("scrive CSV e XLSX con le stesse righe", async () => {
    const rows = buildReimbursementsExport(REIMBURSEMENTS, { anno: "2026", stato: "da_rimborsare" });
    const csv = toCsv(REIMBURSEMENT_COLUMNS, rows).split("\r\n");
    expect(csv[0]).toBe("Data;Socio;Causale;Importo;Metodo;Note;Stato");
    expect(csv[1]).toBe("10/03/2026;Mario Rossi;Trasferta gara;120,00;bonifico;Rimborso approvato;Da rimborsare");

    const buffer = await buildXlsxBuffer("Rimborsi", REIMBURSEMENT_COLUMNS, rows);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const ws = wb.getWorksheet("Rimborsi");
    expect(ws).toBeTruthy();
    expect(ws!.getRow(1).getCell(1).value).toBe("Data");
    expect(ws!.getRow(1).getCell(7).value).toBe("Stato");
    expect(ws!.getRow(2).getCell(2).value).toBe("Mario Rossi");
    expect(ws!.getRow(2).getCell(4).value).toBe(120);
    expect(ws!.getRow(2).getCell(7).value).toBe("Da rimborsare");
  });

  it("registra l'elenco rimborsi con permesso pagamenti, nome file e link", () => {
    expect(EXPORT_LISTS.rimborsi).toEqual({ permission: "payments.manage", filename: "rimborsi", sheet: "Rimborsi" });
    expect(exportUrl("rimborsi", "csv", { anno: "2026", stato: "da_rimborsare" })).toBe(
      "/api/export/rimborsi?formato=csv&anno=2026&stato=da_rimborsare",
    );
    expect(exportUrl("rimborsi", "xlsx", { anno: "", stato: "" })).toBe("/api/export/rimborsi?formato=xlsx");
    expect(exportFilename("rimborsi", "csv", "", "2026-12-28")).toBe("rimborsi-2026-12-28.csv");
    expect(exportFilename("rimborsi", "xlsx", "", "2026-12-28")).toBe("rimborsi-2026-12-28.xlsx");
  });
});

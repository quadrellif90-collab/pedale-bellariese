import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { EXPORT_LISTS, exportFilename, exportUrl, isExportList, toCsv } from "../src/lib/exports";
import {
  FAMILY_COLUMNS,
  buildFamiliesExport,
  formatFamilyGuardian,
} from "../src/lib/families-export";
import { buildXlsxBuffer } from "../src/lib/xlsx-export";

const MEMBERS = [
  {
    id: "m1",
    firstName: "Luca",
    lastName: "Rossi",
    fiscalCode: "RSSLCU12E10H294X",
    birthDate: "2012-05-10",
    guardians: [
      {
        id: "g1",
        name: "Maria Rossi",
        relation: "Madre",
        email: "maria.rossi@example.it",
        phone: "3331111111",
        fiscalCode: "RSSMRA80A41H294X",
        primary: true,
      },
    ],
  },
  {
    id: "m2",
    firstName: "Anna",
    lastName: "Rossi",
    fiscalCode: "RSSNNA14A60H294Y",
    birthDate: "2014-01-20",
    guardians: [
      {
        id: "g1",
        name: "Maria Rossi",
        relation: "Madre",
        email: "",
        phone: "",
        fiscalCode: "rssmra80a41h294x",
        primary: true,
      },
      {
        id: "g2",
        name: "Paolo Rossi",
        relation: "Padre",
        email: "paolo.rossi@example.it",
        phone: "3332222222",
        fiscalCode: "RSSPLA78M01H294Z",
        primary: false,
      },
    ],
  },
  {
    id: "m3",
    firstName: "Sara",
    lastName: "Bianchi",
    birthDate: "2013-03-03",
    guardians: [
      {
        id: "g1",
        name: "Giulia Bianchi",
        relation: "Madre",
        email: "GIULIA.BIANCHI@example.it",
        phone: "",
        primary: true,
      },
    ],
  },
  {
    id: "a1",
    firstName: "Marco",
    lastName: "Rossi",
    birthDate: "1985-01-01",
    guardians: [{ id: "g1", name: "Maria Rossi", fiscalCode: "RSSMRA80A41H294X", primary: true }],
  },
];

const MEMBERSHIPS = [
  { id: "ms1", memberId: "m1", seasonYear: 2026, feeCents: 10000, paymentStatus: "pagato" },
  { id: "ms2", memberId: "m2", seasonYear: 2026, feeCents: 6000, paymentStatus: "parziale" },
  { id: "ms3", memberId: "m3", seasonYear: 2026, feeCents: 8000, paymentStatus: "da_pagare" },
];

const PAYMENTS = [
  { id: "p1", targetType: "membership", targetId: "ms2", amountCents: 2500 },
];

function build(overrides: Record<string, any> = {}) {
  return buildFamiliesExport({
    members: MEMBERS,
    memberships: MEMBERSHIPS,
    payments: PAYMENTS,
    seasonYear: 2026,
    today: "2026-06-01",
    ...overrides,
  });
}

describe("export nuclei familiari: colonne e righe", () => {
  it("definisce le colonne di stagione, tutori, minori e quote", () => {
    expect(FAMILY_COLUMNS.map((column) => column.header)).toEqual([
      "Stagione",
      "Tutore",
      "Email tutore",
      "Telefono tutore",
      "Altri tutori",
      "Minori collegati",
      "Dovuto",
      "Pagato",
      "Saldo",
    ]);
    expect(FAMILY_COLUMNS.filter((column) => column.money).map((column) => column.key)).toEqual([
      "due",
      "paid",
      "balance",
    ]);
  });

  it("esporta una riga per nucleo con tutor, altri tutori, minori e totali in euro", () => {
    const rows = build();
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.guardianName)).toEqual(["Giulia Bianchi", "Maria Rossi"]);
    expect(rows[1]).toEqual({
      seasonYear: "2026",
      guardianName: "Maria Rossi",
      guardianEmail: "maria.rossi@example.it",
      guardianPhone: "3331111111",
      otherGuardians: "Paolo Rossi (paolo.rossi@example.it, 3332222222)",
      minors: "Anna Rossi; Luca Rossi",
      due: 160,
      paid: 125,
      balance: 35,
    });
    expect(rows[0]).toEqual({
      seasonYear: "2026",
      guardianName: "Giulia Bianchi",
      guardianEmail: "giulia.bianchi@example.it",
      guardianPhone: "",
      otherGuardians: "",
      minors: "Sara Bianchi",
      due: 80,
      paid: 0,
      balance: 80,
    });
  });

  it("gestisce elenchi vuoti e stagioni senza tesseramenti", () => {
    expect(build({ members: [], memberships: [], payments: [] })).toEqual([]);
    const otherSeason = build({ seasonYear: 2025 });
    expect(otherSeason).toHaveLength(2);
    expect(otherSeason.every((row) => row.due === 0 && row.paid === 0 && row.balance === 0)).toBe(true);
    expect(build({ seasonYear: "non-valido" })[0].seasonYear).toBe("");
  });

  it("formatta i contatti del tutore", () => {
    expect(formatFamilyGuardian({ name: "Maria Rossi", email: "maria@example.it", phone: "333" })).toBe(
      "Maria Rossi (maria@example.it, 333)",
    );
    expect(formatFamilyGuardian({ name: "Paolo Rossi" })).toBe("Paolo Rossi");
    expect(formatFamilyGuardian(null)).toBe("Tutore");
  });
});

describe("export nuclei familiari: CSV, XLSX e link", () => {
  const rows = build();

  it("scrive il CSV con intestazioni, minori e importi in formato italiano", () => {
    const csv = toCsv(FAMILY_COLUMNS, rows).split("\r\n");
    expect(csv[0]).toBe(
      "Stagione;Tutore;Email tutore;Telefono tutore;Altri tutori;Minori collegati;Dovuto;Pagato;Saldo",
    );
    expect(csv[1]).toBe(
      ["2026", "Giulia Bianchi", "giulia.bianchi@example.it", "", "", "Sara Bianchi", "80,00", "0,00", "80,00"].join(";"),
    );
    expect(csv[2]).toBe(
      [
        "2026",
        "Maria Rossi",
        "maria.rossi@example.it",
        "3331111111",
        "Paolo Rossi (paolo.rossi@example.it, 3332222222)",
        '"Anna Rossi; Luca Rossi"',
        "160,00",
        "125,00",
        "35,00",
      ].join(";"),
    );
  });

  it("scrive l'XLSX con il foglio Famiglie e gli importi numerici", async () => {
    const buffer = await buildXlsxBuffer("Famiglie", FAMILY_COLUMNS, rows);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const ws = wb.getWorksheet("Famiglie");
    expect(ws).toBeTruthy();
    expect(ws!.getRow(1).getCell(1).value).toBe("Stagione");
    expect(ws!.getRow(1).getCell(2).value).toBe("Tutore");
    expect(ws!.getRow(1).getCell(6).value).toBe("Minori collegati");
    expect(ws!.getRow(1).getCell(7).value).toBe("Dovuto");
    expect(ws!.getRow(1).getCell(9).value).toBe("Saldo");
    const rossiRow = ws!.getRow(3);
    expect(rossiRow.getCell(2).value).toBe("Maria Rossi");
    expect(rossiRow.getCell(5).value).toBe("Paolo Rossi (paolo.rossi@example.it, 3332222222)");
    expect(rossiRow.getCell(6).value).toBe("Anna Rossi; Luca Rossi");
    expect(rossiRow.getCell(7).value).toBe(160);
    expect(rossiRow.getCell(8).value).toBe(125);
    expect(rossiRow.getCell(9).value).toBe(35);
  });

  it("registra l'elenco famiglie con permesso lettura soci, nome file e link per stagione", () => {
    expect(EXPORT_LISTS.famiglie).toEqual({ permission: "members.write", filename: "famiglie", sheet: "Famiglie" });
    expect(isExportList("famiglie")).toBe(true);
    expect(exportUrl("famiglie", "csv", { stagione: 2026 })).toBe("/api/export/famiglie?formato=csv&stagione=2026");
    expect(exportUrl("famiglie", "xlsx", { stagione: 2026 })).toBe("/api/export/famiglie?formato=xlsx&stagione=2026");
    expect(exportFilename("famiglie", "csv", "2026", "2026-12-28")).toBe("famiglie-2026-2026-12-28.csv");
    expect(exportFilename("famiglie", "xlsx", "", "2026-12-28")).toBe("famiglie-2026-12-28.xlsx");
  });
});

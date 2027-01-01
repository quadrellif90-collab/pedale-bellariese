import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { EXPORT_LISTS, exportFilename, exportUrl, toCsv } from "../src/lib/exports";
import { CONTACT_MESSAGE_COLUMNS, buildContactMessagesExport } from "../src/lib/contact-messages-export";
import { buildXlsxBuffer } from "../src/lib/xlsx-export";

const MESSAGES = [
  {
    id: "c1",
    name: "Mario Rossi",
    email: "mario@example.com",
    phone: "3331234567",
    subject: "Iscrizione",
    message: "Vorrei iscrivermi al club",
    status: "nuovo",
    createdAt: "2026-03-10T10:00:00Z",
  },
  {
    id: "c2",
    name: "Lucia Bianchi",
    email: "lucia@example.com",
    phone: "",
    subject: "Info eventi",
    message: "Quando ripartono le uscite?",
    status: "letto",
    createdAt: "2026-03-12T09:00:00Z",
  },
  {
    id: "c3",
    name: "Paolo Verdi",
    email: "paolo@example.com",
    subject: "Certificato",
    message: "Ho caricato il certificato",
    status: "archiviato",
    createdAt: "2026-03-08T08:00:00Z",
  },
  {
    id: "c4",
    name: "Anna Neri",
    email: "anna@example.com",
    phone: "3470000000",
    subject: "Vestiario",
    message: "Maglia taglia M",
    createdAt: "2026-03-11T15:00:00Z",
  },
];

describe("export messaggi dal sito", () => {
  it("definisce le colonne dei messaggi", () => {
    expect(CONTACT_MESSAGE_COLUMNS.map((column) => column.header)).toEqual([
      "Data",
      "Nome",
      "Email",
      "Telefono",
      "Oggetto",
      "Messaggio",
      "Stato",
    ]);
  });

  it("ordina dal più recente e compone righe e valori con lo stato predefinito", () => {
    const rows = buildContactMessagesExport(MESSAGES);
    expect(rows).toHaveLength(4);
    expect(rows.map((row) => row.name)).toEqual([
      "Lucia Bianchi",
      "Anna Neri",
      "Mario Rossi",
      "Paolo Verdi",
    ]);
    expect(String(rows[0].date)).toMatch(/12.*mar.*2026/);
    expect(rows[0]).toMatchObject({
      name: "Lucia Bianchi",
      email: "lucia@example.com",
      phone: "",
      subject: "Info eventi",
      message: "Quando ripartono le uscite?",
      status: "Letto",
    });
    expect(rows[1]).toMatchObject({
      name: "Anna Neri",
      email: "anna@example.com",
      phone: "3470000000",
      subject: "Vestiario",
      message: "Maglia taglia M",
      status: "Nuovo",
    });
    expect(String(rows[1].date)).toMatch(/11.*mar.*2026/);
    expect(rows[2]).toMatchObject({
      name: "Mario Rossi",
      email: "mario@example.com",
      phone: "3331234567",
      subject: "Iscrizione",
      message: "Vorrei iscrivermi al club",
      status: "Nuovo",
    });
    expect(String(rows[2].date)).toMatch(/10.*mar.*2026/);
    expect(rows[3]).toMatchObject({
      name: "Paolo Verdi",
      email: "paolo@example.com",
      phone: "",
      subject: "Certificato",
      message: "Ho caricato il certificato",
      status: "Archiviato",
    });
    expect(String(rows[3].date)).toMatch(/8.*mar.*2026/);
  });

  it("applica gli stessi filtri per stato e testo della pagina", () => {
    expect(buildContactMessagesExport(MESSAGES, { stato: "letto" }).map((row) => row.name)).toEqual([
      "Lucia Bianchi",
    ]);
    expect(buildContactMessagesExport(MESSAGES, { stato: "nuovo" }).map((row) => row.name)).toEqual([
      "Anna Neri",
      "Mario Rossi",
    ]);
    expect(buildContactMessagesExport(MESSAGES, { stato: "archiviato" }).map((row) => row.name)).toEqual([
      "Paolo Verdi",
    ]);
    expect(buildContactMessagesExport(MESSAGES, { testo: "certificato" }).map((row) => row.name)).toEqual([
      "Paolo Verdi",
    ]);
    expect(buildContactMessagesExport(MESSAGES, { stato: "nuovo", testo: "maglia" }).map((row) => row.name)).toEqual([
      "Anna Neri",
    ]);
    expect(buildContactMessagesExport(MESSAGES, { stato: "letto", testo: "maglia" })).toEqual([]);
    expect(buildContactMessagesExport([], { testo: "iscrizione" })).toEqual([]);
  });

  it("scrive CSV e XLSX con le stesse righe", async () => {
    const rows = buildContactMessagesExport(MESSAGES, { stato: "nuovo", testo: "iscrizione" });
    expect(rows).toHaveLength(1);
    const csv = toCsv(CONTACT_MESSAGE_COLUMNS, rows).split("\r\n");
    expect(csv[0]).toBe("Data;Nome;Email;Telefono;Oggetto;Messaggio;Stato");
    expect(csv[1]).toContain(";Mario Rossi;mario@example.com;3331234567;Iscrizione;Vorrei iscrivermi al club;Nuovo");

    const buffer = await buildXlsxBuffer("Messaggi", CONTACT_MESSAGE_COLUMNS, rows);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const ws = wb.getWorksheet("Messaggi");
    expect(ws).toBeTruthy();
    expect(ws!.getRow(1).getCell(1).value).toBe("Data");
    expect(ws!.getRow(1).getCell(7).value).toBe("Stato");
    expect(ws!.getRow(2).getCell(2).value).toBe("Mario Rossi");
    expect(ws!.getRow(2).getCell(6).value).toBe("Vorrei iscrivermi al club");
    expect(ws!.getRow(2).getCell(7).value).toBe("Nuovo");
  });

  it("registra l'elenco messaggi con permesso contenuti, nome file e link", () => {
    expect(EXPORT_LISTS.messaggi).toEqual({
      permission: "content.manage",
      filename: "messaggi",
      sheet: "Messaggi",
    });
    expect(exportUrl("messaggi", "csv", { stato: "nuovo", testo: "iscrizione" })).toBe(
      "/api/export/messaggi?formato=csv&stato=nuovo&testo=iscrizione",
    );
    expect(exportUrl("messaggi", "xlsx", { stato: "", testo: "" })).toBe(
      "/api/export/messaggi?formato=xlsx",
    );
    expect(exportFilename("messaggi", "csv", "", "2026-12-28")).toBe("messaggi-2026-12-28.csv");
    expect(exportFilename("messaggi", "xlsx", "", "2026-12-28")).toBe("messaggi-2026-12-28.xlsx");
  });
});

import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { EXPORT_LISTS, exportFilename, exportUrl, toCsv } from "../src/lib/exports";
import { CAMPAIGN_COLUMNS, buildCampaignsExport } from "../src/lib/campaigns-export";
import { buildXlsxBuffer } from "../src/lib/xlsx-export";

const MESSAGES = [
  {
    id: "m1",
    title: "Assemblea soci",
    subject: "Convocazione assemblea",
    category: "informativa",
    channels: ["email", "inapp"],
    status: "inviata",
    sentAt: "2026-03-10T10:00:00Z",
    createdAt: "2026-03-09T10:00:00Z",
    stats: JSON.stringify({ total: 10, sent: 8, failed: 1, queued: 0, opened: 4, clicked: 2 }),
  },
  {
    id: "m2",
    title: "Giro di primavera",
    subject: "Iscrizioni aperte",
    category: "marketing",
    channels: ["email"],
    status: "programmata",
    scheduledAt: "2026-03-20T08:00:00Z",
    createdAt: "2026-03-12T10:00:00Z",
    stats: JSON.stringify({ total: 20, sent: 0, failed: 0, queued: 20, opened: 0, clicked: 0 }),
  },
  {
    id: "m3",
    title: "Cena sociale",
    subject: "Menu della serata",
    category: "servizio",
    channels: ["email", "telegram"],
    status: "in_invio",
    createdAt: "2026-03-11T10:00:00Z",
    stats: { sent: 1, failed: 2, queued: 3, opened: 1, clicked: 0 },
  },
  {
    id: "m4",
    title: "Bozza promemoria",
    subject: "",
    category: "informativa",
    channels: "email",
    status: "bozza",
    createdAt: "2026-03-08T10:00:00Z",
  },
  {
    id: "m5",
    title: "Uscita annullata",
    subject: "Uscita di domenica annullata",
    category: "altro",
    channels: [],
    status: "annullata",
    createdAt: "2026-03-07T10:00:00Z",
    stats: "{non-json",
  },
];

describe("export comunicazioni inviate", () => {
  it("definisce le colonne delle comunicazioni", () => {
    expect(CAMPAIGN_COLUMNS.map((column) => column.header)).toEqual([
      "Data",
      "Titolo",
      "Oggetto",
      "Tipo",
      "Canali",
      "Stato",
      "Inviate",
      "Fallite",
      "In coda",
      "Aperture",
      "Click",
    ]);
  });

  it("ordina dalla più recente e compone righe e valori con i conteggi delle consegne", () => {
    const rows = buildCampaignsExport(MESSAGES);
    expect(rows).toHaveLength(5);
    expect(rows.map((row) => row.title)).toEqual([
      "Giro di primavera",
      "Cena sociale",
      "Assemblea soci",
      "Bozza promemoria",
      "Uscita annullata",
    ]);
    expect(String(rows[0].date)).toMatch(/20.*mar.*2026/);
    expect(String(rows[0].date)).toContain("09:00");
    expect(rows[0]).toMatchObject({
      title: "Giro di primavera",
      subject: "Iscrizioni aperte",
      category: "Marketing",
      channels: "email",
      status: "Programmata",
      sent: 0,
      failed: 0,
      queued: 20,
      opened: 0,
      clicked: 0,
    });
    expect(rows[1]).toMatchObject({
      title: "Cena sociale",
      category: "Di servizio",
      channels: "email, telegram",
      status: "In invio",
      sent: 1,
      failed: 2,
      queued: 3,
      opened: 1,
      clicked: 0,
    });
    expect(String(rows[1].date)).toMatch(/11.*mar.*2026/);
    expect(rows[2]).toMatchObject({
      title: "Assemblea soci",
      category: "Informativa",
      channels: "email, inapp",
      status: "Inviata",
      sent: 8,
      failed: 1,
      queued: 0,
      opened: 4,
      clicked: 2,
    });
    expect(String(rows[2].date)).toMatch(/10.*mar.*2026/);
    expect(rows[3]).toMatchObject({
      title: "Bozza promemoria",
      subject: "",
      channels: "email",
      status: "Bozza",
      sent: 0,
      failed: 0,
      queued: 0,
      opened: 0,
      clicked: 0,
    });
    expect(rows[4]).toMatchObject({
      title: "Uscita annullata",
      category: "altro",
      channels: "",
      status: "Annullata",
      sent: 0,
      failed: 0,
      queued: 0,
      opened: 0,
      clicked: 0,
    });
  });

  it("applica gli stessi filtri per stato e testo della pagina", () => {
    expect(buildCampaignsExport(MESSAGES, { stato: "inviata" }).map((row) => row.title)).toEqual(["Assemblea soci"]);
    expect(buildCampaignsExport(MESSAGES, { stato: "programmata" }).map((row) => row.title)).toEqual([
      "Giro di primavera",
    ]);
    expect(buildCampaignsExport(MESSAGES, { stato: "in_invio" }).map((row) => row.title)).toEqual(["Cena sociale"]);
    expect(buildCampaignsExport(MESSAGES, { stato: "bozza" }).map((row) => row.title)).toEqual(["Bozza promemoria"]);
    expect(buildCampaignsExport(MESSAGES, { stato: "annullata" }).map((row) => row.title)).toEqual([
      "Uscita annullata",
    ]);
    expect(buildCampaignsExport(MESSAGES, { testo: "assemblea" }).map((row) => row.title)).toEqual(["Assemblea soci"]);
    expect(buildCampaignsExport(MESSAGES, { testo: "menu" }).map((row) => row.title)).toEqual(["Cena sociale"]);
    expect(
      buildCampaignsExport(MESSAGES, { stato: "inviata", testo: "assemblea" }).map((row) => row.title),
    ).toEqual(["Assemblea soci"]);
    expect(buildCampaignsExport(MESSAGES, { stato: "inviata", testo: "giro" })).toEqual([]);
    expect(buildCampaignsExport([], { testo: "giro" })).toEqual([]);
  });

  it("applica il filtro per periodo dal/al e lo combina con stato e testo", () => {
    expect(buildCampaignsExport(MESSAGES, { dal: "2026-03-10", al: "2026-03-11" }).map((row) => row.title)).toEqual([
      "Cena sociale",
      "Assemblea soci",
    ]);
    expect(buildCampaignsExport(MESSAGES, { dal: "2026-03-20" }).map((row) => row.title)).toEqual([
      "Giro di primavera",
    ]);
    expect(buildCampaignsExport(MESSAGES, { al: "2026-03-08" }).map((row) => row.title)).toEqual([
      "Bozza promemoria",
      "Uscita annullata",
    ]);
    expect(
      buildCampaignsExport(MESSAGES, {
        stato: "inviata",
        testo: "assemblea",
        dal: "2026-03-10",
        al: "2026-03-10",
      }).map((row) => row.title),
    ).toEqual(["Assemblea soci"]);
    expect(buildCampaignsExport(MESSAGES, { dal: "2026-02-30", al: "non-valida" })).toHaveLength(5);
  });

  it("scrive CSV e XLSX con le stesse righe", async () => {
    const rows = buildCampaignsExport(MESSAGES, { stato: "inviata" });
    const csv = toCsv(CAMPAIGN_COLUMNS, rows).split("\r\n");
    expect(csv[0]).toBe("Data;Titolo;Oggetto;Tipo;Canali;Stato;Inviate;Fallite;In coda;Aperture;Click");
    expect(csv[1]).toContain(";Assemblea soci;Convocazione assemblea;Informativa;email, inapp;Inviata;8;1;0;4;2");

    const buffer = await buildXlsxBuffer("Comunicazioni", CAMPAIGN_COLUMNS, rows);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const ws = wb.getWorksheet("Comunicazioni");
    expect(ws).toBeTruthy();
    expect(ws!.getRow(1).getCell(1).value).toBe("Data");
    expect(ws!.getRow(1).getCell(11).value).toBe("Click");
    expect(ws!.getRow(2).getCell(2).value).toBe("Assemblea soci");
    expect(ws!.getRow(2).getCell(7).value).toBe(8);
    expect(ws!.getRow(2).getCell(11).value).toBe(2);
  });

  it("registra l'elenco comunicazioni con permesso invio, nome file e link", () => {
    expect(EXPORT_LISTS.comunicazioni).toEqual({
      permission: "communications.send",
      filename: "comunicazioni",
      sheet: "Comunicazioni",
    });
    expect(exportUrl("comunicazioni", "csv", { stato: "inviata", testo: "assemblea" })).toBe(
      "/api/export/comunicazioni?formato=csv&stato=inviata&testo=assemblea",
    );
    expect(
      exportUrl("comunicazioni", "csv", { stato: "inviata", testo: "assemblea", dal: "2026-03-10", al: "2026-03-11" }),
    ).toBe("/api/export/comunicazioni?formato=csv&stato=inviata&testo=assemblea&dal=2026-03-10&al=2026-03-11");
    expect(exportUrl("comunicazioni", "xlsx", { stato: "", testo: "" })).toBe(
      "/api/export/comunicazioni?formato=xlsx",
    );
    expect(exportFilename("comunicazioni", "csv", "", "2026-12-28")).toBe("comunicazioni-2026-12-28.csv");
    expect(exportFilename("comunicazioni", "xlsx", "", "2026-12-28")).toBe("comunicazioni-2026-12-28.xlsx");
  });
});

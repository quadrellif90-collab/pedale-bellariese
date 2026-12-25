import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { EXPORT_LISTS, exportFilename, exportUrl, toCsv } from "../src/lib/exports";
import { AUDIT_COLUMNS, buildAuditExportRows, sortAuditEntries } from "../src/lib/audit-export";
import { buildXlsxBuffer } from "../src/lib/xlsx-export";

const ENTRIES = [
  {
    id: "a1",
    createdAt: "2026-12-25T09:30:00.000Z",
    actorName: "Filippo Quadrelli",
    action: "documento.download",
    entityType: "medical_certificate",
    entityId: "cert_1234567890abcdef",
    summary: "Download certificato di Mario Rossi",
  },
  {
    id: "a2",
    createdAt: "2026-12-24T18:45:00.000Z",
    actorName: "",
    action: "",
    entityType: "",
    entityId: "",
    summary: "",
  },
  {
    id: "a3",
    createdAt: "2026-12-23T08:00:00.000Z",
    actorName: "Webhook email",
    action: "email.evento",
    entityType: "message_delivery",
    entityId: "",
    summary: "Apertura registrata",
  },
];

describe("export registro attività", () => {
  it("definisce le colonne del registro", () => {
    expect(AUDIT_COLUMNS.map((column) => column.header)).toEqual([
      "Data e ora",
      "Operatore",
      "Azione",
      "Oggetto",
      "Dettaglio",
    ]);
  });

  it("ordina dalla più recente e compone righe e valori di riserva", () => {
    expect(sortAuditEntries(ENTRIES).map((entry) => entry.id)).toEqual(["a1", "a2", "a3"]);
    const rows = buildAuditExportRows(ENTRIES);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      actor: "Filippo Quadrelli",
      action: "documento.download",
      entity: "medical_certificate · cert_1234567890abcdef",
      detail: "Download certificato di Mario Rossi",
    });
    expect(String(rows[0].when)).toMatch(/25.*dic.*2026/);
    expect(String(rows[0].when)).toContain("10:30");
    expect(rows[1]).toMatchObject({ actor: "Sistema", action: "—", entity: "—", detail: "—" });
    expect(String(rows[1].when)).toMatch(/24.*dic.*2026/);
    expect(String(rows[1].when)).toContain("19:45");
    expect(rows[2]).toMatchObject({ actor: "Webhook email", entity: "message_delivery", detail: "Apertura registrata" });
    const [noDate] = buildAuditExportRows([{ id: "a4" }]);
    expect(noDate).toMatchObject({ when: "—", actor: "Sistema", action: "—", entity: "—", detail: "—" });
  });

  it("mantiene nel file tutte le righe caricate, anche oltre le 300 mostrate a schermo", () => {
    const many = Array.from({ length: 320 }, (_, index) => ({
      id: `e${index}`,
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
      actorName: "Operatore",
      action: "test",
      entityType: "entity",
      entityId: String(index),
      summary: `Voce ${index}`,
    }));
    const rows = buildAuditExportRows(many);
    expect(rows).toHaveLength(320);
    expect(rows[0].detail).toBe("Voce 319");
    expect(rows[319].detail).toBe("Voce 0");
  });

  it("scrive CSV e XLSX con le stesse righe", async () => {
    const rows = buildAuditExportRows(ENTRIES);
    const csv = toCsv(AUDIT_COLUMNS, rows).split("\r\n");
    expect(csv[0]).toBe("Data e ora;Operatore;Azione;Oggetto;Dettaglio");
    expect(csv[1]).toContain("Filippo Quadrelli;documento.download;medical_certificate · cert_1234567890abcdef;Download certificato di Mario Rossi");
    expect(csv[2]).toBe("24 dic 2026, 19:45;Sistema;—;—;—");

    const buffer = await buildXlsxBuffer("Registro attività", AUDIT_COLUMNS, rows);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const ws = wb.getWorksheet("Registro attività");
    expect(ws).toBeTruthy();
    expect(ws!.getRow(1).getCell(1).value).toBe("Data e ora");
    expect(ws!.getRow(2).getCell(2).value).toBe("Filippo Quadrelli");
    expect(ws!.getRow(2).getCell(3).value).toBe("documento.download");
    expect(ws!.getRow(4).getCell(5).value).toBe("Apertura registrata");
  });

  it("registra l'elenco audit con permesso audit.read, nome file e link", () => {
    expect(EXPORT_LISTS.audit).toEqual({ permission: "audit.read", filename: "registro-attivita", sheet: "Registro attività" });
    expect(exportUrl("audit", "csv")).toBe("/api/export/audit?formato=csv");
    expect(exportUrl("audit", "xlsx")).toBe("/api/export/audit?formato=xlsx");
    expect(exportFilename("audit", "csv", "", "2026-12-25")).toBe("registro-attivita-2026-12-25.csv");
    expect(exportFilename("audit", "xlsx", "", "2026-12-25")).toBe("registro-attivita-2026-12-25.xlsx");
  });
});

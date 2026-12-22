import { describe, expect, it } from "vitest";
import { buildImportTemplate, importMembersAndDocuments } from "../src/lib/import";

describe("import Excel/CSV senza xlsx", () => {
  it("genera template xlsx e lo rilegge in dry-run", async () => {
    const buf = await buildImportTemplate();
    expect(buf.length).toBeGreaterThan(1000);
    const res = await importMembersAndDocuments({
      fileBuffer: buf, fileName: "template.xlsx", dryRun: true, updateExisting: false,
      actor: { userId: "test", name: "Test" },
    });
    expect(res.totalRows).toBe(1);
  }, 30_000);
  it("legge CSV con punto e virgola", async () => {
    const csv = Buffer.from("nome;cognome;email\nMario;Rossi;mario@example.it\n");
    const res = await importMembersAndDocuments({
      fileBuffer: csv, fileName: "soci.csv", dryRun: true, updateExisting: false,
      actor: { userId: "test", name: "Test" },
    });
    expect(res.totalRows).toBe(1);
  }, 30_000);
});

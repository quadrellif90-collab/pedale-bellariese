import { describe, expect, it } from "vitest";
import { buildImportTemplate, importMembersAndDocuments } from "../src/lib/import";

describe("import Excel/CSV senza xlsx", () => {
  it("genera template xlsx e lo rilegge in dry-run", async () => {
    const buf = await buildImportTemplate();
    expect(buf.length).toBeGreaterThan(1000);
    const res = await importMembersAndDocuments({
      fileBuffer: buf, fileName: "template.xlsx", dryRun: true, updateExisting: false,
      existingMembers: [],
      actor: { userId: "test", name: "Test" },
    });
    expect(res.totalRows).toBe(1);
  }, 30_000);
  it("legge CSV con punto e virgola", async () => {
    const csv = Buffer.from("nome;cognome;email\nMario;Rossi;mario@example.it\n");
    const res = await importMembersAndDocuments({
      fileBuffer: csv, fileName: "soci.csv", dryRun: true, updateExisting: false,
      existingMembers: [],
      actor: { userId: "test", name: "Test" },
    });
    expect(res.totalRows).toBe(1);
  }, 30_000);
  it("riconosce un export Golee con tutore, tessera, gruppo e stagione", async () => {
    const csv = Buffer.from(
      "Nome atleta;Cognome atleta;Codice fiscale atleta;Data di nascita;Email atleta;Telefono atleta;Tutore;Scadenza certificato medico;Numero tessera;Gruppo atleta;Stagione\n" +
        "Mario;Rossi;RSSMRA85M01H294X;01/07/1985;mario@example.it;3331234567;Luisa Bianchi;12/01/2027;T-123;Juniores;2026/2027\n",
    );
    const res = await importMembersAndDocuments({
      fileBuffer: csv,
      fileName: "golee.csv",
      dryRun: true,
      updateExisting: false,
      preset: "auto",
      existingMembers: [],
      actor: { userId: "test", name: "Test" },
    });
    expect(res.preset).toBe("golee");
    expect(res.presetDetected).toBe(true);
    expect(res.validRows).toBe(1);
    expect(res.importedMembers).toBe(1);
    expect(res.mappedColumns.some((column) => column.field === "guardian_name")).toBe(true);
    expect(res.preview[0]).toMatchObject({
      guardianName: "Luisa Bianchi",
      cardNumber: "T-123",
      group: "Juniores",
      season: "2026/2027",
      certExpires: "2027-01-12",
    });
  }, 30_000);
});

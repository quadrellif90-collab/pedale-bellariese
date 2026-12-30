import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  SUPPLIER_IMPORT_DUPLICATE_NAME_WARNING,
  SUPPLIER_IMPORT_DUPLICATE_TAX_ID_WARNING,
  buildSupplierImportPreview,
  countSupplierImportDuplicates,
  mapSupplierImportHeaders,
  parseSupplierCsv,
  parseSupplierImportFile,
  validateSupplierImportDrafts,
  validateSupplierImportRow,
} from "../src/lib/supplier-import";

const HEADER = ["Ragione sociale", "Referente", "Email", "Telefono", "P.IVA/CF", "IBAN", "Note", "Attivo"].join(";");
const CSV_ROWS = [
  [
    "Ciclismo Store",
    "Mario Rossi",
    "info@ciclismostore.it",
    "333 1234567",
    "12345678901",
    "it60 x054 2811 1010 0000 0123 456",
    "Maglie e ricambi",
    "Sì",
  ],
  ["FCI", "Segreteria federale", "segreteria@fci.it", "", "IT01234567890", "", "", "No"],
  ["Fornitore Nuovo", "Anna Bianchi", "anna@fornitore.it", "0541 123456", "", "", "Note test", "Attivo"],
  ["", "Referente", "non-valida", "", "", "", "", "Sì"],
]
  .map((row) => row.join(";"))
  .join("\n");

const EXISTING = [
  { id: "s1", name: "ciclismo store ", taxId: "12345678901" },
  { id: "s2", name: "Altro Fornitore", taxId: "IT01234567890" },
];

describe("import fornitori: riconoscimento intestazioni", () => {
  it("riconosce le colonne standard e i sinonimi", () => {
    const mapped = mapSupplierImportHeaders([
      "Nome fornitore",
      "Referente fornitore",
      "E-mail",
      "Cellulare",
      "Partita IVA / CF",
      "Coordinate bancarie",
      "Annotazioni",
      "Stato",
      "Colonna extra",
    ]);
    expect(mapped.fields).toEqual({
      name: "Nome fornitore",
      contactName: "Referente fornitore",
      email: "E-mail",
      phone: "Cellulare",
      taxId: "Partita IVA / CF",
      iban: "Coordinate bancarie",
      notes: "Annotazioni",
      active: "Stato",
    });
    expect(mapped.mappedColumns.map((column) => column.field)).toEqual([
      "name",
      "contactName",
      "email",
      "phone",
      "taxId",
      "iban",
      "notes",
      "active",
    ]);
    expect(mapped.unmappedColumns).toEqual(["Colonna extra"]);
    expect(
      mapSupplierImportHeaders(["Ragione sociale", "Partita IVA", "Codice fiscale", "Attivo"]).fields,
    ).toEqual({ name: "Ragione sociale", taxId: "Partita IVA", active: "Attivo" });
  });
});

describe("import fornitori: parsing CSV e XLSX", () => {
  it("legge CSV con punto e virgola, virgole nelle virgolette e BOM", () => {
    const table = parseSupplierCsv(`\uFEFF${HEADER}\n${CSV_ROWS}\n`);
    expect(table.headers).toEqual(["Ragione sociale", "Referente", "Email", "Telefono", "P.IVA/CF", "IBAN", "Note", "Attivo"]);
    expect(table.rows).toHaveLength(4);
    expect(table.rows[0]).toMatchObject({
      row: 2,
      values: { "Ragione sociale": "Ciclismo Store", Attivo: "Sì" },
    });
    expect(table.rows[1].values.Attivo).toBe("No");
  });

  it("legge un XLSX con le colonne dei fornitori", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Fornitori");
    ws.addRow(["Ragione sociale", "Referente", "Email", "Telefono", "P.IVA/CF", "IBAN", "Note", "Attivo"]);
    ws.addRow(["Ciclismo Store", "Mario Rossi", "info@ciclismostore.it", "333 1234567", "12345678901", "IT60X0542811101000000123456", "", "No"]);
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    const table = await parseSupplierImportFile(buffer, "fornitori.xlsx");
    expect(table.rows).toHaveLength(1);
    const preview = buildSupplierImportPreview({ table, existingSuppliers: [], fileName: "fornitori.xlsx" });
    expect(preview.ok).toBe(true);
    expect(preview.validRows).toBe(1);
    expect(preview.rows[0]).toMatchObject({
      name: "Ciclismo Store",
      contactName: "Mario Rossi",
      email: "info@ciclismostore.it",
      phone: "333 1234567",
      taxId: "12345678901",
      iban: "IT60X0542811101000000123456",
      active: false,
    });
  }, 30_000);

  it("rifiuta estensioni non supportate e file XLSX non validi", async () => {
    await expect(parseSupplierImportFile(Buffer.from("x"), "fornitori.pdf")).rejects.toThrow("CSV o XLSX");
    await expect(parseSupplierImportFile(Buffer.from("non un excel"), "fornitori.xlsx")).rejects.toThrow(
      "non è un CSV o Excel valido",
    );
  });
});

describe("import fornitori: validazione righe", () => {
  it("valida e normalizza i campi del fornitore", () => {
    expect(
      validateSupplierImportRow({
        name: "  Ciclismo   Store ",
        contactName: " Mario Rossi ",
        email: " INFO@CiclismoStore.it ",
        phone: " 333 1234567 ",
        taxId: "it 01234567890",
        iban: "it60 x054 2811 1010 0000 0123 456",
        notes: " Maglie e ricambi ",
        active: "No",
      }),
    ).toEqual({
      ok: true,
      errors: [],
      warnings: [],
      draft: {
        name: "Ciclismo Store",
        contactName: "Mario Rossi",
        email: "info@ciclismostore.it",
        phone: "333 1234567",
        taxId: "IT01234567890",
        iban: "IT60X0542811101000000123456",
        notes: "Maglie e ricambi",
        active: false,
      },
    });
    expect(validateSupplierImportRow({ name: "FCI", active: "Attivo" }).draft?.active).toBe(true);
    expect(validateSupplierImportRow({ name: "FCI", active: "Sì" }).draft?.active).toBe(true);
    expect(validateSupplierImportRow({ name: "FCI", active: "0" }).draft?.active).toBe(false);
    expect(validateSupplierImportRow({ name: "FCI", active: "" }).draft?.active).toBe(true);
    expect(validateSupplierImportRow({ name: "FCI" }).draft?.active).toBe(true);
  });

  it("scarta righe con ragione sociale mancante, email non valida o Attivo non riconosciuto", () => {
    expect(validateSupplierImportRow({ name: "  " }).errors).toEqual(["Ragione sociale mancante"]);
    expect(validateSupplierImportRow({ name: "FCI", email: "non-valida" }).errors).toEqual([
      "Email non valida: non-valida",
    ]);
    expect(validateSupplierImportRow({ name: "FCI", active: "Forse" }).errors).toEqual([
      "Valore Attivo non riconosciuto: Forse",
    ]);
    expect(validateSupplierImportRow({}).errors).toContain("Ragione sociale mancante");
    expect(validateSupplierImportRow({ name: "FCI", email: "ok@fci.it" })).toMatchObject({ ok: true, errors: [] });
  });

  it("rivalida le righe confermate dall'anteprima", () => {
    const result = validateSupplierImportDrafts([
      { name: "FCI", contactName: "Segreteria", email: "segreteria@fci.it", phone: "", taxId: "", iban: "", notes: "", active: true },
      { name: "", email: "non-valida", active: "Forse", row: 7 },
    ]);
    expect(result.drafts).toHaveLength(1);
    expect(result.drafts[0]).toMatchObject({ name: "FCI", active: true });
    expect(result.discarded).toEqual([
      { row: 7, message: "Ragione sociale mancante; Email non valida: non-valida; Valore Attivo non riconosciuto: Forse" },
    ]);
    expect(validateSupplierImportDrafts([]).drafts).toEqual([]);
  });
});

describe("import fornitori: anteprima, avvisi, scarti e duplicati", () => {
  it("costruisce l'anteprima con righe valide, scarti e duplicati già presenti", () => {
    const table = parseSupplierCsv(`${HEADER}\n${CSV_ROWS}\n`);
    const preview = buildSupplierImportPreview({ table, existingSuppliers: EXISTING, fileName: "fornitori.csv" });
    expect(preview.ok).toBe(true);
    expect(preview.totalRows).toBe(4);
    expect(preview.validRows).toBe(3);
    expect(preview.discardedRows).toBe(1);
    expect(preview.duplicateRows).toBe(2);
    expect(preview.discarded).toEqual([
      { row: 5, message: "Ragione sociale mancante; Email non valida: non-valida" },
    ]);
    expect(preview.rows.map((row) => ({ row: row.row, name: row.name, active: row.active }))).toEqual([
      { row: 2, name: "Ciclismo Store", active: true },
      { row: 3, name: "FCI", active: false },
      { row: 4, name: "Fornitore Nuovo", active: true },
    ]);
    expect(preview.rows[0]).toMatchObject({ duplicate: true, taxId: "12345678901" });
    expect(preview.rows[0].warnings).toContain(SUPPLIER_IMPORT_DUPLICATE_NAME_WARNING);
    expect(preview.rows[0].warnings).toContain(SUPPLIER_IMPORT_DUPLICATE_TAX_ID_WARNING);
    expect(preview.rows[1]).toMatchObject({ duplicate: true, taxId: "IT01234567890" });
    expect(preview.rows[1].warnings).toEqual([SUPPLIER_IMPORT_DUPLICATE_TAX_ID_WARNING]);
    expect(preview.rows[2]).toMatchObject({ duplicate: false, warnings: [] });
    expect(preview.warnings).toHaveLength(3);
    expect(countSupplierImportDuplicates(preview.rows, EXISTING)).toBe(2);
  });

  it("segnala colonne non riconosciute, colonne mancanti e file vuoti", () => {
    const withExtra = parseSupplierCsv(
      ["Ragione sociale", "Email", "Extra"].join(";") + "\n" + ["FCI", "segreteria@fci.it", "valore"].join(";") + "\n",
    );
    const preview = buildSupplierImportPreview({ table: withExtra, existingSuppliers: [], fileName: "fornitori.csv" });
    expect(preview.ok).toBe(true);
    expect(preview.warnings).toEqual([{ row: 1, message: "Colonne non riconosciute: Extra" }]);
    expect(buildSupplierImportPreview({ table: withExtra, existingSuppliers: [] }).rows[0]).toMatchObject({
      name: "FCI",
      email: "segreteria@fci.it",
    });

    const missing = buildSupplierImportPreview({
      table: parseSupplierCsv("Referente;Email\nMario Rossi;mario@example.it\n"),
      fileName: "fornitori.csv",
    });
    expect(missing.ok).toBe(false);
    expect(missing.error).toContain("Ragione sociale");
    expect(buildSupplierImportPreview({ table: { headers: [], rows: [] } }).ok).toBe(false);
    expect(buildSupplierImportPreview({ table: parseSupplierCsv("Ragione sociale;Email\n") }).error).toBe(
      "Nessuna riga trovata nel foglio.",
    );
  });
});

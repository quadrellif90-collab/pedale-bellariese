import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import {
  EXPENSE_IMPORT_DUPLICATE_WARNING,
  buildExpenseImportPreview,
  countExpenseImportDuplicates,
  expenseImportDuplicateKey,
  mapExpenseImportHeaders,
  parseExpenseCsv,
  parseExpenseImportFile,
  validateExpenseImportDrafts,
  validateExpenseImportRow,
} from "../src/lib/expense-import";

const CSV_HEADER = "Data;Categoria;Descrizione;Fornitore;Importo;Metodo;Documento";
const CSV_ROWS = [
  "10/03/2026;Quota federale;Quota federale 2026;FCI;120,00;Bonifico;DOC-2026-01",
  "2026-02-01;materiale;\"Maglie, pantaloncini\";Ciclismo Store;45,50;carta;FT-450",
  "2026-02-20;Eventi;Ristori evento;Panificio Rossi;30;contanti;",
].join("\n");

const EXISTING = [
  {
    id: "x1",
    date: "2026-03-10",
    category: "quota_federale",
    description: "Quota federale 2026",
    supplier: "FCI",
    amountCents: 12000,
  },
];

describe("import spese: riconoscimento intestazioni", () => {
  it("riconosce le colonne standard e i sinonimi", () => {
    const mapped = mapExpenseImportHeaders([
      "Data spesa",
      "Voce",
      "Causale",
      "Beneficiario",
      "Importo €",
      "Metodo di pagamento",
      "Numero documento",
      "Colonna extra",
    ]);
    expect(mapped.fields).toEqual({
      date: "Data spesa",
      category: "Voce",
      description: "Causale",
      supplier: "Beneficiario",
      amount: "Importo €",
      method: "Metodo di pagamento",
      document: "Numero documento",
    });
    expect(mapped.mappedColumns.map((column) => column.field)).toEqual([
      "date",
      "category",
      "description",
      "supplier",
      "amount",
      "method",
      "document",
    ]);
    expect(mapped.unmappedColumns).toEqual(["Colonna extra"]);
    expect(mapExpenseImportHeaders(["Data", "Categoria", "Descrizione", "Importo"]).unmappedColumns).toEqual([]);
  });
});

describe("import spese: parsing CSV e XLSX", () => {
  it("legge CSV con punto e virgola, virgole nelle virgolette e BOM", () => {
    const table = parseExpenseCsv(`\uFEFF${CSV_HEADER}\n${CSV_ROWS}\n`);
    expect(table.headers).toEqual(["Data", "Categoria", "Descrizione", "Fornitore", "Importo", "Metodo", "Documento"]);
    expect(table.rows).toHaveLength(3);
    expect(table.rows[0]).toMatchObject({
      row: 2,
      values: { Data: "10/03/2026", Categoria: "Quota federale", Importo: "120,00", Metodo: "Bonifico" },
    });
    expect(table.rows[1].values.Descrizione).toBe("Maglie, pantaloncini");
  });

  it("legge CSV con virgola e salta le righe vuote", () => {
    const table = parseExpenseCsv("Data,Categoria,Descrizione,Importo\n\n2026-01-01,materiale,Test,10\n");
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0].values.Descrizione).toBe("Test");
  });

  it("legge un XLSX con date e importi numerici", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Spese");
    ws.addRow(["Data", "Categoria", "Descrizione", "Fornitore", "Importo", "Metodo", "Documento"]);
    ws.addRow(["10/03/2026", "Quota federale", "Quota federale 2026", "FCI", 120, "Bonifico", "DOC-1"]);
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    const table = await parseExpenseImportFile(buffer, "spese.xlsx");
    expect(table.rows).toHaveLength(1);
    const preview = buildExpenseImportPreview({ table, existingExpenses: [], fileName: "spese.xlsx" });
    expect(preview.ok).toBe(true);
    expect(preview.validRows).toBe(1);
    expect(preview.rows[0]).toMatchObject({
      date: "2026-03-10",
      category: "quota_federale",
      description: "Quota federale 2026",
      supplier: "FCI",
      amountCents: 12000,
      method: "bonifico",
      documentNumber: "DOC-1",
    });
  }, 30_000);

  it("rifiuta estensioni non supportate e file XLSX non validi", async () => {
    await expect(parseExpenseImportFile(Buffer.from("x"), "spese.pdf")).rejects.toThrow("CSV o XLSX");
    await expect(parseExpenseImportFile(Buffer.from("non un excel"), "spese.xlsx")).rejects.toThrow("non è un CSV o Excel valido");
  });
});

describe("import spese: validazione righe", () => {
  it("valida date, categorie, metodi e importi in euro", () => {
    expect(
      validateExpenseImportRow({
        date: "10/03/2026",
        category: "Quota federale",
        description: "Quota federale 2026",
        supplier: " FCI ",
        amount: "120,00",
        method: "Bonifico bancario",
        documentNumber: " DOC-1 ",
      }),
    ).toEqual({
      ok: true,
      errors: [],
      warnings: [],
      draft: {
        date: "2026-03-10",
        category: "quota_federale",
        description: "Quota federale 2026",
        supplier: "FCI",
        amountCents: 12000,
        method: "bonifico",
        documentNumber: "DOC-1",
      },
    });
    expect(
      validateExpenseImportRow({
        date: "2026-02-01",
        category: "materiale",
        description: "Maglie",
        amount: 45.5,
        method: "carta di credito",
      }),
    ).toMatchObject({
      ok: true,
      draft: { date: "2026-02-01", category: "materiale", amountCents: 4550, method: "carta", supplier: "" },
    });
    expect(
      validateExpenseImportRow({
        date: "2026-01-01",
        category: "eventi",
        description: "Senza metodo",
        amountCents: 500,
      }),
    ).toMatchObject({ ok: true, draft: { method: "altro", amountCents: 500 } });
  });

  it("scarta righe con data, categoria, descrizione, metodo o importo non validi", () => {
    expect(validateExpenseImportRow({ date: "31/02/2026", category: "materiale", description: "X", amount: "10" })).toMatchObject({
      ok: false,
      draft: null,
      errors: ["Data non valida: 31/02/2026"],
    });
    expect(validateExpenseImportRow({ date: "", category: "materiale", description: "X", amount: "10" }).errors).toContain(
      "Data mancante",
    );
    expect(validateExpenseImportRow({ date: "2026-01-01", category: "boh", description: "X", amount: "10" }).errors).toContain(
      "Categoria non riconosciuta: boh",
    );
    expect(validateExpenseImportRow({ date: "2026-01-01", category: "materiale", description: "  ", amount: "10" }).errors).toContain(
      "Descrizione mancante",
    );
    expect(
      validateExpenseImportRow({ date: "2026-01-01", category: "materiale", description: "X", amount: "10", method: "baratto" })
        .errors,
    ).toContain("Metodo di pagamento non riconosciuto: baratto");
    expect(validateExpenseImportRow({ date: "2026-01-01", category: "materiale", description: "X", amount: "0" }).errors).toContain(
      "Importo non valido: 0",
    );
    expect(validateExpenseImportRow({ date: "2026-01-01", category: "materiale", description: "X", amount: "-5" }).errors).toContain(
      "Importo non valido: -5",
    );
    expect(validateExpenseImportRow({ date: "2026-01-01", category: "materiale", description: "X", amount: "abc" }).errors).toContain(
      "Importo non valido: abc",
    );
    expect(validateExpenseImportRow({ date: "2026-01-01", category: "materiale", description: "X" }).errors).toContain(
      "Importo mancante",
    );
  });

  it("rivalida le righe confermate dall'anteprima", () => {
    const result = validateExpenseImportDrafts([
      { date: "2026-03-10", category: "quota_federale", description: "Quota", supplier: "FCI", amountCents: 12000, method: "bonifico", documentNumber: "" },
      { date: "non valida", category: "materiale", description: "", amountCents: 0, method: "bonifico", row: 5 },
    ]);
    expect(result.drafts).toHaveLength(1);
    expect(result.discarded).toEqual([
      { row: 5, message: "Data non valida: non valida; Descrizione mancante; Importo non valido: 0" },
    ]);
    expect(validateExpenseImportDrafts([]).drafts).toEqual([]);
  });
});

describe("import spese: anteprima, avvisi, scarti e duplicati", () => {
  it("costruisce l'anteprima con conteggi, righe valide e scarti", () => {
    const table = parseExpenseCsv(
      `${CSV_HEADER}\n${CSV_ROWS}\n2026-04-01;boh;Riga rotta;Fornitore;10;bonifico;\n`,
    );
    const preview = buildExpenseImportPreview({ table, existingExpenses: [], fileName: "spese.csv" });
    expect(preview.ok).toBe(true);
    expect(preview.totalRows).toBe(4);
    expect(preview.validRows).toBe(3);
    expect(preview.discardedRows).toBe(1);
    expect(preview.duplicateRows).toBe(0);
    expect(preview.totalCents).toBe(12000 + 4550 + 3000);
    expect(preview.warnings).toEqual([]);
    expect(preview.discarded).toEqual([{ row: 5, message: "Categoria non riconosciuta: boh" }]);
    expect(preview.rows.map((row) => ({ row: row.row, date: row.date, amountCents: row.amountCents }))).toEqual([
      { row: 2, date: "2026-03-10", amountCents: 12000 },
      { row: 3, date: "2026-02-01", amountCents: 4550 },
      { row: 4, date: "2026-02-20", amountCents: 3000 },
    ]);
  });

  it("segnala come possibili duplicati le righe già presenti senza escluderle", () => {
    const table = parseExpenseCsv(`${CSV_HEADER}\n${CSV_ROWS}\n`);
    const preview = buildExpenseImportPreview({ table, existingExpenses: EXISTING, fileName: "spese.csv" });
    expect(preview.ok).toBe(true);
    expect(preview.validRows).toBe(3);
    expect(preview.duplicateRows).toBe(1);
    expect(preview.rows[0]).toMatchObject({ row: 2, duplicate: true });
    expect(preview.rows[0].warnings).toContain(EXPENSE_IMPORT_DUPLICATE_WARNING);
    expect(preview.rows[1]).toMatchObject({ row: 3, duplicate: false, warnings: [] });
    expect(preview.warnings).toEqual([{ row: 2, message: EXPENSE_IMPORT_DUPLICATE_WARNING }]);
    expect(
      expenseImportDuplicateKey({ date: "2026-03-10", amountCents: 12000, description: "  quota   federale 2026 ", supplier: "fci" }),
    ).toBe(expenseImportDuplicateKey({ date: "2026-03-10", amountCents: 12000, description: "Quota federale 2026", supplier: "FCI" }));
    expect(countExpenseImportDuplicates([{ date: "2026-03-10", category: "quota_federale", description: "Quota federale 2026", supplier: "FCI", amountCents: 12000, method: "bonifico", documentNumber: "" }], EXISTING)).toBe(1);
  });

  it("segnala le colonne non riconosciute e i file mancanti di colonne obbligatorie", () => {
    const table = parseExpenseCsv(
      "Data;Categoria;Descrizione;Importo;Extra\n2026-01-01;materiale;Test;10;valore\n",
    );
    const preview = buildExpenseImportPreview({ table, existingExpenses: [], fileName: "spese.csv" });
    expect(preview.ok).toBe(true);
    expect(preview.warnings).toEqual([{ row: 1, message: "Colonne non riconosciute: Extra" }]);
    const missing = buildExpenseImportPreview({
      table: parseExpenseCsv("Data;Descrizione\n2026-01-01;Test\n"),
      fileName: "spese.csv",
    });
    expect(missing.ok).toBe(false);
    expect(missing.error).toContain("Categoria");
    expect(missing.error).toContain("Importo");
    expect(buildExpenseImportPreview({ table: { headers: [], rows: [] } }).ok).toBe(false);
    expect(buildExpenseImportPreview({ table: parseExpenseCsv("Data;Categoria;Descrizione;Importo\n") }).error).toBe(
      "Nessuna riga trovata nel foglio.",
    );
  });
});

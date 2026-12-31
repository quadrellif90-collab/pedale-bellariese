import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  MEMBERSHIP_IMPORT_DUPLICATE_WARNING,
  buildMembershipImportPreview,
  countMembershipImportDuplicates,
  mapMembershipImportHeaders,
  membershipImportDuplicateKey,
  parseMembershipCsv,
  parseMembershipImportFile,
  validateMembershipImportDrafts,
  validateMembershipImportRow,
} from "../src/lib/membership-import";

const MEMBERS = [
  { id: "m1", firstName: "Mario", lastName: "Rossi", fiscalCode: "RSSMRA85M01H294X", email: "mario@example.it" },
  { id: "m2", firstName: "Lucia", lastName: "Bianchi", email: "LUCIA@example.it" },
  { id: "m3", firstName: "Paolo", lastName: "Verdi", fiscalCode: "VRDPLA90A01H501Z" },
];

const HEADER = "Stagione;Socio;Tipo di tesseramento;Numero tessera;Quota;Stato pagamento;Note";
const CSV_ROWS = [
  "2026;RSSMRA85M01H294X;Ordinario;TESS-001;\"120,00\";Pagato;Quota 2026",
  "2026;lucia@example.it;Sostenitore;TESS-002;80;Da pagare;",
  "2025;VRDPLA90A01H501Z;Juniores;;0;Esente;Capo squadra",
  "2026;non-trovato@example.it;Ordinario;;50;Pagato;",
  "abc;RSSMRA85M01H294X;Ordinario;;50;Pagato;",
].join("\n");

const EXISTING = [
  { id: "ms1", memberId: "m1", seasonYear: 2026 },
  { id: "ms2", memberId: "m3", seasonYear: "2025" },
];

describe("import tesseramenti: riconoscimento intestazioni", () => {
  it("riconosce le colonne standard e i sinonimi", () => {
    const mapped = mapMembershipImportHeaders([
      "Anno sportivo",
      "Codice fiscale",
      "Tipologia",
      "Tessera",
      "Importo quota",
      "Stato quota",
      "Annotazioni",
      "Colonna extra",
    ]);
    expect(mapped.fields).toEqual({
      season: "Anno sportivo",
      member: "Codice fiscale",
      type: "Tipologia",
      cardNumber: "Tessera",
      fee: "Importo quota",
      paymentStatus: "Stato quota",
      notes: "Annotazioni",
    });
    expect(mapped.mappedColumns.map((column) => column.field)).toEqual([
      "season",
      "member",
      "type",
      "cardNumber",
      "fee",
      "paymentStatus",
      "notes",
    ]);
    expect(mapped.unmappedColumns).toEqual(["Colonna extra"]);
    expect(mapMembershipImportHeaders(["Anno", "Email", "Tipo", "Quota", "Pagamento"]).fields).toEqual({
      season: "Anno",
      member: "Email",
      type: "Tipo",
      fee: "Quota",
      paymentStatus: "Pagamento",
    });
    expect(
      mapMembershipImportHeaders(["Stagione", "CF/Email", "Numero tessera", "Stato pagamento"]).unmappedColumns,
    ).toEqual([]);
  });
});

describe("import tesseramenti: parsing CSV e XLSX", () => {
  it("legge CSV con punto e virgola, virgolette e BOM", () => {
    const table = parseMembershipCsv(`\uFEFF${HEADER}\n${CSV_ROWS}\n`);
    expect(table.headers).toEqual([
      "Stagione",
      "Socio",
      "Tipo di tesseramento",
      "Numero tessera",
      "Quota",
      "Stato pagamento",
      "Note",
    ]);
    expect(table.rows).toHaveLength(5);
    expect(table.rows[0]).toMatchObject({
      row: 2,
      values: { Stagione: "2026", Socio: "RSSMRA85M01H294X", Quota: "120,00", "Stato pagamento": "Pagato" },
    });
    expect(table.rows[2].values.Note).toBe("Capo squadra");
  });

  it("legge CSV con virgola, virgolette e righe vuote", () => {
    const table = parseMembershipCsv(
      'Stagione,Socio,Quota,Stato pagamento,Note\n\n2026,mario@example.it,10,Pagato,"Nota, con virgola"\n',
    );
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0].values.Note).toBe("Nota, con virgola");
  });

  it("legge un XLSX con stagione e quota numeriche", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Tesseramenti");
    ws.addRow(["Stagione", "Socio", "Tipo di tesseramento", "Numero tessera", "Quota", "Stato pagamento", "Note"]);
    ws.addRow([2026, "VRDPLA90A01H501Z", "Ordinario", "TESS-010", 120, "Pagato", "Import test"]);
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    const table = await parseMembershipImportFile(buffer, "tesseramenti.xlsx");
    expect(table.rows).toHaveLength(1);
    const preview = buildMembershipImportPreview({ table, existingMemberships: [], members: MEMBERS, fileName: "tesseramenti.xlsx" });
    expect(preview.ok).toBe(true);
    expect(preview.validRows).toBe(1);
    expect(preview.rows[0]).toMatchObject({
      memberId: "m3",
      memberName: "Paolo Verdi",
      seasonYear: 2026,
      membershipTypeName: "Ordinario",
      cardNumber: "TESS-010",
      feeCents: 12000,
      paymentStatus: "pagato",
      notes: "Import test",
    });
  }, 30_000);

  it("rifiuta estensioni non supportate e file XLSX non validi", async () => {
    await expect(parseMembershipImportFile(Buffer.from("x"), "tesseramenti.pdf")).rejects.toThrow("CSV o XLSX");
    await expect(parseMembershipImportFile(Buffer.from("non un excel"), "tesseramenti.xlsx")).rejects.toThrow(
      "non è un CSV o Excel valido",
    );
  });
});

describe("import tesseramenti: validazione righe", () => {
  it("abbina il socio per codice fiscale ed email e normalizza i campi", () => {
    expect(
      validateMembershipImportRow(
        {
          season: "2026",
          member: " rssmra85m01h294x ",
          type: " Ordinario ",
          cardNumber: " TESS-001 ",
          fee: "120,00",
          paymentStatus: "Pagato",
          notes: " Quota 2026 ",
        },
        MEMBERS,
      ),
    ).toEqual({
      ok: true,
      errors: [],
      warnings: [],
      draft: {
        memberId: "m1",
        memberName: "Mario Rossi",
        memberReference: "rssmra85m01h294x",
        seasonYear: 2026,
        membershipTypeName: "Ordinario",
        cardNumber: "TESS-001",
        feeCents: 12000,
        paymentStatus: "pagato",
        notes: "Quota 2026",
      },
    });
    const byEmail = validateMembershipImportRow(
      { season: 2026, member: "lucia@example.it", type: "Sostenitore", fee: 80, paymentStatus: "Da pagare" },
      MEMBERS,
    );
    expect(byEmail.ok).toBe(true);
    expect(byEmail.draft).toMatchObject({
      memberId: "m2",
      memberName: "Lucia Bianchi",
      feeCents: 8000,
      paymentStatus: "da_pagare",
    });
  });

  it("riconosce gli stati pagamento anche con sinonimi", () => {
    const base = { season: "2026", member: "RSSMRA85M01H294X", type: "Ordinario", fee: "50" };
    expect(validateMembershipImportRow({ ...base, paymentStatus: "Non pagato" }, MEMBERS).draft?.paymentStatus).toBe(
      "da_pagare",
    );
    expect(validateMembershipImportRow({ ...base, paymentStatus: "Sì" }, MEMBERS).draft?.paymentStatus).toBe("pagato");
    expect(validateMembershipImportRow({ ...base, paymentStatus: "Acconto" }, MEMBERS).draft?.paymentStatus).toBe(
      "parziale",
    );
    expect(validateMembershipImportRow({ ...base, paymentStatus: "Gratuito" }, MEMBERS).draft?.paymentStatus).toBe(
      "esente",
    );
    expect(validateMembershipImportRow({ ...base, paymentStatus: "Rimborsata" }, MEMBERS).draft?.paymentStatus).toBe(
      "rimborsato",
    );
  });

  it("imposta i valori predefiniti con avviso quando tipo o stato pagamento mancano", () => {
    const result = validateMembershipImportRow(
      { season: "2026", member: "RSSMRA85M01H294X", fee: "0", paymentStatus: "" },
      MEMBERS,
    );
    expect(result.ok).toBe(true);
    expect(result.draft).toMatchObject({ membershipTypeName: "Ordinario", paymentStatus: "da_pagare", feeCents: 0 });
    expect(result.warnings).toEqual([
      "Stato pagamento mancante: impostato Da pagare",
      "Tipo di tesseramento mancante: impostato Ordinario",
    ]);
  });

  it("scarta righe con stagione, socio, quota o stato pagamento non validi", () => {
    expect(
      validateMembershipImportRow({ season: "20x6", member: "RSSMRA85M01H294X", fee: "10", paymentStatus: "Pagato" }, MEMBERS).errors,
    ).toEqual(["Stagione non valida: 20x6"]);
    expect(
      validateMembershipImportRow({ season: "", member: "RSSMRA85M01H294X", fee: "10", paymentStatus: "Pagato" }, MEMBERS).errors,
    ).toContain("Stagione mancante");
    expect(
      validateMembershipImportRow({ season: "2026", member: "", fee: "10", paymentStatus: "Pagato" }, MEMBERS).errors,
    ).toContain("Socio mancante");
    expect(
      validateMembershipImportRow({ season: "2026", member: "XXXXXX00A00A000X", fee: "10", paymentStatus: "Pagato" }, MEMBERS).errors,
    ).toEqual(["Socio non trovato per codice fiscale: XXXXXX00A00A000X"]);
    expect(
      validateMembershipImportRow({ season: "2026", member: "nessuno@example.it", fee: "10", paymentStatus: "Pagato" }, MEMBERS).errors,
    ).toEqual(["Socio non trovato per email: nessuno@example.it"]);
    expect(
      validateMembershipImportRow({ season: "2026", member: "non-valida", fee: "10", paymentStatus: "Pagato" }, MEMBERS).errors,
    ).toEqual(["Socio non trovato per codice fiscale: non-valida"]);
    expect(
      validateMembershipImportRow({ season: "2026", member: "non-valida@", fee: "10", paymentStatus: "Pagato" }, MEMBERS).errors,
    ).toEqual(["Email non valida: non-valida@"]);
    expect(
      validateMembershipImportRow({ season: "2026", member: "RSSMRA85M01H294X", fee: "", paymentStatus: "Pagato" }, MEMBERS).errors,
    ).toEqual(["Quota mancante"]);
    expect(
      validateMembershipImportRow({ season: "2026", member: "RSSMRA85M01H294X", fee: "abc", paymentStatus: "Pagato" }, MEMBERS).errors,
    ).toEqual(["Quota non valida: abc"]);
    expect(
      validateMembershipImportRow({ season: "2026", member: "RSSMRA85M01H294X", fee: "-5", paymentStatus: "Pagato" }, MEMBERS).errors,
    ).toEqual(["Quota non valida: -5"]);
    expect(
      validateMembershipImportRow({ season: "2026", member: "RSSMRA85M01H294X", fee: "10", paymentStatus: "Forse" }, MEMBERS).errors,
    ).toEqual(["Stato pagamento non riconosciuto: Forse"]);
  });

  it("rivalida le righe confermate dall'anteprima", () => {
    const result = validateMembershipImportDrafts(
      [
        {
          memberReference: "RSSMRA85M01H294X",
          seasonYear: 2026,
          membershipTypeName: "Ordinario",
          cardNumber: "TESS-001",
          feeCents: 12000,
          paymentStatus: "pagato",
          notes: "",
        },
        { memberReference: "nessuno@example.it", seasonYear: 2026, feeCents: 5000, paymentStatus: "pagato", row: 7 },
      ],
      MEMBERS,
    );
    expect(result.drafts).toHaveLength(1);
    expect(result.drafts[0]).toMatchObject({ memberId: "m1", seasonYear: 2026, feeCents: 12000 });
    expect(result.discarded).toEqual([{ row: 7, message: "Socio non trovato per email: nessuno@example.it" }]);
    expect(validateMembershipImportDrafts([], MEMBERS).drafts).toEqual([]);
  });
});

describe("import tesseramenti: anteprima, avvisi, scarti e duplicati", () => {
  it("costruisce l'anteprima con righe valide, scarti e duplicati già presenti", () => {
    const table = parseMembershipCsv(`${HEADER}\n${CSV_ROWS}\n`);
    const preview = buildMembershipImportPreview({
      table,
      existingMemberships: EXISTING,
      members: MEMBERS,
      fileName: "tesseramenti.csv",
    });
    expect(preview.ok).toBe(true);
    expect(preview.totalRows).toBe(5);
    expect(preview.validRows).toBe(3);
    expect(preview.discardedRows).toBe(2);
    expect(preview.duplicateRows).toBe(2);
    expect(preview.totalCents).toBe(20000);
    expect(preview.discarded).toEqual([
      { row: 5, message: "Socio non trovato per email: non-trovato@example.it" },
      { row: 6, message: "Stagione non valida: abc" },
    ]);
    expect(preview.rows.map((row) => ({ row: row.row, memberId: row.memberId, duplicate: row.duplicate }))).toEqual([
      { row: 2, memberId: "m1", duplicate: true },
      { row: 3, memberId: "m2", duplicate: false },
      { row: 4, memberId: "m3", duplicate: true },
    ]);
    expect(preview.rows[0].warnings).toContain(MEMBERSHIP_IMPORT_DUPLICATE_WARNING);
    expect(preview.rows[1].warnings).toEqual([]);
    expect(preview.warnings.filter((issue) => issue.message === MEMBERSHIP_IMPORT_DUPLICATE_WARNING).map((issue) => issue.row)).toEqual([
      2, 4,
    ]);
  });

  it("segnala le colonne non riconosciute come avviso", () => {
    const table = parseMembershipCsv("Stagione;Socio;Tipo;Quota;Stato pagamento;Extra\n2026;RSSMRA85M01H294X;Ordinario;10;Pagato;x\n");
    const preview = buildMembershipImportPreview({ table, existingMemberships: [], members: MEMBERS, fileName: "t.csv" });
    expect(preview.ok).toBe(true);
    expect(preview.warnings).toEqual([{ row: 1, message: "Colonne non riconosciute: Extra" }]);
    expect(preview.discardedRows).toBe(0);
    expect(preview.unmappedColumns).toEqual(["Extra"]);
  });

  it("conta i duplicati per socio e stagione e normalizza la chiave", () => {
    expect(membershipImportDuplicateKey({ memberId: " m1 ", seasonYear: "2026" })).toBe("m1|2026");
    expect(membershipImportDuplicateKey({ memberId: "m1", seasonYear: "20x6" })).toBe("");
    expect(membershipImportDuplicateKey({})).toBe("");
    const draft = {
      memberId: "m1",
      memberName: "Mario Rossi",
      memberReference: "RSSMRA85M01H294X",
      seasonYear: 2026,
      membershipTypeName: "Ordinario",
      cardNumber: "",
      feeCents: 1000,
      paymentStatus: "da_pagare" as const,
      notes: "",
    };
    expect(countMembershipImportDuplicates([draft], EXISTING)).toBe(1);
    expect(countMembershipImportDuplicates([{ ...draft, seasonYear: 2027 }], EXISTING)).toBe(0);
  });

  it("segnala le colonne obbligatorie mancanti e i file vuoti", () => {
    const missing = buildMembershipImportPreview({
      table: parseMembershipCsv("Stagione;Socio;Tipo\n2026;RSSMRA85M01H294X;Ordinario\n"),
      existingMemberships: [],
      members: MEMBERS,
    });
    expect(missing.ok).toBe(false);
    expect(missing.error).toContain("Colonne mancanti: Quota, Stato pagamento");
    expect(missing.error).toContain("Stagione, Socio, Quota e Stato pagamento");
    expect(buildMembershipImportPreview({ table: { headers: [], rows: [] } }).ok).toBe(false);
    expect(buildMembershipImportPreview({ table: parseMembershipCsv("Stagione;Socio;Quota;Stato pagamento\n") }).error).toBe(
      "Nessuna riga trovata nel foglio.",
    );
  });
});

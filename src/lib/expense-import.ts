/**
 * Importazione delle spese da file CSV o XLSX: lettura del foglio,
 * riconoscimento delle intestazioni (anche con sinonimi), validazione di date,
 * categorie, descrizioni, fornitori, importi in euro, metodi e documenti,
 * anteprima con avvisi, scarti e possibili duplicati rispetto alle spese già
 * registrate. Funzioni pure senza accesso a Firestore, coperte dai test.
 */

import ExcelJS from "exceljs";
import { EXPENSE_PAYMENT_METHODS, normalizeExpenseCategory, type ExpenseCategory } from "./expenses";
import { normalizeKey, parseDateFlexible, parseEuroToCents } from "./utils";

export const EXPENSE_IMPORT_MAX_BYTES = 15 * 1024 * 1024;
export const EXPENSE_IMPORT_MAX_ROWS = 1000;

export const EXPENSE_IMPORT_FIELDS = [
  "date",
  "category",
  "description",
  "supplier",
  "amount",
  "method",
  "document",
] as const;

export type ExpenseImportField = (typeof EXPENSE_IMPORT_FIELDS)[number];

export const EXPENSE_IMPORT_FIELD_LABELS: Record<ExpenseImportField, string> = {
  date: "Data",
  category: "Categoria",
  description: "Descrizione",
  supplier: "Fornitore",
  amount: "Importo",
  method: "Metodo",
  document: "Documento",
};

export const EXPENSE_IMPORT_SYNONYMS: Record<ExpenseImportField, string[]> = {
  date: ["data", "data_spesa", "data_documento", "data_registrazione", "data_pagamento", "date"],
  category: ["categoria", "categoria_spesa", "tipo_spesa", "tipo", "voce", "category"],
  description: ["descrizione", "descrizione_spesa", "causale", "oggetto", "dettaglio", "description"],
  supplier: ["fornitore", "fornitore_spesa", "nome_fornitore", "ragione_sociale", "beneficiario", "supplier"],
  amount: ["importo", "importo_spesa", "importo_euro", "importo_eur", "importo_totale", "totale", "euro", "amount"],
  method: ["metodo", "metodo_pagamento", "metodo_di_pagamento", "modalita_pagamento", "pagamento", "mezzo", "method"],
  document: [
    "documento",
    "numero_documento",
    "num_documento",
    "n_documento",
    "documento_numero",
    "riferimento",
    "document",
    "document_number",
  ],
};

export const EXPENSE_IMPORT_DUPLICATE_WARNING =
  "Possibile duplicato: esiste già una spesa con stessa data, importo, descrizione e fornitore";

export type ExpenseImportRawRow = {
  row: number;
  values: Record<string, any>;
};

export type ExpenseImportTable = {
  headers: string[];
  rows: ExpenseImportRawRow[];
};

export type ExpenseImportDraft = {
  date: string;
  category: ExpenseCategory;
  description: string;
  supplier: string;
  amountCents: number;
  method: string;
  documentNumber: string;
};

export type ExpenseImportRow = ExpenseImportDraft & {
  row: number;
  duplicate: boolean;
  warnings: string[];
};

export type ExpenseImportIssue = {
  row: number;
  message: string;
};

export type ExpenseImportMappedColumn = {
  field: ExpenseImportField;
  label: string;
  header: string;
};

export type ExpenseImportPreview = {
  ok: boolean;
  error?: string;
  fileName: string;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  discardedRows: number;
  totalCents: number;
  warnings: ExpenseImportIssue[];
  discarded: ExpenseImportIssue[];
  rows: ExpenseImportRow[];
  mappedColumns: ExpenseImportMappedColumn[];
  unmappedColumns: string[];
};

/** Anteprima vuota (usata anche per restituire un errore leggibile al modulo). */
export function emptyExpenseImportPreview(fileName = "", error = ""): ExpenseImportPreview {
  const preview: ExpenseImportPreview = {
    ok: !error,
    fileName,
    totalRows: 0,
    validRows: 0,
    duplicateRows: 0,
    discardedRows: 0,
    totalCents: 0,
    warnings: [],
    discarded: [],
    rows: [],
    mappedColumns: [],
    unmappedColumns: [],
  };
  if (error) preview.error = error;
  return preview;
}

function rawText(value: any): string {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    return parseDateFlexible(value);
  }
  return String(value ?? "").trim();
}

function cleanImportDate(value: any): string {
  const ymd = parseDateFlexible(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return "";
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "";
  return ymd;
}

function normalizeImportMethod(value: any): string {
  const raw = rawText(value);
  if (!raw) return "";
  const key = normalizeKey(raw);
  if ((EXPENSE_PAYMENT_METHODS as readonly string[]).includes(key)) return key;
  const aliases: Record<string, string> = {
    contante: "contanti",
    contanti_cassa: "contanti",
    bonifico_bancario: "bonifico",
    bonifico_sepa: "bonifico",
    carta_di_credito: "carta",
    carta_di_debito: "carta",
    bancomat: "pos",
    assegno_bancario: "assegno",
    altro_metodo: "altro",
  };
  return aliases[key] || "";
}

function parseImportAmount(source: any): number {
  const centsRaw = source?.amountCents;
  const amountRaw = source?.amount;
  if (centsRaw !== undefined && centsRaw !== null && centsRaw !== "" && (amountRaw === undefined || amountRaw === null || amountRaw === "")) {
    const value = Number(centsRaw);
    return Number.isFinite(value) ? Math.round(value) : NaN;
  }
  if (amountRaw === undefined || amountRaw === null || String(amountRaw).trim() === "") return 0;
  return parseEuroToCents(amountRaw);
}

/**
 * Valida una riga di spesa (da foglio o dall'anteprima confermata):
 * data valida, categoria e metodo riconosciuti, descrizione obbligatoria,
 * importo in euro maggiore di zero, fornitore e documento facoltativi.
 */
export function validateExpenseImportRow(input: any = {}): {
  ok: boolean;
  errors: string[];
  warnings: string[];
  draft: ExpenseImportDraft | null;
} {
  const source = input && typeof input === "object" ? input : {};
  const errors: string[] = [];
  const warnings: string[] = [];
  const rawDate = source.date;
  const date = cleanImportDate(rawDate);
  if (!date) {
    const dateText = rawText(rawDate);
    errors.push(dateText ? `Data non valida: ${dateText}` : "Data mancante");
  }
  const rawCategory = rawText(source.category);
  const category = normalizeExpenseCategory(source.category);
  if (!category) {
    errors.push(rawCategory ? `Categoria non riconosciuta: ${rawCategory}` : "Categoria mancante");
  }
  const description = rawText(source.description);
  if (!description) errors.push("Descrizione mancante");
  const supplier = rawText(source.supplier);
  const rawMethod = rawText(source.method);
  const method = normalizeImportMethod(source.method);
  if (rawMethod && !method) errors.push(`Metodo di pagamento non riconosciuto: ${rawMethod}`);
  const amountCents = parseImportAmount(source);
  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    const amountText = rawText(source.amount ?? source.amountCents);
    errors.push(amountText ? `Importo non valido: ${amountText}` : "Importo mancante");
  }
  const documentNumber = rawText(source.documentNumber ?? source.document);
  if (errors.length || !date || !category || !description || !Number.isFinite(amountCents) || amountCents <= 0) {
    return { ok: false, errors, warnings, draft: null };
  }
  return {
    ok: true,
    errors,
    warnings,
    draft: {
      date,
      category,
      description,
      supplier,
      amountCents,
      method: method || "altro",
      documentNumber,
    },
  };
}

/** Rivalida le righe confermate dall'anteprima e scarta quelle non valide. */
export function validateExpenseImportDrafts(input: any[] = []): {
  drafts: ExpenseImportDraft[];
  discarded: ExpenseImportIssue[];
} {
  const drafts: ExpenseImportDraft[] = [];
  const discarded: ExpenseImportIssue[] = [];
  (Array.isArray(input) ? input : []).forEach((item, index) => {
    const rowNumber = Number(item?.row) || index + 2;
    const validation = validateExpenseImportRow(item);
    if (validation.draft) drafts.push(validation.draft);
    else discarded.push({ row: rowNumber, message: validation.errors.join("; ") || "Riga non valida" });
  });
  return { drafts, discarded };
}

function compareText(value: any): string {
  return String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

/** Chiave di confronto per possibili duplicati: data, importo, descrizione e fornitore. */
export function expenseImportDuplicateKey(input: {
  date?: any;
  amountCents?: any;
  description?: any;
  supplier?: any;
} = {}): string {
  const date = String(input?.date ?? "").trim().slice(0, 10);
  const value = Number(input?.amountCents ?? 0);
  const amount = Number.isFinite(value) ? Math.round(value) : 0;
  return [date, amount, compareText(input?.description), compareText(input?.supplier)].join("|");
}

function existingExpenseKeys(existingExpenses: any[] = []): Set<string> {
  const keys = new Set<string>();
  for (const expense of existingExpenses || []) {
    if (!expense) continue;
    const date = String(expense.date ?? "").trim().slice(0, 10);
    if (!date) continue;
    const amount = Number(expense.amountCents ?? expense.amount_cents ?? 0);
    keys.add(
      expenseImportDuplicateKey({
        date,
        amountCents: amount,
        description: expense.description,
        supplier: expense.supplier,
      }),
    );
  }
  return keys;
}

/** Conta quante righe confermate corrispondono a spese già presenti. */
export function countExpenseImportDuplicates(drafts: ExpenseImportDraft[] = [], existingExpenses: any[] = []): number {
  const keys = existingExpenseKeys(existingExpenses);
  return (drafts || []).filter((draft) =>
    keys.has(
      expenseImportDuplicateKey({
        date: draft.date,
        amountCents: draft.amountCents,
        description: draft.description,
        supplier: draft.supplier,
      }),
    ),
  ).length;
}

/** Associa le intestazioni del file ai campi della spesa, anche con sinonimi. */
export function mapExpenseImportHeaders(headers: string[] = []): {
  fields: Partial<Record<ExpenseImportField, string>>;
  mappedColumns: ExpenseImportMappedColumn[];
  unmappedColumns: string[];
} {
  const fields: Partial<Record<ExpenseImportField, string>> = {};
  const mappedColumns: ExpenseImportMappedColumn[] = [];
  const unmappedColumns: string[] = [];
  for (const rawHeader of headers || []) {
    const header = String(rawHeader ?? "").trim();
    if (!header) continue;
    const norm = normalizeKey(header);
    const matched = EXPENSE_IMPORT_FIELDS.find(
      (field) => !fields[field] && (norm === field || EXPENSE_IMPORT_SYNONYMS[field].includes(norm)),
    );
    if (matched) {
      fields[matched] = header;
      mappedColumns.push({ field: matched, label: EXPENSE_IMPORT_FIELD_LABELS[matched], header });
    } else {
      unmappedColumns.push(header);
    }
  }
  return { fields, mappedColumns, unmappedColumns };
}

function detectCsvDelimiter(firstLine: string): string {
  if (firstLine.includes("\t") && !firstLine.includes(",") && !firstLine.includes(";")) return "\t";
  if (firstLine.includes(";") && !firstLine.includes(",")) return ";";
  return ",";
}

/** Legge un CSV (separatore virgola, punto e virgola o tabulazione, con virgolette) in righe e intestazioni. */
export function parseExpenseCsv(content: string): ExpenseImportTable {
  const textCsv = String(content ?? "").replace(/^\uFEFF/, "");
  const firstLine = textCsv.split(/\r?\n/)[0] || "";
  const delimiter = detectCsvDelimiter(firstLine);
  const parsedRows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;
  for (let i = 0; i < textCsv.length; i++) {
    const ch = textCsv[i];
    if (inQuotes) {
      if (ch === '"') {
        if (textCsv[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && textCsv[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((value) => value.trim() !== "")) parsedRows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((value) => value.trim() !== "")) parsedRows.push(row);
  if (!parsedRows.length) return { headers: [], rows: [] };
  const headers = parsedRows[0].map((header) => header.trim());
  const dataRows: ExpenseImportRawRow[] = [];
  parsedRows.slice(1).forEach((values, index) => {
    const obj: Record<string, any> = {};
    headers.forEach((header, i) => {
      if (header) obj[header] = values[i] ?? "";
    });
    if (Object.values(obj).some((value) => String(value ?? "").trim() !== "")) {
      dataRows.push({ row: index + 2, values: obj });
    }
  });
  return { headers: headers.filter(Boolean), rows: dataRows };
}

function unwrapExcelValue(value: any): any {
  if (value && typeof value === "object" && !(value instanceof Date)) {
    if ("result" in value) return unwrapExcelValue(value.result);
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((part: any) => String(part?.text ?? "")).join("");
    }
    if ("text" in value) return value.text;
    if ("error" in value) return "";
  }
  return value;
}

/** Legge il primo foglio di un XLSX in righe e intestazioni. */
export async function parseExpenseXlsx(buffer: Buffer | Uint8Array): Promise<ExpenseImportTable> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as any);
  const ws = wb.worksheets[0];
  if (!ws) return { headers: [], rows: [] };
  const headers: string[] = [];
  const dataRows: ExpenseImportRawRow[] = [];
  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const values = (row.values as any[]).slice(1).map((value) => unwrapExcelValue(value));
    if (rowNumber === 1) {
      values.forEach((value) => headers.push(String(value ?? "").trim()));
      return;
    }
    const obj: Record<string, any> = {};
    headers.forEach((header, i) => {
      if (header) obj[header] = values[i] ?? "";
    });
    if (Object.values(obj).some((value) => (value instanceof Date ? true : String(value ?? "").trim() !== ""))) {
      dataRows.push({ row: rowNumber, values: obj });
    }
  });
  return { headers: headers.filter(Boolean), rows: dataRows };
}

/** Legge un file CSV o XLSX di spese in base al nome e restituisce intestazioni e righe grezze. */
export async function parseExpenseImportFile(buffer: Buffer | Uint8Array, fileName: string): Promise<ExpenseImportTable> {
  const name = String(fileName ?? "").trim();
  if (/\.csv$/i.test(name)) return parseExpenseCsv(Buffer.from(buffer).toString("utf8"));
  if (/\.xlsx$/i.test(name)) {
    try {
      return await parseExpenseXlsx(buffer);
    } catch {
      throw new Error("Il file non è un CSV o Excel valido.");
    }
  }
  throw new Error("Formato non supportato: carica un file CSV o XLSX.");
}

/**
 * Costruisce l'anteprima dell'importazione: riconosce le colonne, valida ogni
 * riga, segnala i possibili duplicati rispetto alle spese esistenti e separa
 * righe valide, avvisi e scarti.
 */
export function buildExpenseImportPreview(opts: {
  table?: ExpenseImportTable | null;
  existingExpenses?: any[];
  fileName?: string;
} = {}): ExpenseImportPreview {
  const table = opts.table || { headers: [], rows: [] };
  const fileName = String(opts.fileName ?? "");
  const base = emptyExpenseImportPreview(fileName);
  if (!table.headers.length && !table.rows.length) {
    return { ...base, ok: false, error: "Il file non contiene righe da importare." };
  }
  if (table.rows.length > EXPENSE_IMPORT_MAX_ROWS) {
    return {
      ...base,
      ok: false,
      error: `Massimo ${EXPENSE_IMPORT_MAX_ROWS} righe per importazione: dividi il file in più parti.`,
    };
  }
  if (!table.rows.length) {
    return { ...base, ok: false, error: "Nessuna riga trovata nel foglio." };
  }
  const mapped = mapExpenseImportHeaders(table.headers);
  const missing = (["date", "category", "description", "amount"] as ExpenseImportField[]).filter(
    (field) => !mapped.fields[field],
  );
  if (missing.length) {
    return {
      ...base,
      ok: false,
      error: `Colonne mancanti: ${missing.map((field) => EXPENSE_IMPORT_FIELD_LABELS[field]).join(", ")}. Servono almeno Data, Categoria, Descrizione e Importo.`,
      mappedColumns: mapped.mappedColumns,
      unmappedColumns: mapped.unmappedColumns,
    };
  }
  const warnings: ExpenseImportIssue[] = [];
  if (mapped.unmappedColumns.length) {
    warnings.push({
      row: 1,
      message: `Colonne non riconosciute: ${mapped.unmappedColumns.slice(0, 12).join(", ")}${mapped.unmappedColumns.length > 12 ? "…" : ""}`,
    });
  }
  const existingKeys = existingExpenseKeys(opts.existingExpenses);
  const rows: ExpenseImportRow[] = [];
  const discarded: ExpenseImportIssue[] = [];
  let duplicateRows = 0;
  let totalCents = 0;
  for (const rawRow of table.rows) {
    const values = rawRow.values || {};
    const fieldValue = (field: ExpenseImportField): any => {
      const header = mapped.fields[field];
      return header ? values[header] : "";
    };
    const validation = validateExpenseImportRow({
      date: fieldValue("date"),
      category: fieldValue("category"),
      description: fieldValue("description"),
      supplier: fieldValue("supplier"),
      amount: fieldValue("amount"),
      method: fieldValue("method"),
      documentNumber: fieldValue("document"),
    });
    if (!validation.draft) {
      discarded.push({ row: rawRow.row, message: validation.errors.join("; ") || "Riga non valida" });
      continue;
    }
    const rowWarnings = [...validation.warnings];
    const duplicate = existingKeys.has(expenseImportDuplicateKey(validation.draft));
    if (duplicate) {
      duplicateRows++;
      rowWarnings.push(EXPENSE_IMPORT_DUPLICATE_WARNING);
    }
    for (const message of rowWarnings) warnings.push({ row: rawRow.row, message });
    totalCents += validation.draft.amountCents;
    rows.push({ row: rawRow.row, duplicate, warnings: rowWarnings, ...validation.draft });
  }
  return {
    ...base,
    ok: true,
    fileName,
    totalRows: table.rows.length,
    validRows: rows.length,
    duplicateRows,
    discardedRows: discarded.length,
    totalCents,
    warnings,
    discarded,
    rows,
    mappedColumns: mapped.mappedColumns,
    unmappedColumns: mapped.unmappedColumns,
  };
}

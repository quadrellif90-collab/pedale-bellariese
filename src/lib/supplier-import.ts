/**
 * Importazione dell'anagrafica fornitori da file CSV o XLSX: lettura del foglio,
 * riconoscimento delle intestazioni (anche con sinonimi), validazione dei campi,
 * anteprima con avvisi, scarti e possibili duplicati per ragione sociale o
 * P.IVA/CF rispetto ai fornitori già presenti. Funzioni pure senza accesso a
 * Firestore, coperte dai test.
 */

import ExcelJS from "exceljs";
import { normalizeSupplier, supplierKey, type NormalizedSupplier } from "./suppliers";
import { isValidEmail, normalizeKey } from "./utils";

export const SUPPLIER_IMPORT_MAX_BYTES = 15 * 1024 * 1024;
export const SUPPLIER_IMPORT_MAX_ROWS = 1000;

export const SUPPLIER_IMPORT_FIELDS = [
  "name",
  "contactName",
  "email",
  "phone",
  "taxId",
  "iban",
  "notes",
  "active",
] as const;

export type SupplierImportField = (typeof SUPPLIER_IMPORT_FIELDS)[number];

export const SUPPLIER_IMPORT_FIELD_LABELS: Record<SupplierImportField, string> = {
  name: "Ragione sociale",
  contactName: "Referente",
  email: "Email",
  phone: "Telefono",
  taxId: "P.IVA/CF",
  iban: "IBAN",
  notes: "Note",
  active: "Attivo",
};

export const SUPPLIER_IMPORT_SYNONYMS: Record<SupplierImportField, string[]> = {
  name: [
    "ragione_sociale",
    "ragione_sociale_fornitore",
    "fornitore",
    "nome",
    "nome_fornitore",
    "azienda",
    "societa",
    "supplier",
    "name",
  ],
  contactName: [
    "referente",
    "referente_fornitore",
    "contatto",
    "nome_referente",
    "persona_di_riferimento",
    "contatto_fornitore",
    "contact_name",
    "contact",
  ],
  email: ["email", "e_mail", "mail", "posta_elettronica", "email_fornitore"],
  phone: ["telefono", "telefono_fornitore", "cellulare", "phone", "tel", "recapito"],
  taxId: [
    "p_iva",
    "partita_iva",
    "piva",
    "codice_fiscale",
    "cf",
    "p_iva_cf",
    "piva_cf",
    "partita_iva_cf",
    "partita_iva_codice_fiscale",
    "tax_id",
    "vat",
    "vat_number",
  ],
  iban: ["iban", "iban_fornitore", "coordinate_bancarie"],
  notes: ["note", "notes", "annotazioni"],
  active: ["attivo", "active", "attivo_fornitore", "stato_fornitore", "stato"],
};

export const SUPPLIER_IMPORT_DUPLICATE_NAME_WARNING =
  "Possibile duplicato: esiste già un fornitore con questa ragione sociale";
export const SUPPLIER_IMPORT_DUPLICATE_TAX_ID_WARNING =
  "Possibile duplicato: esiste già un fornitore con questa P.IVA/CF";

export type SupplierImportRawRow = {
  row: number;
  values: Record<string, any>;
};

export type SupplierImportTable = {
  headers: string[];
  rows: SupplierImportRawRow[];
};

export type SupplierImportRow = NormalizedSupplier & {
  row: number;
  duplicate: boolean;
  warnings: string[];
};

export type SupplierImportIssue = {
  row: number;
  message: string;
};

export type SupplierImportMappedColumn = {
  field: SupplierImportField;
  label: string;
  header: string;
};

export type SupplierImportPreview = {
  ok: boolean;
  error?: string;
  fileName: string;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  discardedRows: number;
  warnings: SupplierImportIssue[];
  discarded: SupplierImportIssue[];
  rows: SupplierImportRow[];
  mappedColumns: SupplierImportMappedColumn[];
  unmappedColumns: string[];
};

/** Anteprima vuota (usata anche per restituire un errore leggibile al modulo). */
export function emptySupplierImportPreview(fileName = "", error = ""): SupplierImportPreview {
  const preview: SupplierImportPreview = {
    ok: !error,
    fileName,
    totalRows: 0,
    validRows: 0,
    duplicateRows: 0,
    discardedRows: 0,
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
  return String(value ?? "").trim();
}

function parseSupplierActive(value: any): boolean | null {
  if (value === undefined || value === null || String(value).trim() === "") return true;
  if (typeof value === "boolean") return value;
  const key = normalizeKey(value);
  if (["1", "true", "si", "yes", "on", "attivo"].includes(key)) return true;
  if (["0", "false", "no", "off", "non_attivo", "inattivo", "dismesso"].includes(key)) return false;
  return null;
}

/**
 * Valida una riga di fornitore (da foglio o dall'anteprima confermata):
 * ragione sociale obbligatoria, email valida se presente, valore Attivo
 * riconosciuto (predefinito attivo) e campi normalizzati come nell'anagrafica.
 */
export function validateSupplierImportRow(input: any = {}): {
  ok: boolean;
  errors: string[];
  warnings: string[];
  draft: NormalizedSupplier | null;
} {
  const source = input && typeof input === "object" ? input : {};
  const errors: string[] = [];
  const warnings: string[] = [];
  const normalized = normalizeSupplier(source);
  if (!normalized.name) errors.push("Ragione sociale mancante");
  if (normalized.email && !isValidEmail(normalized.email)) {
    errors.push(`Email non valida: ${normalized.email}`);
  }
  const activeRaw = source.active !== undefined ? source.active : source.attivo;
  const active = parseSupplierActive(activeRaw);
  if (active === null) errors.push(`Valore Attivo non riconosciuto: ${rawText(activeRaw)}`);
  if (errors.length) return { ok: false, errors, warnings, draft: null };
  return {
    ok: true,
    errors,
    warnings,
    draft: { ...normalized, active: active === null ? true : active },
  };
}

/** Rivalida le righe confermate dall'anteprima e scarta quelle non valide. */
export function validateSupplierImportDrafts(input: any[] = []): {
  drafts: NormalizedSupplier[];
  discarded: SupplierImportIssue[];
} {
  const drafts: NormalizedSupplier[] = [];
  const discarded: SupplierImportIssue[] = [];
  (Array.isArray(input) ? input : []).forEach((item, index) => {
    const rowNumber = Number(item?.row) || index + 2;
    const validation = validateSupplierImportRow(item);
    if (validation.draft) drafts.push(validation.draft);
    else discarded.push({ row: rowNumber, message: validation.errors.join("; ") || "Riga non valida" });
  });
  return { drafts, discarded };
}

function existingSupplierKeys(existingSuppliers: any[] = []): { names: Set<string>; taxIds: Set<string> } {
  const names = new Set<string>();
  const taxIds = new Set<string>();
  for (const supplier of existingSuppliers || []) {
    if (!supplier) continue;
    const normalized = normalizeSupplier(supplier);
    const nameKey = supplierKey(normalized.name);
    if (nameKey) names.add(nameKey);
    if (normalized.taxId) taxIds.add(normalized.taxId);
  }
  return { names, taxIds };
}

function supplierDuplicateFlags(
  draft: NormalizedSupplier,
  keys: { names: Set<string>; taxIds: Set<string> },
): { duplicateByName: boolean; duplicateByTaxId: boolean } {
  return {
    duplicateByName: keys.names.has(supplierKey(draft.name)),
    duplicateByTaxId: Boolean(draft.taxId && keys.taxIds.has(draft.taxId)),
  };
}

/** Conta quanti fornitori confermati corrispondono a ragione sociale o P.IVA/CF già presenti. */
export function countSupplierImportDuplicates(
  drafts: NormalizedSupplier[] = [],
  existingSuppliers: any[] = [],
): number {
  const keys = existingSupplierKeys(existingSuppliers);
  return (drafts || []).filter((draft) => {
    if (!draft) return false;
    const flags = supplierDuplicateFlags(draft, keys);
    return flags.duplicateByName || flags.duplicateByTaxId;
  }).length;
}

/** Associa le intestazioni del file ai campi del fornitore, anche con sinonimi. */
export function mapSupplierImportHeaders(headers: string[] = []): {
  fields: Partial<Record<SupplierImportField, string>>;
  mappedColumns: SupplierImportMappedColumn[];
  unmappedColumns: string[];
} {
  const fields: Partial<Record<SupplierImportField, string>> = {};
  const mappedColumns: SupplierImportMappedColumn[] = [];
  const unmappedColumns: string[] = [];
  for (const rawHeader of headers || []) {
    const header = String(rawHeader ?? "").trim();
    if (!header) continue;
    const norm = normalizeKey(header);
    const matched = SUPPLIER_IMPORT_FIELDS.find(
      (field) => !fields[field] && (norm === field || SUPPLIER_IMPORT_SYNONYMS[field].includes(norm)),
    );
    if (matched) {
      fields[matched] = header;
      mappedColumns.push({ field: matched, label: SUPPLIER_IMPORT_FIELD_LABELS[matched], header });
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
export function parseSupplierCsv(content: string): SupplierImportTable {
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
  const dataRows: SupplierImportRawRow[] = [];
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
export async function parseSupplierXlsx(buffer: Buffer | Uint8Array): Promise<SupplierImportTable> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as any);
  const ws = wb.worksheets[0];
  if (!ws) return { headers: [], rows: [] };
  const headers: string[] = [];
  const dataRows: SupplierImportRawRow[] = [];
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

/** Legge un file CSV o XLSX di fornitori in base al nome e restituisce intestazioni e righe grezze. */
export async function parseSupplierImportFile(
  buffer: Buffer | Uint8Array,
  fileName: string,
): Promise<SupplierImportTable> {
  const name = String(fileName ?? "").trim();
  if (/\.csv$/i.test(name)) return parseSupplierCsv(Buffer.from(buffer).toString("utf8"));
  if (/\.xlsx$/i.test(name)) {
    try {
      return await parseSupplierXlsx(buffer);
    } catch {
      throw new Error("Il file non è un CSV o Excel valido.");
    }
  }
  throw new Error("Formato non supportato: carica un file CSV o XLSX.");
}

/**
 * Costruisce l'anteprima dell'importazione fornitori: riconosce le colonne,
 * valida ogni riga, segnala i possibili duplicati per ragione sociale o
 * P.IVA/CF rispetto ai fornitori esistenti e separa righe valide, avvisi e
 * scarti.
 */
export function buildSupplierImportPreview(opts: {
  table?: SupplierImportTable | null;
  existingSuppliers?: any[];
  fileName?: string;
} = {}): SupplierImportPreview {
  const table = opts.table || { headers: [], rows: [] };
  const fileName = String(opts.fileName ?? "");
  const base = emptySupplierImportPreview(fileName);
  if (!table.headers.length && !table.rows.length) {
    return { ...base, ok: false, error: "Il file non contiene righe da importare." };
  }
  if (table.rows.length > SUPPLIER_IMPORT_MAX_ROWS) {
    return {
      ...base,
      ok: false,
      error: `Massimo ${SUPPLIER_IMPORT_MAX_ROWS} righe per importazione: dividi il file in più parti.`,
    };
  }
  if (!table.rows.length) {
    return { ...base, ok: false, error: "Nessuna riga trovata nel foglio." };
  }
  const mapped = mapSupplierImportHeaders(table.headers);
  if (!mapped.fields.name) {
    return {
      ...base,
      ok: false,
      error: "Colonne mancanti: Ragione sociale. Serve almeno la colonna Ragione sociale.",
      mappedColumns: mapped.mappedColumns,
      unmappedColumns: mapped.unmappedColumns,
    };
  }
  const warnings: SupplierImportIssue[] = [];
  if (mapped.unmappedColumns.length) {
    warnings.push({
      row: 1,
      message: `Colonne non riconosciute: ${mapped.unmappedColumns.slice(0, 12).join(", ")}${mapped.unmappedColumns.length > 12 ? "…" : ""}`,
    });
  }
  const existingKeys = existingSupplierKeys(opts.existingSuppliers);
  const rows: SupplierImportRow[] = [];
  const discarded: SupplierImportIssue[] = [];
  let duplicateRows = 0;
  for (const rawRow of table.rows) {
    const values = rawRow.values || {};
    const fieldValue = (field: SupplierImportField): any => {
      const header = mapped.fields[field];
      return header ? values[header] : "";
    };
    const validation = validateSupplierImportRow({
      name: fieldValue("name"),
      contactName: fieldValue("contactName"),
      email: fieldValue("email"),
      phone: fieldValue("phone"),
      taxId: fieldValue("taxId"),
      iban: fieldValue("iban"),
      notes: fieldValue("notes"),
      active: fieldValue("active"),
    });
    if (!validation.draft) {
      discarded.push({ row: rawRow.row, message: validation.errors.join("; ") || "Riga non valida" });
      continue;
    }
    const rowWarnings = [...validation.warnings];
    const flags = supplierDuplicateFlags(validation.draft, existingKeys);
    if (flags.duplicateByName) rowWarnings.push(SUPPLIER_IMPORT_DUPLICATE_NAME_WARNING);
    if (flags.duplicateByTaxId) rowWarnings.push(SUPPLIER_IMPORT_DUPLICATE_TAX_ID_WARNING);
    const duplicate = flags.duplicateByName || flags.duplicateByTaxId;
    if (duplicate) duplicateRows++;
    for (const message of rowWarnings) warnings.push({ row: rawRow.row, message });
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
    warnings,
    discarded,
    rows,
    mappedColumns: mapped.mappedColumns,
    unmappedColumns: mapped.unmappedColumns,
  };
}

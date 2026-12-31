/**
 * Importazione dei tesseramenti da file CSV o XLSX: lettura del foglio,
 * riconoscimento delle intestazioni (anche con sinonimi), abbinamento del socio
 * per codice fiscale o email, validazione di stagione, quota e stato pagamento,
 * anteprima con avvisi, scarti e possibili duplicati per socio e stagione
 * rispetto ai tesseramenti già presenti. Funzioni pure senza accesso a Firestore,
 * coperte dai test.
 */

import ExcelJS from "exceljs";
import { MEMBERSHIP_PAYMENT_STATUSES } from "./membership-filters";
import { fullName, isValidEmail, normalizeEmail, normalizeFiscalCode, normalizeKey } from "./utils";

export const MEMBERSHIP_IMPORT_MAX_BYTES = 15 * 1024 * 1024;
export const MEMBERSHIP_IMPORT_MAX_ROWS = 1000;

export const MEMBERSHIP_IMPORT_FIELDS = [
  "season",
  "member",
  "type",
  "cardNumber",
  "fee",
  "paymentStatus",
  "notes",
] as const;

export type MembershipImportField = (typeof MEMBERSHIP_IMPORT_FIELDS)[number];

export const MEMBERSHIP_IMPORT_FIELD_LABELS: Record<MembershipImportField, string> = {
  season: "Stagione",
  member: "Socio",
  type: "Tipo di tesseramento",
  cardNumber: "Numero tessera",
  fee: "Quota",
  paymentStatus: "Stato pagamento",
  notes: "Note",
};

export const MEMBERSHIP_IMPORT_SYNONYMS: Record<MembershipImportField, string[]> = {
  season: [
    "stagione",
    "anno",
    "anno_tesseramento",
    "stagione_tesseramento",
    "anno_sportivo",
    "season",
    "season_year",
  ],
  member: [
    "socio",
    "codice_fiscale",
    "codice_fiscale_socio",
    "cf",
    "cf_socio",
    "email",
    "e_mail",
    "email_socio",
    "socio_cf",
    "socio_email",
    "cf_email",
    "email_cf",
    "codice_fiscale_o_email",
    "codice_fiscale_email",
    "email_o_codice_fiscale",
    "identificativo_socio",
    "tesserato",
    "membro",
    "fiscal_code",
    "tax_code",
    "member",
  ],
  type: [
    "tipo_tesseramento",
    "tipo_di_tesseramento",
    "tipo",
    "tipo_tessera",
    "tipo_di_tessera",
    "tipologia",
    "tipo_socio",
    "membership_type",
    "type",
  ],
  cardNumber: [
    "numero_tessera",
    "num_tessera",
    "n_tessera",
    "tessera",
    "numero_di_tessera",
    "tessera_federale",
    "card_number",
    "card",
  ],
  fee: ["quota", "quota_tesseramento", "importo", "importo_quota", "quota_euro", "importo_euro", "fee", "amount"],
  paymentStatus: [
    "stato_pagamento",
    "pagamento",
    "stato_quota",
    "stato_tesseramento",
    "stato",
    "payment_status",
    "pagamento_quota",
  ],
  notes: ["note", "notes", "annotazioni", "nota"],
};

export const MEMBERSHIP_IMPORT_DUPLICATE_WARNING =
  "Possibile duplicato: esiste già un tesseramento per questo socio nella stessa stagione";

export type MembershipImportPaymentStatus = (typeof MEMBERSHIP_PAYMENT_STATUSES)[number]["value"];

export type MembershipImportRawRow = {
  row: number;
  values: Record<string, any>;
};

export type MembershipImportTable = {
  headers: string[];
  rows: MembershipImportRawRow[];
};

export type MembershipImportDraft = {
  memberId: string;
  memberName: string;
  memberReference: string;
  seasonYear: number;
  membershipTypeName: string;
  cardNumber: string;
  feeCents: number;
  paymentStatus: MembershipImportPaymentStatus;
  notes: string;
};

export type MembershipImportRow = MembershipImportDraft & {
  row: number;
  duplicate: boolean;
  warnings: string[];
};

export type MembershipImportIssue = {
  row: number;
  message: string;
};

export type MembershipImportMappedColumn = {
  field: MembershipImportField;
  label: string;
  header: string;
};

export type MembershipImportPreview = {
  ok: boolean;
  error?: string;
  fileName: string;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  discardedRows: number;
  totalCents: number;
  warnings: MembershipImportIssue[];
  discarded: MembershipImportIssue[];
  rows: MembershipImportRow[];
  mappedColumns: MembershipImportMappedColumn[];
  unmappedColumns: string[];
};

/** Anteprima vuota (usata anche per restituire un errore leggibile al modulo). */
export function emptyMembershipImportPreview(fileName = "", error = ""): MembershipImportPreview {
  const preview: MembershipImportPreview = {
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
  return String(value ?? "").trim();
}

function cleanSeason(value: any): number {
  const raw = String(value ?? "").trim();
  if (!/^\d{4}$/.test(raw)) return 0;
  const year = Number(raw);
  return year >= 2000 && year <= 2100 ? year : 0;
}

function parseImportFeeCents(source: any): number {
  const centsRaw = source?.feeCents ?? source?.fee_cents;
  const feeRaw = source?.fee ?? source?.quota;
  if (
    centsRaw !== undefined &&
    centsRaw !== null &&
    centsRaw !== "" &&
    (feeRaw === undefined || feeRaw === null || String(feeRaw).trim() === "")
  ) {
    const value = Number(centsRaw);
    return Number.isFinite(value) ? Math.round(value) : NaN;
  }
  if (feeRaw === undefined || feeRaw === null || String(feeRaw).trim() === "") return NaN;
  const raw = String(feeRaw).trim().replace(/\s|€/g, "");
  if (!raw) return NaN;
  const normalized = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return NaN;
  const value = Number(normalized);
  return Number.isFinite(value) ? Math.round(value * 100) : NaN;
}

/** Normalizza lo stato del pagamento del tesseramento (accetta anche sinonimi e testo con spazi o maiuscole). */
export function normalizeMembershipImportPaymentStatus(value: any): MembershipImportPaymentStatus | "" {
  const key = normalizeKey(value);
  if (!key) return "";
  if (MEMBERSHIP_PAYMENT_STATUSES.some((status) => status.value === key)) {
    return key as MembershipImportPaymentStatus;
  }
  if (["non_pagato", "nonpagato", "unpaid", "no", "da_saldare", "insoluto", "insoluta"].includes(key)) {
    return "da_pagare";
  }
  if (["pagata", "versato", "versata", "incassato", "incassata", "paid", "si", "saldata", "saldato"].includes(key)) {
    return "pagato";
  }
  if (["acconto", "partial", "in_parte", "rateale"].includes(key)) return "parziale";
  if (["gratuito", "gratuita", "exempt", "esenzione"].includes(key)) return "esente";
  if (["rimborsata", "refunded"].includes(key)) return "rimborsato";
  return "";
}

/**
 * Abbina il riferimento del socio nel file (codice fiscale o email) a un socio
 * esistente, senza distinzione maiuscole/minuscole; null se non trovato.
 */
export function findMembershipImportMember(
  reference: any,
  members: any[] = [],
): { memberId: string; memberName: string } | null {
  const raw = rawText(reference);
  if (!raw) return null;
  const list = Array.isArray(members) ? members : [];
  if (raw.includes("@")) {
    const email = normalizeEmail(raw);
    for (const member of list) {
      if (!member) continue;
      if (normalizeEmail(member.email ?? member.mail) !== email) continue;
      const memberId = String(member.id ?? member.member_id ?? "").trim();
      if (!memberId) continue;
      const name = fullName(member);
      return { memberId, memberName: name && name !== "—" ? name : "Socio" };
    }
    return null;
  }
  const fiscalCode = normalizeFiscalCode(raw);
  if (!fiscalCode) return null;
  for (const member of list) {
    if (!member) continue;
    const memberCf = normalizeFiscalCode(member.fiscalCode ?? member.fiscal_code ?? member.codiceFiscale);
    if (!memberCf || memberCf !== fiscalCode) continue;
    const memberId = String(member.id ?? member.member_id ?? "").trim();
    if (!memberId) continue;
    const name = fullName(member);
    return { memberId, memberName: name && name !== "—" ? name : "Socio" };
  }
  return null;
}

/**
 * Valida una riga di tesseramento (da foglio o dall'anteprima confermata):
 * stagione di quattro cifre, socio trovato per codice fiscale o email, quota
 * in euro non negativa e stato pagamento riconosciuto (predefinito da pagare);
 * tipo, numero tessera e note sono facoltativi.
 */
export function validateMembershipImportRow(
  input: any = {},
  members: any[] = [],
): {
  ok: boolean;
  errors: string[];
  warnings: string[];
  draft: MembershipImportDraft | null;
} {
  const source = input && typeof input === "object" ? input : {};
  const errors: string[] = [];
  const warnings: string[] = [];

  const seasonRaw = rawText(source.season ?? source.seasonYear ?? source.season_year);
  const seasonYear = cleanSeason(source.season ?? source.seasonYear ?? source.season_year);
  if (!seasonYear) {
    errors.push(seasonRaw ? `Stagione non valida: ${seasonRaw}` : "Stagione mancante");
  }

  const memberRaw = rawText(source.member ?? source.memberReference ?? source.member_reference);
  let memberMatch: { memberId: string; memberName: string } | null = null;
  if (!memberRaw) {
    errors.push("Socio mancante");
  } else {
    memberMatch = findMembershipImportMember(memberRaw, members);
    if (!memberMatch) {
      if (memberRaw.includes("@")) {
        errors.push(
          isValidEmail(memberRaw) ? `Socio non trovato per email: ${memberRaw}` : `Email non valida: ${memberRaw}`,
        );
      } else {
        errors.push(`Socio non trovato per codice fiscale: ${memberRaw}`);
      }
    }
  }

  const feeRaw = rawText(source.fee ?? source.quota ?? source.feeCents ?? source.fee_cents);
  const feeCents = parseImportFeeCents(source);
  if (!feeRaw) errors.push("Quota mancante");
  else if (!Number.isFinite(feeCents) || feeCents < 0) errors.push(`Quota non valida: ${feeRaw}`);

  const paymentRaw = rawText(
    source.paymentStatus ?? source.payment_status ?? source.stato_pagamento ?? source.pagamento,
  );
  let paymentStatus = normalizeMembershipImportPaymentStatus(paymentRaw);
  if (!paymentRaw) {
    paymentStatus = "da_pagare";
    warnings.push("Stato pagamento mancante: impostato Da pagare");
  } else if (!paymentStatus) {
    errors.push(`Stato pagamento non riconosciuto: ${paymentRaw}`);
  }

  let membershipTypeName = rawText(
    source.membershipTypeName ?? source.membership_type_name ?? source.type ?? source.tipo,
  );
  if (!membershipTypeName) {
    membershipTypeName = "Ordinario";
    warnings.push("Tipo di tesseramento mancante: impostato Ordinario");
  }
  const cardNumber = rawText(source.cardNumber ?? source.card_number ?? source.numero_tessera);
  const notes = rawText(source.notes ?? source.note);

  if (errors.length || !seasonYear || !memberMatch || !paymentStatus) {
    return { ok: false, errors, warnings, draft: null };
  }
  return {
    ok: true,
    errors,
    warnings,
    draft: {
      memberId: memberMatch.memberId,
      memberName: memberMatch.memberName,
      memberReference: memberRaw,
      seasonYear,
      membershipTypeName,
      cardNumber,
      feeCents,
      paymentStatus,
      notes,
    },
  };
}

/** Rivalida le righe confermate dall'anteprima e scarta quelle non valide. */
export function validateMembershipImportDrafts(
  input: any[] = [],
  members: any[] = [],
): {
  drafts: MembershipImportDraft[];
  discarded: MembershipImportIssue[];
} {
  const drafts: MembershipImportDraft[] = [];
  const discarded: MembershipImportIssue[] = [];
  (Array.isArray(input) ? input : []).forEach((item, index) => {
    const rowNumber = Number(item?.row) || index + 2;
    const validation = validateMembershipImportRow(item, members);
    if (validation.draft) drafts.push(validation.draft);
    else discarded.push({ row: rowNumber, message: validation.errors.join("; ") || "Riga non valida" });
  });
  return { drafts, discarded };
}

/** Chiave di confronto per possibili duplicati: socio e stagione del tesseramento. */
export function membershipImportDuplicateKey(input: { memberId?: any; seasonYear?: any; season?: any } = {}): string {
  const memberId = rawText(input?.memberId ?? (input as any)?.member_id);
  const season = cleanSeason(input?.seasonYear ?? (input as any)?.season_year ?? input?.season);
  return memberId && season ? `${memberId}|${season}` : "";
}

function existingMembershipKeys(existingMemberships: any[] = []): Set<string> {
  const keys = new Set<string>();
  for (const membership of existingMemberships || []) {
    if (!membership) continue;
    const key = membershipImportDuplicateKey({
      memberId: membership.memberId ?? membership.member_id,
      seasonYear: membership.seasonYear ?? membership.season_year,
    });
    if (key) keys.add(key);
  }
  return keys;
}

/** Conta quanti tesseramenti confermati corrispondono a socio e stagione già presenti. */
export function countMembershipImportDuplicates(
  drafts: MembershipImportDraft[] = [],
  existingMemberships: any[] = [],
): number {
  const keys = existingMembershipKeys(existingMemberships);
  return (drafts || []).filter((draft) => {
    if (!draft) return false;
    const key = membershipImportDuplicateKey({ memberId: draft.memberId, seasonYear: draft.seasonYear });
    return Boolean(key && keys.has(key));
  }).length;
}

/** Associa le intestazioni del file ai campi del tesseramento, anche con sinonimi. */
export function mapMembershipImportHeaders(headers: string[] = []): {
  fields: Partial<Record<MembershipImportField, string>>;
  mappedColumns: MembershipImportMappedColumn[];
  unmappedColumns: string[];
} {
  const fields: Partial<Record<MembershipImportField, string>> = {};
  const mappedColumns: MembershipImportMappedColumn[] = [];
  const unmappedColumns: string[] = [];
  for (const rawHeader of headers || []) {
    const header = String(rawHeader ?? "").trim();
    if (!header) continue;
    const norm = normalizeKey(header);
    const matched = MEMBERSHIP_IMPORT_FIELDS.find(
      (field) => !fields[field] && (norm === field || MEMBERSHIP_IMPORT_SYNONYMS[field].includes(norm)),
    );
    if (matched) {
      fields[matched] = header;
      mappedColumns.push({ field: matched, label: MEMBERSHIP_IMPORT_FIELD_LABELS[matched], header });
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
export function parseMembershipCsv(content: string): MembershipImportTable {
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
  const dataRows: MembershipImportRawRow[] = [];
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
export async function parseMembershipXlsx(buffer: Buffer | Uint8Array): Promise<MembershipImportTable> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as any);
  const ws = wb.worksheets[0];
  if (!ws) return { headers: [], rows: [] };
  const headers: string[] = [];
  const dataRows: MembershipImportRawRow[] = [];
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

/** Legge un file CSV o XLSX di tesseramenti in base al nome e restituisce intestazioni e righe grezze. */
export async function parseMembershipImportFile(
  buffer: Buffer | Uint8Array,
  fileName: string,
): Promise<MembershipImportTable> {
  const name = String(fileName ?? "").trim();
  if (/\.csv$/i.test(name)) return parseMembershipCsv(Buffer.from(buffer).toString("utf8"));
  if (/\.xlsx$/i.test(name)) {
    try {
      return await parseMembershipXlsx(buffer);
    } catch {
      throw new Error("Il file non è un CSV o Excel valido.");
    }
  }
  throw new Error("Formato non supportato: carica un file CSV o XLSX.");
}

/**
 * Costruisce l'anteprima dell'importazione dei tesseramenti: riconosce le
 * colonne, abbina i soci, valida ogni riga, segnala i possibili duplicati per
 * socio e stagione rispetto ai tesseramenti esistenti e separa righe valide,
 * avvisi e scarti.
 */
export function buildMembershipImportPreview(opts: {
  table?: MembershipImportTable | null;
  existingMemberships?: any[];
  members?: any[];
  fileName?: string;
} = {}): MembershipImportPreview {
  const table = opts.table || { headers: [], rows: [] };
  const fileName = String(opts.fileName ?? "");
  const members = opts.members || [];
  const base = emptyMembershipImportPreview(fileName);
  if (!table.headers.length && !table.rows.length) {
    return { ...base, ok: false, error: "Il file non contiene righe da importare." };
  }
  if (table.rows.length > MEMBERSHIP_IMPORT_MAX_ROWS) {
    return {
      ...base,
      ok: false,
      error: `Massimo ${MEMBERSHIP_IMPORT_MAX_ROWS} righe per importazione: dividi il file in più parti.`,
    };
  }
  if (!table.rows.length) {
    return { ...base, ok: false, error: "Nessuna riga trovata nel foglio." };
  }
  const mapped = mapMembershipImportHeaders(table.headers);
  const missing = (["season", "member", "fee", "paymentStatus"] as MembershipImportField[]).filter(
    (field) => !mapped.fields[field],
  );
  if (missing.length) {
    return {
      ...base,
      ok: false,
      error: `Colonne mancanti: ${missing.map((field) => MEMBERSHIP_IMPORT_FIELD_LABELS[field]).join(", ")}. Servono almeno Stagione, Socio, Quota e Stato pagamento.`,
      mappedColumns: mapped.mappedColumns,
      unmappedColumns: mapped.unmappedColumns,
    };
  }
  const warnings: MembershipImportIssue[] = [];
  if (mapped.unmappedColumns.length) {
    warnings.push({
      row: 1,
      message: `Colonne non riconosciute: ${mapped.unmappedColumns.slice(0, 12).join(", ")}${mapped.unmappedColumns.length > 12 ? "…" : ""}`,
    });
  }
  const existingKeys = existingMembershipKeys(opts.existingMemberships);
  const rows: MembershipImportRow[] = [];
  const discarded: MembershipImportIssue[] = [];
  let duplicateRows = 0;
  let totalCents = 0;
  for (const rawRow of table.rows) {
    const values = rawRow.values || {};
    const fieldValue = (field: MembershipImportField): any => {
      const header = mapped.fields[field];
      return header ? values[header] : "";
    };
    const validation = validateMembershipImportRow(
      {
        season: fieldValue("season"),
        member: fieldValue("member"),
        type: fieldValue("type"),
        cardNumber: fieldValue("cardNumber"),
        fee: fieldValue("fee"),
        paymentStatus: fieldValue("paymentStatus"),
        notes: fieldValue("notes"),
      },
      members,
    );
    if (!validation.draft) {
      discarded.push({ row: rawRow.row, message: validation.errors.join("; ") || "Riga non valida" });
      continue;
    }
    const rowWarnings = [...validation.warnings];
    const key = membershipImportDuplicateKey({
      memberId: validation.draft.memberId,
      seasonYear: validation.draft.seasonYear,
    });
    const duplicate = Boolean(key && existingKeys.has(key));
    if (duplicate) {
      duplicateRows++;
      rowWarnings.push(MEMBERSHIP_IMPORT_DUPLICATE_WARNING);
    }
    for (const message of rowWarnings) warnings.push({ row: rawRow.row, message });
    totalCents += validation.draft.feeCents;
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

import "server-only";
import * as XLSX from "xlsx";
import { unzipSync } from "fflate";
import {
  BUCKETS,
  Query,
  createRow,
  deleteFileFromBucket,
  listAllRows,
  updateRow,
  uploadPrivateDocument,
} from "./appwrite/server";
import { logAudit } from "./audit";
import { DEFAULT_MEMBER_PREFS, mergePrefs } from "./defaults";
import {
  formatDate,
  getErrorMessage,
  normalizeEmail,
  normalizeFiscalCode,
  normalizeKey,
  parseDateFlexible,
  todayInRome,
} from "./utils";

type ParsedRow = {
  rowNumber: number;
  first_name: string;
  last_name: string;
  fiscal_code: string;
  birth_date: string;
  gender: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  province: string;
  postal_code: string;
  country: string;
  jersey_size: string;
  tags: string[];
  notes: string;
  joined_on: string;
  cert_type: string;
  cert_issued: string;
  cert_expires: string;
  cert_file: string;
  doc_type: string;
  doc_title: string;
  doc_expires: string;
  doc_file: string;
  warnings: string[];
  errors: string[];
};

export type ImportPreviewRow = {
  row: number;
  name: string;
  fiscal_code: string;
  email: string;
  birth_date: string;
  cert_expires: string;
  cert_file: string;
  doc_file: string;
  warnings: string[];
  errors: string[];
};

export type ImportResult = {
  ok: boolean;
  dryRun: boolean;
  fileName: string;
  totalRows: number;
  validRows: number;
  importedMembers: number;
  updatedMembers: number;
  skippedMembers: number;
  certificates: number;
  documents: number;
  errors: Array<{ row: number; message: string }>;
  warnings: Array<{ row: number; message: string }>;
  preview: ImportPreviewRow[];
  missingFiles: string[];
  batchId?: string;
};

const FIELD_SYNONYMS: Record<string, string[]> = {
  first_name: ["nome", "first_name", "nome_socio", "name"],
  last_name: ["cognome", "last_name", "cognome_socio", "surname"],
  fiscal_code: ["codice_fiscale", "cf", "fiscal_code", "codicefiscale"],
  birth_date: ["data_nascita", "data_di_nascita", "nascita", "birth_date", "data_nascita_socio"],
  gender: ["sesso", "genere", "gender"],
  email: ["email", "e_mail", "mail", "posta_elettronica"],
  phone: ["telefono", "cellulare", "phone", "tel", "recapito"],
  address: ["indirizzo", "via", "address", "residenza"],
  city: ["citta", "comune", "city", "localita"],
  province: ["provincia", "prov", "province"],
  postal_code: ["cap", "postal_code", "zip", "codice_postale"],
  country: ["nazione", "paese", "country", "stato"],
  jersey_size: ["taglia", "jersey_size", "taglia_maglia", "taglia_vestiario"],
  tags: ["tag", "tags", "etichette", "categorie"],
  notes: ["note", "notes", "annotazioni"],
  joined_on: ["data_iscrizione", "socio_dal", "tesserato_dal", "joined_on", "anno_iscrizione"],
  cert_type: ["certificato_tipo", "tipo_certificato", "cert_type"],
  cert_issued: ["certificato_emissione", "emissione_certificato", "data_emissione_certificato", "certificato_data"],
  cert_expires: ["certificato_scadenza", "scadenza_certificato", "data_scadenza_certificato", "certificato_scadenza_data"],
  cert_file: ["certificato_file", "file_certificato", "certificato_pdf", "certificato"],
  doc_type: ["documento_tipo", "tipo_documento", "doc_type"],
  doc_title: ["documento_titolo", "titolo_documento", "documento", "doc_title"],
  doc_expires: ["documento_scadenza", "scadenza_documento", "doc_expires"],
  doc_file: ["documento_file", "file_documento", "documento_pdf", "doc_file"],
};

export const TEMPLATE_HEADERS = [
  "nome",
  "cognome",
  "codice_fiscale",
  "data_nascita",
  "sesso",
  "email",
  "telefono",
  "indirizzo",
  "citta",
  "provincia",
  "cap",
  "taglia",
  "note",
  "data_iscrizione",
  "certificato_tipo",
  "certificato_emissione",
  "certificato_scadenza",
  "certificato_file",
  "documento_tipo",
  "documento_titolo",
  "documento_scadenza",
  "documento_file",
];

export function buildImportTemplate(): Buffer {
  const example = {
    nome: "Mario",
    cognome: "Rossi",
    codice_fiscale: "RSSMRA85M01H294X",
    data_nascita: "01/07/1985",
    sesso: "M",
    email: "mario.rossi@example.it",
    telefono: "3331234567",
    indirizzo: "Via Roma 1",
    citta: "Bellaria-Igea Marina",
    provincia: "RN",
    cap: "47814",
    taglia: "L",
    note: "Esempio da cancellare prima dell'import",
    data_iscrizione: "01/03/2026",
    certificato_tipo: "agonistico",
    certificato_emissione: "12/01/2026",
    certificato_scadenza: "12/01/2027",
    certificato_file: "RSSMRA85M01H294X_certificato.pdf",
    documento_tipo: "identita",
    documento_titolo: "Documento di identità",
    documento_scadenza: "31/12/2030",
    documento_file: "RSSMRA85M01H294X_identita.pdf",
  };
  const ws = XLSX.utils.json_to_sheet([example], { header: TEMPLATE_HEADERS });
  ws["!cols"] = TEMPLATE_HEADERS.map((h) => ({ wch: Math.max(14, h.length + 4) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Soci");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

function mapHeaders(headers: string[]): Record<string, string> {
  const normalized = headers.map((h) => ({ original: h, norm: normalizeKey(h) }));
  const map: Record<string, string> = {};
  for (const [field, synonyms] of Object.entries(FIELD_SYNONYMS)) {
    const found = normalized.find((h) => synonyms.includes(h.norm) || h.norm === field);
    if (found) map[field] = found.original;
  }
  return map;
}

function valueOf(row: Record<string, any>, map: Record<string, string>, field: string): any {
  const header = map[field];
  if (!header) return "";
  return row[header] ?? "";
}

function text(value: any): string {
  if (value instanceof Date) return parseDateFlexible(value);
  return String(value ?? "").trim();
}

function extractFiles(buffer: Buffer, name: string): { files: Map<string, { name: string; data: Buffer }>; isZip: boolean } {
  const files = new Map<string, { name: string; data: Buffer }>();
  const isZip = /\.zip$/i.test(name) || (buffer.length > 4 && buffer[0] === 0x50 && buffer[1] === 0x4b);
  if (isZip) {
    const unzipped = unzipSync(new Uint8Array(buffer));
    let total = 0;
    for (const [path, data] of Object.entries(unzipped)) {
      if (path.endsWith("/") || path.includes("__MACOSX/")) continue;
      const base = path.split("/").pop() || path;
      if (!base || base.startsWith("._") || base === ".DS_Store") continue;
      total += data.byteLength;
      if (total > 80 * 1024 * 1024) throw new Error("Archivio ZIP troppo grande (massimo 80 MB decompresso).");
      files.set(base.toLowerCase(), { name: base, data: Buffer.from(data) });
    }
  } else {
    const base = name.split(/[\\/]/).pop() || name;
    files.set(base.toLowerCase(), { name: base, data: buffer });
  }
  return { files, isZip };
}

function pickFile(files: Map<string, { name: string; data: Buffer }>, reference: string) {
  if (!reference) return null;
  const base = reference.split(/[\\/]/).pop()?.trim().toLowerCase() || "";
  if (!base) return null;
  return files.get(base) || null;
}

export async function importMembersAndDocuments(opts: {
  fileBuffer: Buffer;
  fileName: string;
  archiveBuffer?: Buffer | null;
  archiveName?: string;
  dryRun: boolean;
  updateExisting: boolean;
  actor: { userId: string; name: string };
  batchId?: string;
}): Promise<ImportResult> {
  const result: ImportResult = {
    ok: false,
    dryRun: opts.dryRun,
    fileName: opts.fileName,
    totalRows: 0,
    validRows: 0,
    importedMembers: 0,
    updatedMembers: 0,
    skippedMembers: 0,
    certificates: 0,
    documents: 0,
    errors: [],
    warnings: [],
    preview: [],
    missingFiles: [],
  };

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(opts.fileBuffer, { type: "buffer", cellDates: true });
  } catch {
    throw new Error("Il file non è un CSV o Excel valido.");
  }
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) throw new Error("Il foglio di calcolo è vuoto.");
  const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: "", raw: true });
  if (!rawRows.length) throw new Error("Nessuna riga trovata nel foglio.");
  if (rawRows.length > 500) throw new Error("Massimo 500 soci per importazione: dividi il file in più parti.");
  result.totalRows = rawRows.length;

  const headers = Object.keys(rawRows[0] || {});
  const map = mapHeaders(headers);
  if (!map.first_name && !map.last_name) {
    throw new Error("Colonne non riconosciute: servono almeno 'nome' e 'cognome'. Scarica il template per un formato valido.");
  }

  let files = new Map<string, { name: string; data: Buffer }>();
  if (opts.archiveBuffer && opts.archiveBuffer.length > 0) {
    const extracted = extractFiles(opts.archiveBuffer, opts.archiveName || "allegati.zip");
    files = extracted.files;
  }

  const parsed: ParsedRow[] = [];
  rawRows.forEach((raw, index) => {
    const rowNumber = index + 2;
    const warnings: string[] = [];
    const errors: string[] = [];
    const first_name = text(valueOf(raw, map, "first_name"));
    const last_name = text(valueOf(raw, map, "last_name"));
    if (!first_name) errors.push("Nome mancante");
    if (!last_name) errors.push("Cognome mancante");

    const birthRaw = valueOf(raw, map, "birth_date");
    const birth_date = birthRaw ? parseDateFlexible(birthRaw) : "";
    if (birthRaw && !birth_date) errors.push(`Data di nascita non valida: ${text(birthRaw)}`);

    const email = normalizeEmail(valueOf(raw, map, "email"));
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push(`Email non valida: ${email}`);

    const joinedRaw = valueOf(raw, map, "joined_on");
    const joined_on = joinedRaw ? parseDateFlexible(joinedRaw) : "";

    const certIssuedRaw = valueOf(raw, map, "cert_issued");
    const certExpiresRaw = valueOf(raw, map, "cert_expires");
    const cert_issued = certIssuedRaw ? parseDateFlexible(certIssuedRaw) : "";
    const cert_expires = certExpiresRaw ? parseDateFlexible(certExpiresRaw) : "";
    if (certIssuedRaw && !cert_issued) errors.push(`Emissione certificato non valida: ${text(certIssuedRaw)}`);
    if (certExpiresRaw && !cert_expires) errors.push(`Scadenza certificato non valida: ${text(certExpiresRaw)}`);
    if (cert_issued && cert_expires && cert_expires < cert_issued) warnings.push("Scadenza certificato precedente all'emissione");

    const docExpiresRaw = valueOf(raw, map, "doc_expires");
    const doc_expires = docExpiresRaw ? parseDateFlexible(docExpiresRaw) : "";
    if (docExpiresRaw && !doc_expires) warnings.push(`Scadenza documento non valida: ${text(docExpiresRaw)}`);

    const cert_file = text(valueOf(raw, map, "cert_file"));
    const doc_file = text(valueOf(raw, map, "doc_file"));
    if (cert_file && !pickFile(files, cert_file)) warnings.push(`File certificato non trovato: ${cert_file}`);
    if (doc_file && !pickFile(files, doc_file)) warnings.push(`File documento non trovato: ${doc_file}`);
    if (cert_file && /\.zip$/i.test(cert_file)) warnings.push("Il certificato deve essere un PDF o un'immagine, non uno ZIP");

    const tagsRaw = text(valueOf(raw, map, "tags"));
    const tags = tagsRaw
      ? tagsRaw.split(/[;,]/).map((t) => t.trim()).filter(Boolean)
      : [];

    parsed.push({
      rowNumber,
      first_name,
      last_name,
      fiscal_code: normalizeFiscalCode(valueOf(raw, map, "fiscal_code")),
      birth_date,
      gender: text(valueOf(raw, map, "gender")),
      email,
      phone: text(valueOf(raw, map, "phone")),
      address: text(valueOf(raw, map, "address")),
      city: text(valueOf(raw, map, "city")),
      province: text(valueOf(raw, map, "province")).toUpperCase(),
      postal_code: text(valueOf(raw, map, "postal_code")),
      country: text(valueOf(raw, map, "country")) || "Italia",
      jersey_size: text(valueOf(raw, map, "jersey_size")),
      tags,
      notes: text(valueOf(raw, map, "notes")),
      joined_on,
      cert_type: text(valueOf(raw, map, "cert_type")) || "agonistico",
      cert_issued,
      cert_expires,
      cert_file,
      doc_type: text(valueOf(raw, map, "doc_type")) || "documento",
      doc_title: text(valueOf(raw, map, "doc_title")),
      doc_expires,
      doc_file,
      warnings,
      errors,
    });
  });

  const valid = parsed.filter((p) => p.errors.length === 0);
  result.validRows = valid.length;
  for (const p of parsed) {
    for (const e of p.errors) result.errors.push({ row: p.rowNumber, message: e });
    for (const w of p.warnings) result.warnings.push({ row: p.rowNumber, message: w });
  }
  result.preview = parsed.slice(0, 25).map((p) => ({
    row: p.rowNumber,
    name: `${p.first_name} ${p.last_name}`.trim(),
    fiscal_code: p.fiscal_code,
    email: p.email,
    birth_date: p.birth_date,
    cert_expires: p.cert_expires,
    cert_file: p.cert_file,
    doc_file: p.doc_file,
    warnings: p.warnings,
    errors: p.errors,
  }));

  if (opts.dryRun) {
    result.ok = true;
    return result;
  }

  const now = new Date().toISOString();
  const before = await listAllRows("members", [], 5000).catch(() => []);
  const byCf: Record<string, any> = {};
  const byEmail: Record<string, any> = {};
  for (const m of before) {
    if (m.fiscal_code) byCf[normalizeFiscalCode(m.fiscal_code)] = m;
    if (m.email) byEmail[normalizeEmail(m.email)] = m;
  }

  let batchId: string | undefined = opts.batchId;
  if (batchId) {
    result.batchId = batchId;
  } else {
    try {
      const batch = await createRow("import_batches", {
        kind: "soci",
        file_name: opts.fileName,
        status: "in_corso",
        created_by: opts.actor.userId,
        created_at: now,
      });
      batchId = batch.$id;
      result.batchId = batchId;
    } catch {
      batchId = undefined;
    }
  }

  for (const p of valid) {
    try {
      const existing = (p.fiscal_code && byCf[p.fiscal_code]) || (p.email && byEmail[p.email]) || null;
      let memberId: string;
      if (existing) {
        if (!opts.updateExisting) {
          result.skippedMembers++;
          memberId = existing.$id;
        } else {
          const patch: Record<string, any> = { updated_at: now };
          for (const field of [
            "first_name",
            "last_name",
            "gender",
            "phone",
            "address",
            "city",
            "province",
            "postal_code",
            "country",
            "jersey_size",
            "joined_on",
          ] as const) {
            const value = (p as any)[field];
            if (value) patch[field] = value;
          }
          if (p.fiscal_code) patch.fiscal_code = p.fiscal_code;
          if (p.email) patch.email = p.email;
          if (p.birth_date) patch.birth_date = p.birth_date;
          if (p.notes) patch.notes = p.notes;
          if (p.tags.length) patch.tags = p.tags;
          await updateRow("members", existing.$id, patch);
          result.updatedMembers++;
          memberId = existing.$id;
          if (p.fiscal_code) byCf[p.fiscal_code] = { ...existing, ...patch };
          if (p.email) byEmail[p.email] = { ...existing, ...patch };
        }
      } else {
        const created = await createRow("members", {
          status: "attivo",
          first_name: p.first_name,
          last_name: p.last_name,
          fiscal_code: p.fiscal_code,
          birth_date: p.birth_date,
          gender: p.gender,
          email: p.email,
          phone: p.phone,
          address: p.address,
          city: p.city,
          province: p.province,
          postal_code: p.postal_code,
          country: p.country,
          jersey_size: p.jersey_size,
          tags: p.tags,
          notes: p.notes,
          joined_on: p.joined_on || todayInRome(),
          prefs: JSON.stringify(DEFAULT_MEMBER_PREFS),
          created_at: now,
          updated_at: now,
        });
        memberId = created.$id;
        result.importedMembers++;
        if (p.fiscal_code) byCf[p.fiscal_code] = created;
        if (p.email) byEmail[p.email] = created;
      }

      // Certificato medico
      if (p.cert_expires || p.cert_issued || p.cert_file) {
        const file = pickFile(files, p.cert_file);
        let uploaded: { fileId: string; name: string } | null = null;
        if (file) {
          uploaded = await uploadPrivateDocument(file.data, file.name);
        } else if (p.cert_file) {
          result.missingFiles.push(p.cert_file);
          result.warnings.push({ row: p.rowNumber, message: `Certificato non importato: file ${p.cert_file} mancante` });
        } else {
          result.warnings.push({ row: p.rowNumber, message: "Certificato importato senza file allegato" });
        }
        if (uploaded || p.cert_expires || p.cert_issued) {
          await createRow("medical_certificates", {
            member_id: memberId,
            cert_type: p.cert_type || "agonistico",
            issued_on: p.cert_issued || "",
            expires_on: p.cert_expires || "",
            doctor_name: "",
            file_id: uploaded?.fileId || "",
            file_name: uploaded?.name || "",
            mime_type: uploaded ? guessMime(uploaded.name) : "",
            review_status: "in_attesa",
            notes: `Importato da ${opts.fileName}`,
            uploaded_by: opts.actor.userId,
            uploaded_at: now,
          });
          result.certificates++;
        }
      }

      // Documento generico
      if (p.doc_file || p.doc_title) {
        const file = pickFile(files, p.doc_file);
        if (file) {
          const uploaded = await uploadPrivateDocument(file.data, file.name);
          await createRow("member_documents", {
            member_id: memberId,
            doc_type: p.doc_type || "documento",
            title: p.doc_title || file.name,
            file_id: uploaded.fileId,
            file_name: uploaded.name,
            mime_type: guessMime(uploaded.name),
            issued_on: "",
            expires_on: p.doc_expires || "",
            notes: `Importato da ${opts.fileName}`,
            uploaded_by: opts.actor.userId,
            uploaded_at: now,
          });
          result.documents++;
        } else if (p.doc_file) {
          result.missingFiles.push(p.doc_file);
          result.warnings.push({ row: p.rowNumber, message: `Documento non importato: file ${p.doc_file} mancante` });
        }
      }
    } catch (error) {
      result.errors.push({ row: p.rowNumber, message: `Importazione fallita: ${getErrorMessage(error)}` });
    }
  }

  result.missingFiles = Array.from(new Set(result.missingFiles));
  result.ok = true;
  if (batchId) {
    await updateRow("import_batches", batchId, {
      status: "completato",
      completed_at: new Date().toISOString(),
      stats: JSON.stringify({
        totalRows: result.totalRows,
        validRows: result.validRows,
        importedMembers: result.importedMembers,
        updatedMembers: result.updatedMembers,
        skippedMembers: result.skippedMembers,
        certificates: result.certificates,
        documents: result.documents,
        errors: result.errors.length,
        warnings: result.warnings.length,
      }),
    }).catch(() => undefined);
  }
  await logAudit({
    actorUserId: opts.actor.userId,
    actorName: opts.actor.name,
    action: "import.soci",
    entityType: "import_batch",
    entityId: batchId || "",
    summary: `Importati ${result.importedMembers} soci, aggiornati ${result.updatedMembers}, certificati ${result.certificates}, documenti ${result.documents}`,
  });
  return result;
}

export async function cleanupStaleImportFiles(maxAgeDays = 7): Promise<{ batches: number; files: number }> {
  const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
  const rows = await listAllRows("import_batches", [], 500).catch(() => []);
  let batches = 0;
  let files = 0;
  for (const row of rows) {
    if (!row.files) continue;
    const rawDate = String(row.created_at || row.$createdAt || "");
    const created = Date.parse(rawDate);
    if (!Number.isNaN(created) && created > cutoff) continue;
    let manifest: any = null;
    try {
      manifest = JSON.parse(String(row.files));
    } catch {
      manifest = null;
    }
    for (const item of [manifest?.sheet, manifest?.archive].filter(Boolean)) {
      if (!item?.fileId) continue;
      try {
        await deleteFileFromBucket(BUCKETS.documents, item.fileId);
        files++;
      } catch (error) {
        console.warn("[import] pulizia file temporaneo:", getErrorMessage(error));
      }
    }
    await updateRow("import_batches", row.$id, { files: "" }).catch(() => undefined);
    batches++;
  }
  return { batches, files };
}

export function guessMime(name: string): string {
  const ext = String(name || "").split(".").pop()?.toLowerCase() || "";
  switch (ext) {
    case "pdf":
      return "application/pdf";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "doc":
      return "application/msword";
    case "docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    default:
      return "application/octet-stream";
  }
}

export function importReportText(result: ImportResult): string {
  const rows: string[] = [];
  rows.push(`Importazione ${result.fileName} — ${result.dryRun ? "analisi" : "completata"}`);
  rows.push(`Righe: ${result.totalRows}, valide: ${result.validRows}`);
  if (!result.dryRun) {
    rows.push(`Soci creati: ${result.importedMembers}, aggiornati: ${result.updatedMembers}, saltati: ${result.skippedMembers}`);
    rows.push(`Certificati: ${result.certificates}, documenti: ${result.documents}`);
  }
  if (result.errors.length) {
    rows.push("", "Errori:");
    for (const e of result.errors) rows.push(`- Riga ${e.row}: ${e.message}`);
  }
  if (result.warnings.length) {
    rows.push("", "Avvisi:");
    for (const w of result.warnings.slice(0, 100)) rows.push(`- Riga ${w.row}: ${w.message}`);
  }
  return rows.join("\n");
}

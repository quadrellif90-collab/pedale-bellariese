import "server-only";
import ExcelJS from "exceljs";
import {
  createDoc,
  updateDoc,
  listAllDocs,
  getDoc,
  getBatch,
  orderBy,
  COLLECTIONS,
} from "@/lib/firebase/firestore";
import { uploadPrivateFile, deleteStoredFile } from "@/lib/storage";
import { logAudit } from "./audit";
import { extractFiles, pickFile } from "./import-parse";
import {
  normalizeImportPreset,
  resolveImportHeaders,
  simulateImportCounts,
  type ImportCountRow,
  type ImportMappedColumn,
  type ImportPresetId,
  type ImportSourcePresetId,
} from "./import-presets";
import { DEFAULT_MEMBER_PREFS, mergePrefs } from "./defaults";
import { legacyGuardianFields, memberGuardians, normalizeGuardians, primaryGuardian } from "./guardians";
import {
  formatDate,
  getErrorMessage,
  normalizeEmail,
  normalizeFiscalCode,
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
  guardian_name: string;
  guardian_fiscal_code: string;
  guardian_email: string;
  guardian_phone: string;
  card_number: string;
  group: string;
  season: string;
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

function guardiansFromImportedRow(p: ParsedRow) {
  return normalizeGuardians([
    {
      name: p.guardian_name,
      fiscalCode: p.guardian_fiscal_code,
      email: p.guardian_email,
      phone: p.guardian_phone,
    },
  ]);
}

function mergedImportedGuardians(existing: any, p: ParsedRow) {
  const hasRowGuardian = Boolean(p.guardian_name || p.guardian_fiscal_code || p.guardian_email || p.guardian_phone);
  if (!hasRowGuardian) return [];
  const current = memberGuardians(existing);
  if (!current.length) return guardiansFromImportedRow(p);
  const currentPrimary = primaryGuardian(current);
  const updatedPrimary = normalizeGuardians([
    {
      id: currentPrimary?.id || "",
      name: p.guardian_name || currentPrimary?.name || "",
      relation: currentPrimary?.relation || "",
      phone: p.guardian_phone || currentPrimary?.phone || "",
      email: p.guardian_email || currentPrimary?.email || "",
      fiscalCode: p.guardian_fiscal_code || currentPrimary?.fiscalCode || "",
      primary: true,
    },
  ]);
  const others = current.filter((guardian) => guardian.id !== currentPrimary?.id);
  return normalizeGuardians([...updatedPrimary, ...others]);
}

export type ImportPreviewRow = {
  row: number;
  name: string;
  fiscalCode: string;
  email: string;
  birthDate: string;
  certExpires: string;
  certFile: string;
  docFile: string;
  guardianName: string;
  cardNumber: string;
  group: string;
  season: string;
  warnings: string[];
  errors: string[];
};

export type ImportResult = {
  ok: boolean;
  dryRun: boolean;
  fileName: string;
  preset: ImportSourcePresetId;
  presetRequested: ImportPresetId;
  presetLabel: string;
  presetDetected: boolean;
  mappedColumns: ImportMappedColumn[];
  unmappedColumns: string[];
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

export async function buildImportTemplate(): Promise<Buffer> {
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
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Soci");
  ws.columns = TEMPLATE_HEADERS.map((h) => ({ header: h, key: h, width: Math.max(14, h.length + 4) }));
  ws.addRow(example);
  return Buffer.from(await wb.xlsx.writeBuffer());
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

export async function importMembersAndDocuments(opts: {
  fileBuffer: Buffer;
  fileName: string;
  archiveBuffer?: Buffer | null;
  archiveName?: string;
  dryRun: boolean;
  updateExisting: boolean;
  preset?: ImportPresetId;
  /** Soci già presenti passati dalla chiamata (usato dai test per l'anteprima). */
  existingMembers?: ImportCountRow[];
  actor: { userId: string; name: string };
  batchId?: string;
}): Promise<ImportResult> {
  const result: ImportResult = {
    ok: false,
    dryRun: opts.dryRun,
    fileName: opts.fileName,
    preset: "generic",
    presetRequested: normalizeImportPreset(opts.preset),
    presetLabel: "CSV/XLSX generico",
    presetDetected: false,
    mappedColumns: [],
    unmappedColumns: [],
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

  const rawRows: Record<string, any>[] = [];
  try {
    if (/\.csv$/i.test(opts.fileName)) {
      const textCsv = opts.fileBuffer.toString("utf8").replace(/^\uFEFF/, "");
      const firstLine = textCsv.split(/\r?\n/)[0] || "";
      const delimiter = firstLine.includes(";") && !firstLine.includes(",") ? ";" : ",";
      const rows: string[][] = [];
      let field = "";
      let row: string[] = [];
      let inQuotes = false;
      for (let i = 0; i < textCsv.length; i++) {
        const ch = textCsv[i];
        if (inQuotes) {
          if (ch === '"') {
            if (textCsv[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
          } else field += ch;
        } else if (ch === '"') inQuotes = true;
        else if (ch === delimiter) { row.push(field); field = ""; }
        else if (ch === "\n" || ch === "\r") {
          if (ch === "\r" && textCsv[i + 1] === "\n") i++;
          row.push(field); field = "";
          if (row.some((v) => v.trim() !== "")) rows.push(row);
          row = [];
        } else field += ch;
      }
      row.push(field);
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      const headers = (rows[0] || []).map((h) => h.trim());
      for (const values of rows.slice(1)) {
        const obj: Record<string, any> = {};
        headers.forEach((h, i) => { if (h) obj[h] = values[i] ?? ""; });
        rawRows.push(obj);
      }
    } else {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(opts.fileBuffer as any);
      const ws = wb.worksheets[0];
      if (!ws) throw new Error("vuoto");
      const headers: string[] = [];
      ws.eachRow((row, rowNumber) => {
        const values = (row.values as any[]).slice(1).map((v) => {
          if (v && typeof v === "object" && "result" in v) return v.result;
          if (v && typeof v === "object" && "text" in v) return v.text;
          return v;
        });
        if (rowNumber === 1) {
          values.forEach((v) => headers.push(String(v ?? "").trim()));
          return;
        }
        const obj: Record<string, any> = {};
        headers.forEach((h, i) => { if (h) obj[h] = values[i] ?? ""; });
        if (Object.values(obj).some((v) => String(v ?? "").trim() !== "")) rawRows.push(obj);
      });
    }
  } catch {
    throw new Error("Il file non è un CSV o Excel valido.");
  }
  if (!rawRows.length) throw new Error("Nessuna riga trovata nel foglio.");
  if (rawRows.length > 500) throw new Error("Massimo 500 soci per importazione: dividi il file in più parti.");
  result.totalRows = rawRows.length;

  const headers = Object.keys(rawRows[0] || {});
  const resolution = resolveImportHeaders(headers, opts.preset || "auto");
  result.preset = resolution.preset;
  result.presetRequested = resolution.requested;
  result.presetLabel = resolution.label;
  result.presetDetected = resolution.detected;
  result.mappedColumns = resolution.mappedHeaders;
  result.unmappedColumns = resolution.unmappedHeaders;
  const map = resolution.map;
  if (!map.first_name && !map.last_name) {
    throw new Error(
      `Colonne non riconosciute per il formato «${resolution.label}»: servono almeno 'nome' e 'cognome'. Scegli il formato di provenienza o scarica il template per un formato valido.`,
    );
  }
  if (result.unmappedColumns.length) {
    result.warnings.push({
      row: 1,
      message: `Colonne non riconosciute: ${result.unmappedColumns.slice(0, 12).join(", ")}${result.unmappedColumns.length > 12 ? "…" : ""}`,
    });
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

    const guardian_name = text(valueOf(raw, map, "guardian_name"));
    const guardian_fiscal_code = normalizeFiscalCode(valueOf(raw, map, "guardian_fiscal_code"));
    const guardian_email = normalizeEmail(valueOf(raw, map, "guardian_email"));
    if (guardian_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardian_email)) {
      warnings.push(`Email tutore non valida: ${guardian_email}`);
    }
    const guardian_phone = text(valueOf(raw, map, "guardian_phone"));
    const card_number = text(valueOf(raw, map, "card_number"));
    const group = text(valueOf(raw, map, "group"));
    const season = text(valueOf(raw, map, "season"));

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
    const baseNotes = text(valueOf(raw, map, "notes"));
    const presetNotes = [
      group ? `Gruppo: ${group}` : "",
      season ? `Stagione: ${season}` : "",
      card_number ? `Tessera: ${card_number}` : "",
    ].filter(Boolean).join(" · ");
    const notes = [baseNotes, presetNotes].filter(Boolean).join(" · ");

    parsed.push({
      rowNumber,
      first_name,
      last_name,
      fiscal_code: normalizeFiscalCode(valueOf(raw, map, "fiscal_code")),
      birth_date,
      gender: text(valueOf(raw, map, "gender")),
      email,
      phone: text(valueOf(raw, map, "phone")),
      guardian_name,
      guardian_fiscal_code,
      guardian_email,
      guardian_phone,
      card_number,
      group,
      season,
      address: text(valueOf(raw, map, "address")),
      city: text(valueOf(raw, map, "city")),
      province: text(valueOf(raw, map, "province")).toUpperCase(),
      postal_code: text(valueOf(raw, map, "postal_code")),
      country: text(valueOf(raw, map, "country")) || "Italia",
      jersey_size: text(valueOf(raw, map, "jersey_size")),
      tags,
      notes,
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
    fiscalCode: p.fiscal_code,
    email: p.email,
    birthDate: p.birth_date,
    certExpires: p.cert_expires,
    certFile: p.cert_file,
    docFile: p.doc_file,
    guardianName: p.guardian_name,
    cardNumber: p.card_number,
    group: p.group,
    season: p.season,
    warnings: p.warnings,
    errors: p.errors,
  }));

  if (opts.dryRun) {
    const existingMembers = opts.existingMembers ?? (await listAllDocs(COLLECTIONS.members, [], null, 5000).catch(() => []));
    const counts = simulateImportCounts(
      valid.map((p) => ({ fiscalCode: p.fiscal_code, email: p.email })),
      existingMembers.map((m: any) => ({ fiscalCode: m.fiscalCode, fiscal_code: m.fiscal_code, email: m.email })),
      opts.updateExisting,
    );
    result.importedMembers = counts.created;
    result.updatedMembers = counts.updated;
    result.skippedMembers = counts.skipped;
    result.ok = true;
    return result;
  }

  const now = new Date().toISOString();
  const before = await listAllDocs(COLLECTIONS.members, [], orderBy("createdAt", "desc"), 5000).catch(() => []);
  const byCf: Record<string, any> = {};
  const byEmail: Record<string, any> = {};
  for (const m of before) {
    if (m.fiscalCode) byCf[normalizeFiscalCode(m.fiscalCode)] = m;
    if (m.email) byEmail[normalizeEmail(m.email)] = m;
  }

  let batchId: string | undefined = opts.batchId;
  if (batchId) {
    result.batchId = batchId;
  } else {
    try {
      const batchIdCreated = await createDoc(COLLECTIONS.importBatches, {
        kind: "soci",
        fileName: opts.fileName,
        status: "in_corso",
        createdBy: opts.actor.userId,
      });
      batchId = batchIdCreated;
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
          memberId = existing.id;
        } else {
          const patch: Record<string, any> = { updatedAt: now };
          for (const field of [
            "firstName",
            "lastName",
            "gender",
            "phone",
            "address",
            "city",
            "province",
            "postalCode",
            "country",
            "jerseySize",
            "joinedOn",
          ] as const) {
            const value = (p as any)[field];
            if (value) patch[field] = value;
          }
          if (p.fiscal_code) patch.fiscalCode = p.fiscal_code;
          if (p.email) patch.email = p.email;
          if (p.birth_date) patch.birthDate = p.birth_date;
          const importedGuardians = mergedImportedGuardians(existing, p);
          if (importedGuardians.length) {
            patch.guardians = importedGuardians;
            const primaryFields = legacyGuardianFields(importedGuardians);
            patch.guardianName = primaryFields.guardianName;
            patch.guardianFiscalCode = primaryFields.guardianFiscalCode;
            patch.guardianEmail = primaryFields.guardianEmail;
            patch.guardianPhone = primaryFields.guardianPhone;
          } else {
            if (p.guardian_name) patch.guardianName = p.guardian_name;
            if (p.guardian_fiscal_code) patch.guardianFiscalCode = p.guardian_fiscal_code;
            if (p.guardian_email) patch.guardianEmail = p.guardian_email;
            if (p.guardian_phone) patch.guardianPhone = p.guardian_phone;
          }
          if (p.notes) patch.notes = p.notes;
          if (p.tags.length) patch.tags = p.tags;
          await updateDoc(COLLECTIONS.members, existing.id, patch);
          result.updatedMembers++;
          memberId = existing.id;
          if (p.fiscal_code) byCf[p.fiscal_code] = { ...existing, ...patch };
          if (p.email) byEmail[p.email] = { ...existing, ...patch };
        }
      } else {
        const importedGuardians = guardiansFromImportedRow(p);
        const createdId = await createDoc(COLLECTIONS.members, {
          status: "attivo",
          firstName: p.first_name,
          lastName: p.last_name,
          fiscalCode: p.fiscal_code,
          birthDate: p.birth_date,
          gender: p.gender,
          email: p.email,
          phone: p.phone,
          ...(importedGuardians.length ? { guardians: importedGuardians } : {}),
          guardianName: p.guardian_name,
          guardianFiscalCode: p.guardian_fiscal_code,
          guardianEmail: p.guardian_email,
          guardianPhone: p.guardian_phone,
          address: p.address,
          city: p.city,
          province: p.province,
          postalCode: p.postal_code,
          country: p.country,
          jerseySize: p.jersey_size,
          tags: p.tags,
          notes: p.notes,
          joinedOn: p.joined_on || todayInRome(),
          prefs: JSON.stringify(DEFAULT_MEMBER_PREFS),
        });
        memberId = createdId;
        result.importedMembers++;
        if (p.fiscal_code) byCf[p.fiscal_code] = { id: createdId };
        if (p.email) byEmail[p.email] = { id: createdId };
      }

      // Certificato medico
      if (p.cert_expires || p.cert_issued || p.cert_file) {
        const file = pickFile(files, p.cert_file);
        let uploaded: { fileId: string; name: string } | null = null;
        if (file) {
          uploaded = await uploadPrivateFile(file.data, file.name);
        } else if (p.cert_file) {
          result.missingFiles.push(p.cert_file);
          result.warnings.push({ row: p.rowNumber, message: `Certificato non importato: file ${p.cert_file} mancante` });
        } else {
          result.warnings.push({ row: p.rowNumber, message: "Certificato importato senza file allegato" });
        }
        if (uploaded || p.cert_expires || p.cert_issued) {
          await createDoc(COLLECTIONS.medicalCertificates, {
            memberId,
            certType: p.cert_type || "agonistico",
            issuedOn: p.cert_issued || "",
            expiresOn: p.cert_expires || "",
            doctorName: "",
            fileId: uploaded?.fileId || "",
            fileName: uploaded?.name || "",
            mimeType: uploaded ? guessMime(uploaded.name) : "",
            reviewStatus: "in_attesa",
            notes: `Importato da ${opts.fileName}`,
            uploadedBy: opts.actor.userId,
            uploadedAt: now,
          });
          result.certificates++;
        }
      }

      // Documento generico
      if (p.doc_file || p.doc_title) {
        const file = pickFile(files, p.doc_file);
        if (file) {
          const uploaded = await uploadPrivateFile(file.data, file.name);
          await createDoc(COLLECTIONS.memberDocuments, {
            memberId,
            docType: p.doc_type || "documento",
            title: p.doc_title || file.name,
            fileId: uploaded.fileId,
            fileName: uploaded.name,
            mimeType: guessMime(uploaded.name),
            issuedOn: "",
            expiresOn: p.doc_expires || "",
            notes: `Importato da ${opts.fileName}`,
            uploadedBy: opts.actor.userId,
            uploadedAt: now,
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
    await updateDoc(COLLECTIONS.importBatches, batchId, {
      status: "completato",
      completedAt: new Date().toISOString(),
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
  const rows = await listAllDocs(COLLECTIONS.importBatches, [], null, 500).catch(() => []);
  let batches = 0;
  let files = 0;
  for (const row of rows) {
    if (!row.files) continue;
    const created = Date.parse(String(row.createdAt || ""));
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
        await deleteStoredFile(item.fileId);
        files++;
      } catch (error) {
        console.warn("[import] pulizia file temporaneo:", getErrorMessage(error));
      }
    }
    await updateDoc(COLLECTIONS.importBatches, row.id, { files: "" }).catch(() => undefined);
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
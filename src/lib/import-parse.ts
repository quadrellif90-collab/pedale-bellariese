/**
 * Funzioni pure dell'importazione soci (nessuna dipendenza server): riconoscimento colonne
 * e lettura dei file allegati. Usate da `import.ts` e coperte dai test unitari.
 */
import { unzipSync } from "fflate";
import { normalizeKey } from "./utils";

export const FIELD_SYNONYMS: Record<string, string[]> = {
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

/** Associa a ogni campo interno l'intestazione presente nel foglio (la prima che corrisponde). */
export function mapHeaders(headers: string[]): Record<string, string> {
  const normalized = headers.map((h) => ({ original: h, norm: normalizeKey(h) }));
  const map: Record<string, string> = {};
  for (const [field, synonyms] of Object.entries(FIELD_SYNONYMS)) {
    const found = normalized.find((h) => synonyms.includes(h.norm) || h.norm === field);
    if (found) map[field] = found.original;
  }
  return map;
}

export type ExtractedFile = { name: string; data: Buffer };

/** Legge un archivio ZIP (o un singolo file) e restituisce i file indicizzati per nome minuscolo. */
export function extractFiles(buffer: Buffer, name: string): { files: Map<string, ExtractedFile>; isZip: boolean } {
  const files = new Map<string, ExtractedFile>();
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

/** Trova il file citato nel foglio (anche con percorso), confrontando solo il nome. */
export function pickFile(files: Map<string, ExtractedFile>, reference: string): ExtractedFile | null {
  if (!reference) return null;
  const base = reference.split(/[\\/]/).pop()?.trim().toLowerCase() || "";
  if (!base) return null;
  return files.get(base) || null;
}


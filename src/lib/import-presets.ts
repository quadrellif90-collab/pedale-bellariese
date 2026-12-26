/**
 * Preset di importazione soci per Golee, AssoFacile, TeamSystem e fogli
 * CSV/XLSX generici. Funzioni pure, nessun accesso a Firestore: riconoscono
 * il formato di provenienza dalle intestazioni, associano le colonne ai campi
 * interni dell'importazione e simulano i conteggi dell'anteprima.
 */
import { FIELD_SYNONYMS } from "./import-parse";
import { normalizeEmail, normalizeFiscalCode, normalizeKey } from "./utils";

export const IMPORT_PRESET_IDS = ["auto", "golee", "assofacile", "teamsystem", "generic"] as const;
export type ImportPresetId = (typeof IMPORT_PRESET_IDS)[number];
export type ImportSourcePresetId = Exclude<ImportPresetId, "auto">;

export type ImportPresetDefinition = {
  id: ImportSourcePresetId;
  label: string;
  description: string;
  aliases: Record<string, string[]>;
  signature: string[];
};

export type ImportPresetOption = {
  id: ImportPresetId;
  label: string;
  description: string;
};

/** Etichette leggibili dei campi interni, usate nel riepilogo delle colonne riconosciute. */
export const IMPORT_FIELD_LABELS: Record<string, string> = {
  first_name: "Nome",
  last_name: "Cognome",
  fiscal_code: "Codice fiscale",
  birth_date: "Data di nascita",
  gender: "Genere",
  email: "Email",
  phone: "Telefono",
  guardian_name: "Tutore",
  guardian_fiscal_code: "Codice fiscale tutore",
  guardian_email: "Email tutore",
  guardian_phone: "Telefono tutore",
  address: "Indirizzo",
  city: "Città",
  province: "Provincia",
  postal_code: "CAP",
  country: "Nazione",
  jersey_size: "Taglia",
  tags: "Tag",
  notes: "Note",
  joined_on: "Data iscrizione",
  cert_type: "Tipo certificato",
  cert_issued: "Emissione certificato",
  cert_expires: "Scadenza certificato",
  cert_file: "File certificato",
  doc_type: "Tipo documento",
  doc_title: "Titolo documento",
  doc_expires: "Scadenza documento",
  doc_file: "File documento",
  card_number: "Numero tessera",
  group: "Gruppo",
  season: "Stagione",
};

/** Sinonimi comuni oltre a quelli del template (tutore, tessera, gruppo, stagione e varianti). */
export const GENERIC_EXTRA_SYNONYMS: Record<string, string[]> = {
  first_name: ["nome_atleta", "nome_associato", "nome_tesserato", "nome_socio", "nome_associato_socio"],
  last_name: ["cognome_atleta", "cognome_associato", "cognome_tesserato", "cognome_socio"],
  fiscal_code: ["codice_fiscale_atleta", "codice_fiscale_associato", "codice_fiscale_tesserato", "cod_fiscale", "cod_fisc"],
  birth_date: ["data_nascita_atleta", "data_nascita_associato", "data_nascita_tesserato", "data_di_nascita"],
  email: ["email_atleta", "email_associato", "email_tesserato", "e_mail", "posta_elettronica"],
  phone: ["telefono_atleta", "telefono_associato", "telefono_tesserato", "cellulare_atleta", "cellulare_associato", "cellulare_tesserato", "recapito_telefonico"],
  guardian_name: ["tutore", "nome_tutore", "tutore_nome", "genitore", "nome_genitore", "genitore_nome", "referente", "contatto_tutore", "responsabile", "legale_rappresentante", "guardian_name"],
  guardian_fiscal_code: ["codice_fiscale_tutore", "cf_tutore", "tutore_codice_fiscale", "tutore_cf", "guardian_fiscal_code"],
  guardian_email: ["email_tutore", "mail_tutore", "tutore_email", "email_genitore", "genitore_email", "guardian_email"],
  guardian_phone: ["telefono_tutore", "cellulare_tutore", "tutore_telefono", "telefono_genitore", "genitore_telefono", "guardian_phone"],
  cert_expires: [
    "scadenza_certificato_medico",
    "certificato_medico_scadenza",
    "scadenza_visita_medica",
    "visita_medica_scadenza",
    "scadenza_visita",
    "certificato_scadenza",
    "data_scadenza_certificato",
    "certificato_medico",
    "certificato_scadenza_data",
    "cert_expires",
  ],
  joined_on: ["data_associazione", "data_tesseramento", "anno_iscrizione"],
  card_number: ["numero_tessera", "n_tessera", "num_tessera", "tessera", "tessera_numero", "tessera_federale", "numero_tessera_federale", "card_number", "numero_tessera_socio"],
  group: ["gruppo", "gruppo_socio", "gruppo_sportivo", "gruppo_atleta", "squadra", "categoria", "settore", "group", "team"],
  season: ["stagione", "stagione_sportiva", "anno_sportivo", "anno_sociale", "anno_associativo", "anno_agonistico", "stagione_iscrizione", "season"],
};

const GOLEE_ALIASES: Record<string, string[]> = {
  first_name: ["nome", "nome_atleta"],
  last_name: ["cognome", "cognome_atleta"],
  fiscal_code: ["codice_fiscale", "codice_fiscale_atleta", "cf"],
  birth_date: ["data_nascita", "data_nascita_atleta", "data_di_nascita"],
  gender: ["sesso", "genere"],
  email: ["email", "email_atleta", "e_mail"],
  phone: ["telefono", "telefono_atleta", "cellulare_atleta"],
  guardian_name: ["tutore", "nome_tutore", "contatto_genitore", "genitore"],
  guardian_email: ["email_tutore", "email_genitore"],
  guardian_phone: ["telefono_tutore", "telefono_genitore", "cellulare_tutore"],
  cert_expires: ["scadenza_certificato", "certificato_medico_scadenza", "scadenza_visita_medica"],
  card_number: ["numero_tessera", "tessera_federale", "numero_tessera_federale"],
  group: ["gruppo", "gruppo_atleta", "squadra"],
  season: ["stagione", "stagione_sportiva", "anno_sportivo"],
  joined_on: ["data_iscrizione", "socio_dal", "tesserato_dal"],
};

const ASSOFACILE_ALIASES: Record<string, string[]> = {
  first_name: ["nome", "nome_associato"],
  last_name: ["cognome", "cognome_associato"],
  fiscal_code: ["codice_fiscale", "codice_fiscale_associato", "cf"],
  birth_date: ["data_di_nascita", "data_nascita", "data_nascita_associato"],
  gender: ["sesso", "genere"],
  email: ["email", "e_mail", "email_associato", "posta_elettronica"],
  phone: ["telefono", "cellulare", "telefono_associato"],
  guardian_name: ["tutore", "legale_rappresentante", "nome_tutore"],
  guardian_fiscal_code: ["codice_fiscale_tutore", "cf_tutore"],
  guardian_email: ["email_tutore"],
  guardian_phone: ["telefono_tutore"],
  cert_expires: ["scadenza_certificato_medico", "scadenza_certificato", "scadenza_visita_medica"],
  card_number: ["numero_tessera", "tessera_associativa", "n_tessera"],
  group: ["gruppo", "categoria", "settore"],
  season: ["stagione", "anno_sociale", "anno_associativo"],
  joined_on: ["data_iscrizione", "data_associazione", "socio_dal"],
};

const TEAMSYSTEM_ALIASES: Record<string, string[]> = {
  first_name: ["nome", "nome_tesserato"],
  last_name: ["cognome", "cognome_tesserato"],
  fiscal_code: ["codice_fiscale", "codice_fiscale_tesserato", "cf"],
  birth_date: ["data_nascita", "data_di_nascita", "nascita"],
  gender: ["sesso", "genere"],
  email: ["email", "e_mail", "mail"],
  phone: ["telefono", "cellulare", "telefono_tesserato"],
  guardian_name: ["tutore", "nome_tutore", "responsabile", "genitore"],
  guardian_fiscal_code: ["codice_fiscale_tutore", "cf_tutore"],
  guardian_email: ["email_tutore"],
  guardian_phone: ["telefono_tutore"],
  cert_expires: ["scadenza_certificato", "scadenza_certificato_medico", "scadenza_visita"],
  card_number: ["numero_tessera", "tessera", "n_tessera", "numero_tessera_federale"],
  group: ["gruppo", "gruppo_sportivo", "squadra", "categoria"],
  season: ["stagione", "stagione_sportiva", "anno_agonistico"],
  joined_on: ["data_iscrizione", "data_tesseramento", "tesserato_dal"],
};

export const IMPORT_PRESETS: Record<ImportSourcePresetId, ImportPresetDefinition> = {
  golee: {
    id: "golee",
    label: "Golee",
    description: "Export soci di Golee con colonne atleta, tutore, certificato, tessera e gruppo.",
    aliases: GOLEE_ALIASES,
    signature: [
      "nome_atleta",
      "cognome_atleta",
      "data_nascita_atleta",
      "email_atleta",
      "telefono_atleta",
      "gruppo_atleta",
      "contatto_genitore",
      "scadenza_visita_medica",
      "tessera_federale",
    ],
  },
  assofacile: {
    id: "assofacile",
    label: "AssoFacile",
    description: "Export associati di AssoFacile con colonne socio, legale rappresentante, tessera e stagione.",
    aliases: ASSOFACILE_ALIASES,
    signature: [
      "nome_associato",
      "cognome_associato",
      "tessera_associativa",
      "anno_associativo",
      "legale_rappresentante",
      "data_associazione",
      "anno_sociale",
      "email_associato",
    ],
  },
  teamsystem: {
    id: "teamsystem",
    label: "TeamSystem",
    description: "Export tesserati di TeamSystem con colonne tesserato, responsabile, certificato e gruppo sportivo.",
    aliases: TEAMSYSTEM_ALIASES,
    signature: [
      "nome_tesserato",
      "cognome_tesserato",
      "codice_fiscale_tesserato",
      "data_tesseramento",
      "anno_agonistico",
      "gruppo_sportivo",
      "responsabile",
      "telefono_tesserato",
    ],
  },
  generic: {
    id: "generic",
    label: "CSV/XLSX generico",
    description: "Foglio CSV o Excel con intestazioni libere riconosciute per sinonimi (nome, cognome, codice fiscale, tutore, tessera, gruppo, stagione…).",
    aliases: {},
    signature: [],
  },
};

const SOURCE_PRESET_ORDER: ImportSourcePresetId[] = ["golee", "assofacile", "teamsystem"];

export const IMPORT_PRESET_OPTIONS: ImportPresetOption[] = [
  {
    id: "auto",
    label: "Riconoscimento automatico",
    description: "Deduce il formato di provenienza dalle intestazioni del foglio.",
  },
  ...SOURCE_PRESET_ORDER.map((id) => ({
    id,
    label: IMPORT_PRESETS[id].label,
    description: IMPORT_PRESETS[id].description,
  })),
  {
    id: "generic",
    label: IMPORT_PRESETS.generic.label,
    description: IMPORT_PRESETS.generic.description,
  },
];

/** Normalizza il preset scelto nel modulo (valori sconosciuti diventano «auto»). */
export function normalizeImportPreset(input: unknown): ImportPresetId {
  const value = String(input ?? "").trim().toLowerCase();
  return (IMPORT_PRESET_IDS as readonly string[]).includes(value) ? (value as ImportPresetId) : "auto";
}

export function importPresetLabel(input: unknown): string {
  const id = normalizeImportPreset(input);
  if (id === "auto") return "Riconoscimento automatico";
  return IMPORT_PRESETS[id].label;
}

export function importFieldLabel(field: string): string {
  return IMPORT_FIELD_LABELS[field] || field;
}

/** Riconosce il formato di provenienza dalle intestazioni: vince il preset con più colonne distintive. */
export function detectImportPreset(headers: string[]): ImportSourcePresetId {
  const normalized = new Set((headers || []).map((h) => normalizeKey(h)).filter(Boolean));
  let best: { id: ImportSourcePresetId; score: number } | null = null;
  let tied = false;
  for (const id of SOURCE_PRESET_ORDER) {
    const preset = IMPORT_PRESETS[id];
    const score = preset.signature.filter((column) => normalized.has(normalizeKey(column))).length;
    if (score <= 0) continue;
    if (!best || score > best.score) {
      best = { id, score };
      tied = false;
    } else if (score === best.score) {
      tied = true;
    }
  }
  return best && !tied ? best.id : "generic";
}

function normalizedSet(values: string[]): Set<string> {
  return new Set(values.map((value) => normalizeKey(value)).filter(Boolean));
}

/** Associa a ogni campo interno l'intestazione del foglio, unendo sinonimi generici e del preset. */
export function mapImportHeaders(headers: string[], presetInput?: unknown): Record<string, string> {
  const presetId = normalizeImportPreset(presetInput);
  const presetAliases = presetId === "auto" ? {} : IMPORT_PRESETS[presetId].aliases;
  const merged: Record<string, string[]> = {};
  for (const source of [FIELD_SYNONYMS, GENERIC_EXTRA_SYNONYMS, presetAliases]) {
    for (const [field, synonyms] of Object.entries(source)) {
      merged[field] = [...(merged[field] || []), ...synonyms];
    }
  }
  const normalized = (headers || [])
    .filter((header) => String(header ?? "").trim() !== "")
    .map((header) => ({ original: header, norm: normalizeKey(header) }));
  const map: Record<string, string> = {};
  for (const [field, synonyms] of Object.entries(merged)) {
    const candidates = normalizedSet([field, ...synonyms]);
    const found = normalized.find((header) => candidates.has(header.norm));
    if (found) map[field] = found.original;
  }
  return map;
}

export type ImportMappedColumn = { header: string; field: string; label: string };

export type ImportHeadersResolution = {
  requested: ImportPresetId;
  preset: ImportSourcePresetId;
  detected: boolean;
  label: string;
  map: Record<string, string>;
  mappedHeaders: ImportMappedColumn[];
  unmappedHeaders: string[];
  missingRequired: string[];
};

/** Risolve formato e colonne: con «auto» prova il riconoscimento, altrimenti usa il preset scelto. */
export function resolveImportHeaders(headers: string[], requestedInput?: unknown): ImportHeadersResolution {
  const requested = normalizeImportPreset(requestedInput);
  let preset: ImportSourcePresetId = "generic";
  let detected = false;
  if (requested === "auto") {
    const guessed = detectImportPreset(headers);
    if (guessed !== "generic") {
      preset = guessed;
      detected = true;
    }
  } else {
    preset = requested;
  }
  const map = mapImportHeaders(headers, preset);
  const mapByHeader = new Map<string, { field: string; label: string }>();
  for (const [field, header] of Object.entries(map)) {
    if (!mapByHeader.has(header)) mapByHeader.set(header, { field, label: importFieldLabel(field) });
  }
  const mappedHeaders: ImportMappedColumn[] = [];
  const unmappedHeaders: string[] = [];
  for (const header of headers || []) {
    if (!header || String(header).trim() === "") continue;
    const found = mapByHeader.get(header);
    if (found) mappedHeaders.push({ header, field: found.field, label: found.label });
    else if (!unmappedHeaders.includes(header)) unmappedHeaders.push(header);
  }
  const missingRequired = ["first_name", "last_name"].filter((field) => !map[field]);
  return {
    requested,
    preset,
    detected,
    label: IMPORT_PRESETS[preset].label,
    map,
    mappedHeaders,
    unmappedHeaders,
    missingRequired,
  };
}

export type ImportCountRow = { fiscalCode?: string; fiscal_code?: string; email?: string };

export type ImportPreviewCounts = { created: number; updated: number; skipped: number };

/**
 * Simula i conteggi dell'anteprima: per ogni riga valida dice se verrebbe
 * creato un nuovo socio, aggiornato o saltato (socio esistente per codice
 * fiscale o email, con aggiornamento disattivato), tenendo conto anche delle
 * righe ripetute nello stesso foglio.
 */
export function simulateImportCounts(
  rows: ImportCountRow[],
  existingMembers: ImportCountRow[] = [],
  updateExisting = true,
): ImportPreviewCounts {
  const identities = new Set<string>();
  const keysOf = (row: ImportCountRow) => {
    const cf = normalizeFiscalCode(row?.fiscalCode ?? row?.fiscal_code ?? "");
    const email = normalizeEmail(row?.email ?? "");
    return { cf, email };
  };
  const mark = (row: ImportCountRow) => {
    const { cf, email } = keysOf(row);
    if (cf) identities.add(`cf:${cf}`);
    if (email) identities.add(`email:${email}`);
  };
  const matches = (row: ImportCountRow) => {
    const { cf, email } = keysOf(row);
    return (Boolean(cf) && identities.has(`cf:${cf}`)) || (Boolean(email) && identities.has(`email:${email}`));
  };
  for (const member of existingMembers || []) mark(member);
  let created = 0;
  let updated = 0;
  let skipped = 0;
  for (const row of rows || []) {
    if (matches(row)) {
      if (updateExisting) updated++;
      else skipped++;
    } else {
      created++;
    }
    mark(row);
  }
  return { created, updated, skipped };
}

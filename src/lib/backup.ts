/**
 * Backup completo del club: formato del file ZIP (manifest, dati NDJSON,
 * file del bucket), lettura per anteprima e ripristino, regole della
 * pianificazione con il cron e fusione dei segreti di `settings/system`.
 * Funzioni pure, senza database né filesystem: le usano il server, la
 * procedura guidata nel browser e i test unitari.
 */

import { unzipSync } from "fflate";
import { redactSecrets } from "./export-redact";

export const BACKUP_FORMAT = "pedale-bellariese-backup";
export const BACKUP_VERSION = 1;
export const BACKUP_SECRET_PLACEHOLDER = "[rimosso nell'export]";
export const BACKUP_KEEP = 7;
export const BACKUP_MAX_RESTORE_BYTES = 120 * 1024 * 1024;
/** Tetto sul contenuto espanso: uno ZIP piccolo non deve espandersi senza limite (zip bomb). */
export const BACKUP_MAX_RESTORE_EXPANDED_BYTES = 360 * 1024 * 1024;
export const BACKUP_MAX_RESTORE_ENTRIES = 10000;

export const BACKUP_SCHEDULE_FREQUENCIES = ["off", "daily", "weekly"] as const;
export type BackupFrequency = (typeof BACKUP_SCHEDULE_FREQUENCIES)[number];

export function normalizeBackupFrequency(value: unknown): BackupFrequency {
  const raw = String(value ?? "").trim().toLowerCase();
  return (BACKUP_SCHEDULE_FREQUENCIES as readonly string[]).includes(raw) ? (raw as BackupFrequency) : "off";
}

export const BACKUP_INCLUDED = [
  "Tutti i dati database del club in data.ndjson (una riga JSON per documento, con la collezione): soci, certificati, tesseramenti, quote, eventi, iscrizioni, vestiario, comunicazioni, contenuti, impostazioni e registro attività.",
  "Tutti i file dell'archivio nel bucket nelle cartelle media/ (loghi, immagini) e documents/ (certificati, documenti), dentro files/ nello stesso ZIP.",
  "manifest.json con data, progetto, numero di documenti per collezione, elenco dei file e cosa è incluso o escluso.",
] as const;

export const BACKUP_EXCLUDED = [
  "Account e credenziali di Supabase Authentication (password, MFA, sessioni): restano nel progetto Supabase.",
  "Segreti interni e chiavi d'ambiente (cron_secret, webhook, coppia di chiavi VAPID pubblica+privata, chiave Admin, S3, SendGrid, Telegram): nel backup sono oscurati e il ripristino lascia quelli attuali del server, senza mai mescolare la chiave VAPID pubblica di un'installazione con la privata di un'altra.",
  "Regole e indici database: sono nel repository (supabase/migrations (RLS), supabase/migrations (indici)) e si pubblicano con «Distribuisci regole e indici».",
  "I backup pianificati precedenti nella cartella backups/ del bucket e i file legacy su Supabase Storage non migrati.",
] as const;

/**
 * Chiavi di `settings/system` che nel backup sono oscurate e non vanno
 * sovrascritte al ripristino. Include `vapid_public_key`: pubblica e privata
 * sono una coppia, ripristinare solo la pubblica dell'origine sulla privata
 * della destinazione romperebbe le notifiche push.
 */
const REDACTED_SETTING_KEYS = new Set([
  "cron_secret",
  "unsubscribe_secret",
  "unsubscribe_legacy_secret",
  "email_secret",
  "telegram_webhook_secret",
  "brevo_webhook_secret",
  "sendgrid_webhook_secret",
  "vapid_private_key",
  "vapid_public_key",
]);

export function isBackupSecretSettingKey(key: string): boolean {
  return REDACTED_SETTING_KEYS.has(key) || /(^|_)secret$/i.test(key) || /secret_?key$/i.test(key);
}

/** Riga dell'NDJSON di backup: via i campi interni `_`, segreti oscurati e, per
 *  `settings/system`, i segreti sostituiti con il segnaposto. */
export function backupStripedRow(collectionId: string, row: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(row || {})) {
    if (key.startsWith("_")) continue;
    out[key] = redactSecrets(value);
  }
  if (collectionId === "settings" && out.id === "system") {
    let parsed: any = out.value;
    if (typeof parsed === "string") {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        parsed = null;
      }
    }
    if (parsed && typeof parsed === "object") {
      for (const key of Object.keys(parsed)) {
        if (isBackupSecretSettingKey(key)) parsed[key] = BACKUP_SECRET_PLACEHOLDER;
      }
      out.value = JSON.stringify(parsed);
    }
  }
  return out;
}

export type BackupManifest = {
  format: string;
  version: number;
  created_at: string;
  project_id: string;
  generator: string;
  included: string[];
  excluded: string[];
  data: {
    file: string;
    tables: string[];
    counts: Record<string, number>;
    documents: number;
    errors: Array<{ table: string; message: string }>;
  };
  replace_collections?: string[];
  files: {
    folder: string;
    configured: boolean;
    count: number;
    bytes: number;
    keys: string[];
  };
};

export function validateBackupManifest(raw: unknown): BackupManifest | null {
  let value: any = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object") return null;
  if (value.format !== BACKUP_FORMAT) return null;
  if (Number(value.version) !== BACKUP_VERSION) return null;
  const data = value.data && typeof value.data === "object" ? value.data : {};
  const files = value.files && typeof value.files === "object" ? value.files : {};
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    created_at: String(value.created_at || ""),
    project_id: String(value.project_id || ""),
    generator: String(value.generator || "Pedale Bellariese"),
    included: Array.isArray(value.included) ? value.included.map(String) : [...BACKUP_INCLUDED],
    excluded: Array.isArray(value.excluded) ? value.excluded.map(String) : [...BACKUP_EXCLUDED],
    data: {
      file: String(data.file || "data.ndjson"),
      tables: Array.isArray(data.tables) ? data.tables.map(String) : [],
      counts: data.counts && typeof data.counts === "object" ? data.counts : {},
      documents: Number(data.documents || 0),
      errors: Array.isArray(data.errors) ? data.errors : [],
    },
    replace_collections: Array.isArray(value.replace_collections)
      ? Array.from(new Set(value.replace_collections.map(String).filter((name: string) => ["clothing_orders", "order_items"].includes(name))))
      : [],
    files: {
      folder: String(files.folder || "files"),
      configured: Boolean(files.configured),
      count: Number(files.count || 0),
      bytes: Number(files.bytes || 0),
      keys: Array.isArray(files.keys) ? files.keys.map(String) : [],
    },
  };
}

export type BackupZipLimits = {
  maxCompressedBytes?: number;
  maxExpandedBytes?: number;
  maxEntries?: number;
};

export type BackupZipEntryInfo = { name: string; originalSize: number };

/**
 * Valida l'elenco delle voci di uno ZIP di backup prima di decomprimerle:
 * numero voci, dimensione espansa totale, nomi duplicati o con percorso
 * (assoluto, `..`, backslash) non sono ammessi. Restituisce il messaggio
 * d'errore per l'operatore oppure null se l'archivio è accettabile.
 */
export function validateBackupZipEntries(
  entries: BackupZipEntryInfo[],
  limits: BackupZipLimits = {},
): string | null {
  const maxExpanded = limits.maxExpandedBytes ?? BACKUP_MAX_RESTORE_EXPANDED_BYTES;
  const maxEntries = limits.maxEntries ?? BACKUP_MAX_RESTORE_ENTRIES;
  if (entries.length > maxEntries) {
    return `Archivio con troppe voci (${entries.length}, massimo ${maxEntries}): non è un backup di questo gestionale.`;
  }
  const seen = new Set<string>();
  let expanded = 0;
  for (const entry of entries) {
    const name = String(entry.name || "");
    if (!name || name.startsWith("/") || name.includes("\\") || name.split("/").includes("..")) {
      return `Voce con percorso non valido nell'archivio: ${name || "(vuota)"}.`;
    }
    if (seen.has(name)) return `Voce duplicata nell'archivio: ${name}.`;
    seen.add(name);
    const size = Number(entry.originalSize);
    if (!Number.isFinite(size) || size < 0) return `Dimensione non valida per la voce ${name}.`;
    expanded += size;
    if (expanded > maxExpanded) {
      return `Contenuto espanso troppo grande (massimo ${Math.round(maxExpanded / (1024 * 1024))} MB): ripristino rifiutato.`;
    }
  }
  return null;
}

/**
 * Decomprime uno ZIP di backup con i limiti di ripristino: dimensione
 * compressa, voci e contenuto espanso vengono controllati dal filtro di
 * fflate prima di decomprimere la voce che sforerebbe. Lancia Error con il
 * messaggio per l'operatore; lo usano server e procedura guidata nel browser.
 */
export function unzipBackupZip(
  zipBytes: Uint8Array,
  limits: BackupZipLimits = {},
): Record<string, Uint8Array> {
  const maxCompressed = limits.maxCompressedBytes ?? BACKUP_MAX_RESTORE_BYTES;
  if (zipBytes.byteLength > maxCompressed) {
    throw new Error(`Backup troppo grande (massimo ${Math.round(maxCompressed / (1024 * 1024))} MB).`);
  }
  const infos: BackupZipEntryInfo[] = [];
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(new Uint8Array(zipBytes), {
      filter: (file) => {
        infos.push({ name: file.name, originalSize: file.originalSize });
        const error = validateBackupZipEntries(infos, limits);
        if (error) throw new Error(error);
        return true;
      },
    }) as Record<string, Uint8Array>;
  } catch (error) {
    if (error instanceof Error && /troppo|duplicata|percorso non valido|Dimensione non valida/.test(error.message)) {
      throw error;
    }
    throw new Error("Il file scelto non è un archivio ZIP valido.");
  }
  return entries;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Nome del file scaricato: backup-<progetto>-<YYYYMMDD-HHMM>.zip */
export function backupFileName(projectId: string, now: Date = new Date()): string {
  const project = String(projectId || "pedale-bellariese").replace(/[^a-z0-9-]+/gi, "-") || "pedale-bellariese";
  const stamp = `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}-${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}`;
  return `backup-${project}-${stamp}.zip`;
}

/** Chiave nel bucket del backup pianificato dal cron: backups/backup-YYYYMMDDTHHMMSSZ.zip */
export function scheduledBackupKey(now: Date = new Date()): string {
  const iso = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return `backups/backup-${iso}.zip`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Vero se il backup pianificato va eseguito adesso, in base all'ultimo tentativo. */
export function backupDue(frequency: unknown, lastAttemptAt: unknown, now: Date = new Date()): boolean {
  const freq = normalizeBackupFrequency(frequency);
  if (freq === "off") return false;
  const last = Date.parse(String(lastAttemptAt || ""));
  if (!Number.isFinite(last)) return true;
  const windowMs = (freq === "weekly" ? 7 : 1) * DAY_MS;
  return now.getTime() - last >= windowMs;
}

/** Chiavi dei backup pianificati da cancellare per tenere solo i più recenti. */
export function selectOldBackupKeys(keys: string[], keep: number = BACKUP_KEEP): string[] {
  const limit = Math.max(0, Math.floor(Number(keep) || 0));
  return [...(keys || [])].sort((a, b) => String(b).localeCompare(String(a))).slice(limit);
}

export type BackupNdjsonRow = { table: string; data: Record<string, any> };

export type ParsedBackupNdjson = {
  meta: Record<string, any> | null;
  end: Record<string, any> | null;
  rows: BackupNdjsonRow[];
  counts: Record<string, number>;
  errors: Array<{ table?: string; message: string }>;
  totalRows: number;
};

/** Legge un data.ndjson di backup: intestazione, righe documento, chiusura ed errori. */
export function parseBackupNdjson(text: string): ParsedBackupNdjson {
  const result: ParsedBackupNdjson = { meta: null, end: null, rows: [], counts: {}, errors: [], totalRows: 0 };
  for (const line of String(text || "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let item: any;
    try {
      item = JSON.parse(trimmed);
    } catch {
      result.errors.push({ message: "Riga non valida nel file NDJSON" });
      continue;
    }
    if (!item || typeof item !== "object") continue;
    if (item.type === "meta") result.meta = item;
    else if (item.type === "end") result.end = item;
    else if (item.type === "error") result.errors.push({ table: String(item.table || ""), message: String(item.message || "") });
    else if (item.type === "row") {
      const table = String(item.table || "");
      const data = item.data && typeof item.data === "object" ? item.data : null;
      if (!table || !data) {
        result.errors.push({ table, message: "Riga documento senza collezione o dati" });
        continue;
      }
      result.rows.push({ table, data });
      result.counts[table] = (result.counts[table] || 0) + 1;
      result.totalRows++;
    }
  }
  return result;
}

/** I timestamp database in JSON diventano { _seconds, _nanoseconds }. */
export function isBackupTimestamp(value: unknown): value is { _seconds: number; _nanoseconds: number } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return typeof v._seconds === "number" && typeof v._nanoseconds === "number";
}

/** Vero se un valore del backup contiene il segnaposto dei segreti oscurati. */
export function hasBackupPlaceholder(value: any): boolean {
  if (value === BACKUP_SECRET_PLACEHOLDER) return true;
  if (Array.isArray(value)) return value.some(hasBackupPlaceholder);
  if (value && typeof value === "object") return Object.values(value).some(hasBackupPlaceholder);
  return false;
}

/**
 * Unisce una riga del backup con il documento attuale: dove il backup ha il
 * segnaposto (segreti oscurati, per esempio `mfa` in `users`) restano i valori
 * attuali; il resto torna dal backup. I segnaposto senza valore attuale si tolgono.
 */
export function mergeRedactedPlaceholders(incoming: any, current: any): any {
  if (incoming === BACKUP_SECRET_PLACEHOLDER) return current === undefined ? undefined : current;
  if (Array.isArray(incoming)) {
    const currentArray = Array.isArray(current) ? current : [];
    return incoming
      .map((item, index) => mergeRedactedPlaceholders(item, currentArray[index]))
      .filter((item) => item !== undefined);
  }
  if (incoming && typeof incoming === "object") {
    const currentObject = current && typeof current === "object" && !Array.isArray(current) ? (current as Record<string, any>) : {};
    const out: Record<string, any> = {};
    for (const [key, value] of Object.entries(incoming)) {
      const merged = mergeRedactedPlaceholders(value, currentObject[key]);
      if (merged !== undefined) out[key] = merged;
    }
    return out;
  }
  return incoming;
}

/**
 * Unisce `settings/system` del backup con quello attuale: i segreti (coppia
 * VAPID inclusa) non si importano mai dal backup — nel file sono oscurati e
 * un valore reale presente in un vecchio backup non deve sostituire quello
 * del server, altrimenti cron/webhook cambierebbero in silenzio e la chiave
 * VAPID pubblica dell'origine finirebbe sulla privata della destinazione.
 * Restano i valori attuali; se il server non li ha ancora, la chiave si
 * rimuove e il bootstrap la rigenera (coppia VAPID compresa). Gli altri
 * campi tornano dal backup.
 */
export function mergeSystemSettingsForRestore(currentRaw: unknown, incomingRaw: unknown): Record<string, any> {
  const current = currentRaw && typeof currentRaw === "object" && !Array.isArray(currentRaw) ? (currentRaw as Record<string, any>) : {};
  const incoming = incomingRaw && typeof incomingRaw === "object" && !Array.isArray(incomingRaw) ? (incomingRaw as Record<string, any>) : {};
  const out: Record<string, any> = { ...incoming };
  for (const key of Object.keys(out)) {
    if (isBackupSecretSettingKey(key)) delete out[key];
  }
  for (const [key, value] of Object.entries(current)) {
    if (!isBackupSecretSettingKey(key)) continue;
    if (value !== undefined && value !== null && value !== "") out[key] = value;
  }
  return out;
}

/** ID esistenti da rimuovere quando una collezione ordini viene sostituita integralmente. */
export function staleRestoreIds(existingIds: string[], incomingIds: string[]): string[] {
  const incoming = new Set(incomingIds);
  return Array.from(new Set(existingIds)).filter((id) => !incoming.has(id));
}

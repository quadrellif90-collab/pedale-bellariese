import "server-only";
import { zipSync } from "fflate";
import { Timestamp, getDoc, setDoc, getBatch, docRef } from "./data/db";
import { COLLECTIONS } from "./data/collections";
import { getSetting, listAllDocs, setSetting } from "./data/db";
import { getSystemConfig } from "./notifications";
import { getStorageConfiguration } from "./storage-config";
import {
  deleteStoredObjectByKey,
  downloadStoredObject,
  listStoredObjects,
  putStoredObject,
} from "./object-storage";
import { isBackupKey, isStoredDocumentKey, isStoredMediaKey } from "./storage-keys";
import { invalidateContent } from "./content-cache";
import { logAudit } from "./audit";
import { getErrorMessage } from "./utils";
import {
  BACKUP_EXCLUDED,
  BACKUP_FORMAT,
  BACKUP_INCLUDED,
  BACKUP_KEEP,
  BACKUP_MAX_RESTORE_BYTES,
  BACKUP_VERSION,
  backupDue,
  backupFileName,
  backupStripedRow,
  hasBackupPlaceholder,
  isBackupTimestamp,
  mergeRedactedPlaceholders,
  mergeSystemSettingsForRestore,
  normalizeBackupFrequency,
  parseBackupNdjson,
  scheduledBackupKey,
  selectOldBackupKeys,
  staleRestoreIds,
  unzipBackupZip,
  validateBackupManifest,
  type BackupManifest,
} from "./backup";

const DEFAULT_PROJECT_ID = "pedale-bellariese";
const RESTORE_BATCH_SIZE = 400;

function projectIdOrFallback(): string {
  return DEFAULT_PROJECT_ID;
}

export type BackupDataSnapshot = {
  ndjson: string;
  tables: string[];
  counts: Record<string, number>;
  documents: number;
  errors: Array<{ table: string; message: string }>;
};

/** Costruisce il data.ndjson del backup con lo stesso formato dell'export completo. */
export async function buildBackupData(): Promise<BackupDataSnapshot> {
  const tables = Object.values(COLLECTIONS) as string[];
  const lines: string[] = [];
  const counts: Record<string, number> = {};
  const errors: Array<{ table: string; message: string }> = [];
  let documents = 0;
  lines.push(
    JSON.stringify({
      type: "meta",
      project_id: projectIdOrFallback(),
      exported_at: new Date().toISOString(),
      tables,
      counts: {},
    }),
  );
  for (const tableId of tables) {
    let rows: Record<string, any>[] = [];
    try {
      rows = await listAllDocs<Record<string, any>>(tableId, [], null, 100000);
    } catch (error) {
      const message = getErrorMessage(error);
      errors.push({ table: tableId, message });
      counts[tableId] = 0;
      lines.push(JSON.stringify({ type: "error", table: tableId, message }));
      continue;
    }
    counts[tableId] = rows.length;
    documents += rows.length;
    for (const row of rows) {
      lines.push(JSON.stringify({ type: "row", table: tableId, data: backupStripedRow(tableId, row) }));
    }
  }
  lines.push(JSON.stringify({ type: "end", exported_at: new Date().toISOString(), counts }));
  return { ndjson: `${lines.join("\n")}\n`, tables, counts, documents, errors };
}

export type BuiltBackup = {
  zip: Uint8Array;
  manifest: BackupManifest;
  fileName: string;
};

/**
 * Prepara il backup completo nello ZIP: manifest.json, data.ndjson e i file del
 * bucket in files/. Se l'archivio S3 non è configurato include solo i dati;
 * se è configurato ma non risponde, l'errore risale (il backup non risulta riuscito).
 */
export async function buildBackupZip(now: Date = new Date()): Promise<BuiltBackup> {
  const projectId = projectIdOrFallback();
  const data = await buildBackupData();
  const storageConfigured = Boolean(getStorageConfiguration().config);
  const entries: Record<string, any> = {};
  const fileKeys: string[] = [];
  let fileBytes = 0;
  if (storageConfigured) {
    const listed = [
      ...(await listStoredObjects("media/")),
      ...(await listStoredObjects("documents/")),
    ];
    for (const item of listed) {
      if (!isStoredMediaKey(item.key) && !isStoredDocumentKey(item.key)) continue;
      const file = await downloadStoredObject(item.key);
      const bytes = new Uint8Array(file.buffer);
      entries[`files/${item.key}`] = [bytes, { level: 0 }];
      fileKeys.push(item.key);
      fileBytes += bytes.byteLength;
    }
  }
  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    created_at: now.toISOString(),
    project_id: projectId,
    generator: "Pedale Bellariese — Gestione → Impostazioni → Backup",
    included: [...BACKUP_INCLUDED],
    excluded: [...BACKUP_EXCLUDED],
    data: {
      file: "data.ndjson",
      tables: data.tables,
      counts: data.counts,
      documents: data.documents,
      errors: data.errors,
    },
    files: {
      folder: "files",
      configured: storageConfigured,
      count: fileKeys.length,
      bytes: fileBytes,
      keys: fileKeys,
    },
  };
  const encoder = new TextEncoder();
  entries["manifest.json"] = [encoder.encode(JSON.stringify(manifest, null, 2)), { level: 6 }];
  entries["data.ndjson"] = [encoder.encode(data.ndjson), { level: 6 }];
  const zip = zipSync(entries as any, { level: 6 } as any) as Uint8Array;
  return { zip, manifest, fileName: backupFileName(projectId, now) };
}

/** Scarica il backup pianificato indicato da `settings/system.last_backup_key`. */
export async function downloadScheduledBackup(key: string): Promise<{ buffer: ArrayBuffer; contentType: string }> {
  return downloadStoredObject(key);
}

/** Segna in `settings/system` l'esito di un backup manuale scaricato dall'operatore. */
export async function recordManualBackup(input: {
  fileName: string;
  size: number;
  files: number;
  documents: number;
}): Promise<void> {
  const system = await getSystemConfig().catch(() => ({}));
  const at = new Date().toISOString();
  await setSetting("system", {
    ...system,
    last_backup_at: at,
    last_backup_attempt_at: at,
    last_backup_source: "manuale",
    last_backup_status: "ok",
    last_backup_error: "",
    last_backup_name: input.fileName,
    last_backup_size: input.size,
    last_backup_files: input.files,
    last_backup_documents: input.documents,
  });
}

export type ScheduledBackupOutcome = {
  ran: boolean;
  ok: boolean;
  message: string;
  key?: string;
  deleted?: number;
};

async function markScheduledBackupFailure(system: Record<string, any>, at: string, message: string): Promise<void> {
  await setSetting("system", {
    ...system,
    last_backup_attempt_at: at,
    last_backup_source: "pianificato",
    last_backup_status: "errore",
    last_backup_error: message,
  }).catch(() => undefined);
  await logAudit({
    action: "backup.errore",
    entityType: "backup",
    entityId: projectIdOrFallback(),
    summary: `Backup pianificato non riuscito: ${message}`,
  }).catch(() => undefined);
}

/**
 * Backup pianificato dal cron: se la frequenza in `settings/backup` è daily o
 * weekly e l'ultimo tentativo è più vecchio della finestra, salva lo ZIP in
 * `backups/` e cancella i più vecchi tenendone al massimo BACKUP_KEEP.
 */
export async function runScheduledBackupIfDue(now: Date = new Date()): Promise<ScheduledBackupOutcome> {
  const settings = await getSetting<any>("backup", {}).catch(() => ({}));
  const frequency = normalizeBackupFrequency(settings?.frequency);
  if (frequency === "off") {
    return { ran: false, ok: true, message: "Backup pianificato disattivato." };
  }
  const system = (await getSystemConfig().catch(() => ({}))) as Record<string, any>;
  const lastAttempt = system.last_backup_attempt_at || system.last_backup_at || "";
  if (!backupDue(frequency, lastAttempt, now)) {
    return { ran: false, ok: true, message: "Backup pianificato non ancora dovuto." };
  }
  const at = now.toISOString();
  if (!getStorageConfiguration().config) {
    const message = "Archivio file non configurato: il backup pianificato non può essere salvato nel bucket.";
    await markScheduledBackupFailure(system, at, message);
    return { ran: true, ok: false, message };
  }
  try {
    const built = await buildBackupZip(now);
    if (built.manifest.data.errors.length) {
      // Un backup con collezioni non lette non è un backup riuscito: non
      // salvarlo né segnarlo ok, altrimenti la ritenzione sostituirebbe
      // archivi buoni con uno incompleto.
      throw new Error(
        `Lettura non riuscita per ${built.manifest.data.errors.map((e) => e.table).join(", ")}: backup pianificato non salvato.`,
      );
    }
    if (built.zip.byteLength > BACKUP_MAX_RESTORE_BYTES) {
      throw new Error(
        `Backup di ${Math.round(built.zip.byteLength / (1024 * 1024))} MB oltre il limite di ripristino guidato (120 MB): non salvato nel bucket, scarica il backup manuale da Impostazioni → Backup e conservalo fuori dal provider.`,
      );
    }
    const key = scheduledBackupKey(now);
    await putStoredObject(key, built.zip, "application/zip");
    let deleted = 0;
    try {
      const listed = await listStoredObjects("backups/");
      const keys = Array.from(
        new Set([...listed.map((item) => item.key).filter((item) => isBackupKey(item)), key]),
      );
      const old = selectOldBackupKeys(keys, BACKUP_KEEP);
      for (const oldKey of old) {
        if (oldKey === key) continue;
        try {
          await deleteStoredObjectByKey(oldKey);
          deleted++;
        } catch (error) {
          console.warn("[backup] pulizia vecchi archivi:", getErrorMessage(error));
        }
      }
    } catch (error) {
      console.warn("[backup] elenco archivi:", getErrorMessage(error));
    }
    await setSetting("system", {
      ...system,
      last_backup_at: at,
      last_backup_attempt_at: at,
      last_backup_source: "pianificato",
      last_backup_status: "ok",
      last_backup_error: "",
      last_backup_key: key,
      last_backup_name: built.fileName,
      last_backup_size: built.zip.byteLength,
      last_backup_files: built.manifest.files.count,
      last_backup_documents: built.manifest.data.documents,
    });
    await logAudit({
      action: "backup.pianificato",
      entityType: "backup",
      entityId: projectIdOrFallback(),
      summary: `Backup pianificato salvato in ${key} (${built.manifest.data.documents} documenti, ${built.manifest.files.count} file)`,
    }).catch(() => undefined);
    return {
      ran: true,
      ok: true,
      message: `Backup pianificato salvato in ${key}.`,
      key,
      deleted,
    };
  } catch (error) {
    const message = getErrorMessage(error);
    await markScheduledBackupFailure(system, at, message);
    return { ran: true, ok: false, message };
  }
}

/** Riporta i timestamp JSON del backup ({ _seconds, _nanoseconds }) a Timestamp database. */
function reviveBackupValue(value: any): any {
  if (Array.isArray(value)) return value.map(reviveBackupValue);
  if (isBackupTimestamp(value)) return new Timestamp(value._seconds, value._nanoseconds);
  if (value && typeof value === "object") {
    const out: Record<string, any> = {};
    for (const [key, item] of Object.entries(value)) out[key] = reviveBackupValue(item);
    return out;
  }
  return value;
}

export type RestoreBackupOptions = { restoreData: boolean; restoreFiles: boolean };

export type RestoreBackupResult = {
  ok: boolean;
  error?: string;
  data: { documents: number; collections: number; skippedTables: string[]; skippedRows: number; deletedDocuments?: number } | null;
  files: { uploaded: number; skipped: number; failed: number } | null;
  warnings: string[];
};

function restoreFailure(message: string, warnings: string[] = []): RestoreBackupResult {
  return { ok: false, error: message, data: null, files: null, warnings };
}

/**
 * Ripristina un backup ZIP: i documenti database (con `settings/system` unito
 * a quello attuale per non perdere i segreti) e i file del bucket. Le collezioni
 * o le chiavi non riconosciute vengono saltate e segnalate tra gli avvisi.
 */
export async function restoreBackupZip(
  zipBytes: Uint8Array,
  options: RestoreBackupOptions,
  actor: { userId?: string; name?: string } = {},
): Promise<RestoreBackupResult> {
  const warnings: string[] = [];
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipBackupZip(zipBytes);
  } catch (error) {
    return restoreFailure(getErrorMessage(error));
  }
  const decoder = new TextDecoder();
  const manifestRaw = entries["manifest.json"];
  if (!manifestRaw) return restoreFailure("manifest.json mancante: non è un backup di questo gestionale.");
  const manifest = validateBackupManifest(decoder.decode(manifestRaw));
  if (!manifest) return restoreFailure("manifest.json non valido o versione del backup non supportata.");
  if (options.restoreFiles && !getStorageConfiguration().config) {
    return restoreFailure("Archivio file non configurato: impossibile ripristinare i file.");
  }

  const knownTables = new Set<string>(Object.values(COLLECTIONS) as string[]);
  let dataResult: RestoreBackupResult["data"] = null;
  let filesResult: RestoreBackupResult["files"] = null;
  // Conteggi parziali: se una scrittura fallisce a metà, il risultato deve
  // dire cosa è già stato scritto (il ripristino non è transazionale).
  let partialDocuments = 0;
  const partialTables = new Set<string>();
  let restoreError = "";

  try {
  if (options.restoreData) {
    const dataFile = manifest.data.file || "data.ndjson";
    const dataEntry = entries[dataFile];
    if (!dataEntry) return restoreFailure(`File ${dataFile} mancante nello ZIP.`);
    const parsed = parseBackupNdjson(decoder.decode(dataEntry));
    const skippedTables = new Set<string>();
    const touchedTables = new Set<string>();
    let skippedRows = 0;
    let documents = 0;
    let systemIncoming: Record<string, any> | null = null;
    const pending: Array<{ table: string; id: string; data: Record<string, any> }> = [];
    for (const row of parsed.rows) {
      if (!knownTables.has(row.table)) {
        skippedTables.add(row.table);
        skippedRows++;
        continue;
      }
      const id = String(row.data?.id ?? "").trim();
      if (!id) {
        skippedRows++;
        warnings.push(`Documento senza id ignorato in ${row.table}.`);
        continue;
      }
      const rest: Record<string, any> = { ...row.data };
      delete rest.id;
      if (row.table === "settings" && id === "system") {
        let incoming: any = rest.value;
        if (typeof incoming === "string") {
          try {
            incoming = JSON.parse(incoming);
          } catch {
            incoming = null;
          }
        }
        if (incoming && typeof incoming === "object" && !Array.isArray(incoming)) {
          systemIncoming = incoming;
        } else {
          warnings.push("settings/system non leggibile nel backup: resta quello attuale.");
        }
        continue;
      }
      let prepared: any = rest;
      if (hasBackupPlaceholder(rest)) {
        const currentData = await getDoc(row.table, id).catch(() => null) || {};
        prepared = mergeRedactedPlaceholders(rest, currentData);
      }
      pending.push({ table: row.table, id, data: reviveBackupValue(prepared) });
    }
    if (systemIncoming) {
      const currentSystem = await getSetting<any>("system", {}).catch(() => ({}));
      const merged = mergeSystemSettingsForRestore(currentSystem || {}, systemIncoming);
      // Scrittura senza merge: setSetting fonde le mappe e lascerebbe i campi
      // non presenti nel backup (per esempio last_backup_*); i segreti attuali
      // sono già stati riportati in `merged` da mergeSystemSettingsForRestore.
      await setDoc("settings", "system", { value: merged });
      documents++;
      partialDocuments = documents;
      touchedTables.add("settings");
      partialTables.add("settings");
    }
    for (let i = 0; i < pending.length; i += RESTORE_BATCH_SIZE) {
      const chunk = pending.slice(i, i + RESTORE_BATCH_SIZE);
      const batch = getBatch();
      for (const item of chunk) {
        batch.set(docRef(item.table, item.id), item.data);
        touchedTables.add(item.table);
      }
      await batch.commit();
      documents += chunk.length;
      partialDocuments = documents;
      for (const item of chunk) partialTables.add(item.table);
    }
    let deletedDocuments = 0;
    const replaceCollections = manifest.replace_collections || [];
    if (replaceCollections.length) {
      if (parsed.errors.length || skippedRows) {
        warnings.push("Sostituzione collezioni ordini non eseguita: il file contiene righe non valide o saltate.");
      } else {
        for (const table of replaceCollections) {
          const incomingIds = pending.filter((item) => item.table === table).map((item) => item.id);
          const existing = await listAllDocs<Record<string, any>>(table, [], null, 100000);
          const staleIds = staleRestoreIds(existing.map((row) => String(row.id || "")).filter(Boolean), incomingIds);
          for (let i = 0; i < staleIds.length; i += RESTORE_BATCH_SIZE) {
            const batch = getBatch();
            for (const id of staleIds.slice(i, i + RESTORE_BATCH_SIZE)) batch.delete(docRef(table, id));
            await batch.commit();
          }
          deletedDocuments += staleIds.length;
          touchedTables.add(table);
        }
        if (deletedDocuments) warnings.push(`Sostituzione ordini: rimossi ${deletedDocuments} documenti eccedenti.`);
      }
    }
    if (skippedTables.size) {
      warnings.push(`Collezioni non riconosciute ignorate: ${Array.from(skippedTables).join(", ")}.`);
    }
    for (const error of parsed.errors.slice(0, 10)) {
      warnings.push(`Riga NDJSON non valida${error.table ? ` (${error.table})` : ""}: ${error.message}`);
    }
    if (parsed.errors.length > 10) warnings.push(`Altre ${parsed.errors.length - 10} righe NDJSON non valide.`);
    dataResult = {
      documents,
      collections: touchedTables.size,
      skippedTables: Array.from(skippedTables),
      skippedRows,
      deletedDocuments,
    };
  }

  if (options.restoreFiles) {
    let uploaded = 0;
    let skipped = 0;
    let failed = 0;
    for (const [path, bytes] of Object.entries(entries)) {
      if (!path.startsWith("files/")) continue;
      const key = path.slice("files/".length);
      if (!isStoredMediaKey(key) && !isStoredDocumentKey(key)) {
        skipped++;
        continue;
      }
      try {
        await putStoredObject(key, bytes);
        uploaded++;
      } catch (error) {
        failed++;
        if (failed <= 5) warnings.push(`File ${key} non ripristinato: ${getErrorMessage(error)}`);
      }
    }
    if (failed > 5) warnings.push(`Altri ${failed - 5} file non ripristinati.`);
    filesResult = { uploaded, skipped, failed };
  }
  } catch (error) {
    restoreError = getErrorMessage(error);
    warnings.push(`Ripristino interrotto: ${restoreError}`);
    if (options.restoreData && !dataResult) {
      dataResult = {
        documents: partialDocuments,
        collections: partialTables.size,
        skippedTables: [],
        skippedRows: 0,
        deletedDocuments: 0,
      };
    }
  }

  if (options.restoreData || options.restoreFiles) invalidateContent();
  const parts: string[] = [];
  if (dataResult) parts.push(`${dataResult.documents} documenti`);
  if (filesResult) parts.push(`${filesResult.uploaded} file`);
  await logAudit({
    actorUserId: actor.userId,
    actorName: actor.name,
    action: "backup.ripristino",
    entityType: "backup",
    entityId: manifest.project_id || projectIdOrFallback(),
    summary: `Ripristino da backup del ${manifest.created_at || "?"}: ${parts.join(", ") || "nessuna modifica"}${restoreError ? ` (interrotto: ${restoreError})` : filesResult?.failed ? ` (${filesResult.failed} file non ripristinati)` : ""}`,
  }).catch(() => undefined);

  // File non caricati o interruzione a metà: ripristino parziale, non riuscito.
  if (restoreError) {
    return { ok: false, error: `Ripristino parziale: ${restoreError}`, data: dataResult, files: filesResult, warnings };
  }
  if (filesResult && filesResult.failed > 0) {
    return {
      ok: false,
      error: `Ripristino parziale: ${filesResult.failed} file non ripristinati (dati già scritti).`,
      data: dataResult,
      files: filesResult,
      warnings,
    };
  }
  return { ok: true, data: dataResult, files: filesResult, warnings };
}

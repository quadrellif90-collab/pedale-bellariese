import "server-only";
import crypto from "node:crypto";
import zlib from "node:zlib";
import * as webpush from "web-push";
import { Query } from "node-appwrite";
import {
  adminFunctions,
  adminStorage,
  adminTables,
  countRows,
  createRow,
  getRowSafe,
  getSetting,
  isAppwriteConfigured,
  setSetting,
} from "./server";
import { BUCKETS, DATABASE_ID, TABLES, TICK_FUNCTION_ID, type ColumnDef, type TableDef } from "./schema";
import { DEFAULT_EMAIL, DEFAULT_PAGES, DEFAULT_REMINDERS, DEFAULT_SITE, DEFAULT_TELEGRAM } from "../defaults";
import { ROLE_PRESETS } from "../permissions";
import { describeCronSchedule, getCronSchedule } from "../deploy-config";
import { getErrorMessage, randomToken } from "../utils";

export type BootstrapResult = {
  ok: boolean;
  configured: boolean;
  warnings: string[];
  tables?: number;
};

let readyPromise: Promise<BootstrapResult> | null = null;
let lastFailureAt = 0;
let lastResult: BootstrapResult | null = null;

export function ensureAppReady(): Promise<BootstrapResult> {
  if (!isAppwriteConfigured()) {
    return Promise.resolve({ ok: false, configured: false, warnings: ["Appwrite non configurato"] });
  }
  const now = Date.now();
  if (readyPromise && lastResult?.ok) return readyPromise;
  if (readyPromise && now - lastFailureAt < 20000) return readyPromise;
  readyPromise = runBootstrap()
    .then((result) => {
      lastResult = result;
      if (!result.ok) lastFailureAt = Date.now();
      return result;
    })
    .catch((error) => {
      lastFailureAt = Date.now();
      lastResult = { ok: false, configured: true, warnings: [getErrorMessage(error)] };
      return lastResult;
    });
  return readyPromise;
}

export function getBootstrapSnapshot(): BootstrapResult | null {
  return lastResult;
}

const MIME_EXTENSIONS = ["pdf", "jpg", "jpeg", "png", "webp", "svg", "doc", "docx", "zip", "csv", "xls", "xlsx"];
const MEDIA_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "svg"];

/**
 * Crea i bucket mancanti.
 *
 * Sul piano Appwrite Cloud Free Ã¨ disponibile un solo bucket: documenti e immagini
 * convivono nel bucket `files`, con `fileSecurity` attivo. I documenti si caricano
 * senza permessi (privati), le immagini con `read("any")` a livello di file: cosÃ¬
 * un certificato non diventa pubblico solo perchÃ© sta nello stesso bucket.
 * Se `APPWRITE_BUCKET_DOCUMENTS` e `APPWRITE_BUCKET_MEDIA` sono diversi (piano a
 * pagamento o self-hosted) si creano due bucket separati come prima.
 */
async function ensureBuckets(warnings: string[]) {
  const storage = adminStorage();
  let existing: any[] = [];
  try {
    const res = await storage.listBuckets();
    existing = res.buckets || [];
  } catch (error) {
    warnings.push(`Bucket: ${getErrorMessage(error)}`);
  }
  const existingIds = new Set(existing.map((b: any) => b.$id));

  const shared = BUCKETS.documents === BUCKETS.media;
  try {
    if (!existingIds.has(BUCKETS.documents)) {
      await storage.createBucket({
        bucketId: BUCKETS.documents,
        name: shared ? "File del sito e documenti privati" : "Documenti privati",
        permissions: [],
        fileSecurity: true,
        enabled: true,
        maximumFileSize: 25_000_000,
        allowedFileExtensions: shared ? MIME_EXTENSIONS : MIME_EXTENSIONS.filter((e) => !MEDIA_EXTENSIONS.includes(e)),
      });
    }
  } catch (error: any) {
    if (error?.code !== 409) warnings.push(`Bucket documenti: ${getErrorMessage(error)}`);
  }

  if (shared) return;

  try {
    if (!existingIds.has(BUCKETS.media)) {
      await storage.createBucket({
        bucketId: BUCKETS.media,
        name: "Immagini pubbliche",
        permissions: ['read("any")'],
        fileSecurity: false,
        enabled: true,
        maximumFileSize: 10_000_000,
        allowedFileExtensions: MEDIA_EXTENSIONS,
      });
    }
  } catch (error: any) {
    if (error?.code !== 409) warnings.push(`Bucket media: ${getErrorMessage(error)}`);
  }
}

async function ensureDatabase(warnings: string[]) {
  const tables = adminTables();
  try {
    await tables.get({ databaseId: DATABASE_ID });
  } catch (error: any) {
    if (error?.code === 404) {
      await tables.create({
        databaseId: DATABASE_ID,
        name: "Pedale Bellariese",
        enabled: true,
        description: "Database del gestionale e del sito Pedale Bellariese",
      });
    } else {
      throw error;
    }
  }
}

async function createColumn(tables: any, tableId: string, col: ColumnDef) {
  const base = {
    databaseId: DATABASE_ID,
    tableId,
    key: col.key,
    required: Boolean(col.required),
    array: Boolean(col.array),
  };
  switch (col.type) {
    case "varchar":
      return tables.createVarcharColumn({ ...base, size: col.size || 255 });
    case "text":
      return tables.createTextColumn(base);
    case "longtext":
      return tables.createLongtextColumn(base);
    case "integer":
      return tables.createIntegerColumn(base);
    case "boolean":
      return tables.createBooleanColumn(base);
    case "datetime":
      return tables.createDatetimeColumn(base);
    default:
      throw new Error(`Tipo colonna non supportato: ${(col as any).type}`);
  }
}

async function ensureTable(def: TableDef, warnings: string[]) {
  const tables = adminTables();
  let exists = true;
  try {
    await tables.getTable({ databaseId: DATABASE_ID, tableId: def.id });
  } catch (error: any) {
    if (error?.code === 404) {
      exists = false;
    } else {
      throw error;
    }
  }
  if (!exists) {
    try {
      await tables.createTable({
        databaseId: DATABASE_ID,
        tableId: def.id,
        name: def.name,
        permissions: [],
        rowSecurity: false,
        enabled: true,
      });
    } catch (error: any) {
      if (error?.code !== 409) throw error;
    }
  }

  let existingColumns = new Set<string>();
  try {
    const res = await tables.listColumns({ databaseId: DATABASE_ID, tableId: def.id });
    existingColumns = new Set((res.columns || []).map((c: any) => c.key));
  } catch (error) {
    warnings.push(`Colonne ${def.id}: ${getErrorMessage(error)}`);
  }

  for (const col of def.columns) {
    if (existingColumns.has(col.key)) continue;
    try {
      await createColumn(tables, def.id, col);
    } catch (error: any) {
      if (error?.code !== 409) {
        warnings.push(`Colonna ${def.id}.${col.key}: ${getErrorMessage(error)}`);
      }
    }
  }

  let existingIndexes = new Set<string>();
  try {
    const res = await tables.listIndexes({ databaseId: DATABASE_ID, tableId: def.id });
    existingIndexes = new Set((res.indexes || []).map((idx: any) => idx.key));
  } catch (error) {
    warnings.push(`Indici ${def.id}: ${getErrorMessage(error)}`);
  }
  for (const idx of def.indexes) {
    if (existingIndexes.has(idx.key)) continue;
    try {
      await tables.createIndex({
        databaseId: DATABASE_ID,
        tableId: def.id,
        key: idx.key,
        type: idx.type as any,
        columns: idx.columns,
      });
    } catch (error: any) {
      if (error?.code !== 409) warnings.push(`Indice ${def.id}.${idx.key}: ${getErrorMessage(error)}`);
    }
  }
}

async function runPool<T>(items: T[], concurrency: number, worker: (item: T) => Promise<void>) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      await worker(items[index]);
    }
  });
  await Promise.all(runners);
}

async function seedRoles(warnings: string[]) {
  for (const preset of ROLE_PRESETS) {
    const existing = await getRowSafe("roles", preset.slug);
    if (!existing) {
      try {
        await createRow(
          "roles",
          {
            name: preset.name,
            slug: preset.slug,
            description: preset.description,
            is_system: true,
            sort_order: preset.sortOrder,
          },
          preset.slug,
        );
      } catch (error: any) {
        if (error?.code !== 409) warnings.push(`Ruolo ${preset.slug}: ${getErrorMessage(error)}`);
      }
    }
    try {
      const count = await countRows("role_permissions", [Query.equal("role_id", [preset.slug])]);
      if (count === 0 && preset.permissions.length > 0) {
        for (const permission of preset.permissions) {
          await createRow("role_permissions", { role_id: preset.slug, permission }).catch((error: any) => {
            if (error?.code !== 409) warnings.push(`Permesso ${preset.slug}/${permission}: ${getErrorMessage(error)}`);
          });
        }
      }
    } catch (error) {
      warnings.push(`Permessi ${preset.slug}: ${getErrorMessage(error)}`);
    }
  }
}

async function seedMembershipTypes(warnings: string[]) {
  try {
    const types = await countRows("membership_types");
    if (types > 0) return;
    const defaults = [
      { name: "Ordinario", code: "ordinario", default_fee_cents: 0, sort_order: 1 },
      { name: "Under 23", code: "under23", default_fee_cents: 0, sort_order: 2 },
      { name: "Giovanile", code: "giovanile", default_fee_cents: 0, sort_order: 3 },
      { name: "Sostenitore", code: "sostenitore", default_fee_cents: 0, sort_order: 4 },
    ];
    for (const t of defaults) {
      await createRow("membership_types", { ...t, active: true });
    }
  } catch (error) {
    warnings.push(`Tipi tesseramento: ${getErrorMessage(error)}`);
  }
}

/** Lunghezza in byte dei segreti interni: unica fonte per bootstrap e rotazione. */
export const SECRET_BYTES = {
  cron: 24,
  unsubscribe: 24,
  telegram_webhook: 20,
  brevo_webhook: 20,
} as const;

export type SystemSecretKey = keyof typeof SECRET_BYTES;

export function generateSystemSecret(key: SystemSecretKey): string {
  return randomToken(SECRET_BYTES[key]);
}

/**
 * Genera i segreti interni mancanti nella riga `settings/system`.
 * Usato dal bootstrap e dalla rotazione da Impostazioni â†’ Segreti di sistema.
 * Le chiavi VAPID non vengono rigenerate qui: la rotazione invaliderebbe tutte le sottoscrizioni push.
 */
export function seedSystemSecrets(system: Record<string, any>): boolean {
  let changed = false;
  if (!system.cron_secret) {
    system.cron_secret = generateSystemSecret("cron");
    changed = true;
  }
  if (!system.unsubscribe_secret) {
    system.unsubscribe_secret = generateSystemSecret("unsubscribe");
    changed = true;
  }
  if (!system.telegram_webhook_secret) {
    system.telegram_webhook_secret = generateSystemSecret("telegram_webhook");
    changed = true;
  }
  if (!system.brevo_webhook_secret) {
    system.brevo_webhook_secret = generateSystemSecret("brevo_webhook");
    changed = true;
  }
  return changed;
}

async function seedSettings(warnings: string[]) {
  if (!(await getRowSafe("settings", "site"))) await setSetting("site", DEFAULT_SITE);
  if (!(await getRowSafe("settings", "email"))) await setSetting("email", DEFAULT_EMAIL);
  if (!(await getRowSafe("settings", "telegram"))) await setSetting("telegram", DEFAULT_TELEGRAM);
  if (!(await getRowSafe("settings", "reminders"))) await setSetting("reminders", DEFAULT_REMINDERS);

  let system = await getSetting<any>("system", {});
  let changed = seedSystemSecrets(system);
  if (!system.vapid_public_key || !system.vapid_private_key) {
    try {
      const keys = webpush.generateVAPIDKeys();
      system.vapid_public_key = keys.publicKey;
      system.vapid_private_key = keys.privateKey;
      changed = true;
    } catch (error) {
      warnings.push(`Chiavi VAPID: ${getErrorMessage(error)}`);
    }
  }
  system.last_bootstrap_at = new Date().toISOString();
  await setSetting("system", { ...system, _written: undefined });
  return changed;
}

async function seedPages(warnings: string[]) {
  for (const page of DEFAULT_PAGES) {
    const existing = await getRowSafe("site_pages", page.slug).catch(() => null);
    if (existing) continue;
    try {
      await createRow(
        "site_pages",
        {
          slug: page.slug,
          title: page.title,
          subtitle: page.subtitle,
          body_md: page.body_md,
          status: "published",
          updated_at: new Date().toISOString(),
        },
        page.slug,
      );
    } catch (error: any) {
      if (error?.code !== 409) warnings.push(`Pagina ${page.slug}: ${getErrorMessage(error)}`);
    }
  }
}

export async function runBootstrap(): Promise<BootstrapResult> {
  if (!isAppwriteConfigured()) {
    return { ok: false, configured: false, warnings: ["Appwrite non configurato"] };
  }
  const warnings: string[] = [];
  let failedTables = 0;
  await ensureDatabase(warnings);
  await ensureBuckets(warnings);
  await runPool(TABLES, 4, async (table) => {
    try {
      await ensureTable(table, warnings);
    } catch (error) {
      failedTables++;
      warnings.push(`Tabella ${table.id}: ${getErrorMessage(error)}`);
    }
  });
  await seedSettings(warnings).catch((error) => warnings.push(`Impostazioni: ${getErrorMessage(error)}`));
  await seedRoles(warnings);
  await seedMembershipTypes(warnings);
  await seedPages(warnings);
  const ok = failedTables === 0;
  console.info(`[bootstrap] completato: ${TABLES.length} tabelle, ${warnings.length} avvisi`);
  if (warnings.length) console.warn("[bootstrap] avvisi:", warnings.slice(0, 20));
  // La Function di cron viene distribuita in background per non bloccare il primo avvio.
  void deployTickFunction().catch((error) => console.warn("[bootstrap] deploy tick:", getErrorMessage(error)));
  return { ok, configured: true, warnings: warnings.slice(0, 30), tables: TABLES.length };
}

/* -------------------------------------------------------------------------- */
/*                        Function Appwrite per il cron                        */
/* -------------------------------------------------------------------------- */

const TICK_FUNCTION_CODE = `export default async ({ req, res, log, error }) => {
  const base = (process.env.APP_URL || "").replace(/\\/+$/, "");
  const secret = process.env.CRON_SECRET || "";
  if (!base || !secret) {
    error("APP_URL o CRON_SECRET mancanti nella Function");
    return res.json({ ok: false, error: "missing_config" }, 500);
  }
  try {
    const response = await fetch(base + "/api/cron/run", {
      method: "POST",
      headers: { "x-cron-secret": secret, "content-type": "application/json" },
      body: "{}"
    });
    const text = await response.text();
    log("cron", response.status, text.slice(0, 600));
    return res.json({ ok: response.ok, status: response.status }, response.ok ? 200 : 500);
  } catch (e) {
    error("cron fetch failed: " + String(e));
    return res.json({ ok: false, error: String(e) }, 500);
  }
};
`;

function tarHeader(name: string, size: number): Buffer {
  const header = Buffer.alloc(512, 0);
  header.write(name.slice(0, 99), 0, 100, "utf8");
  header.write("0000644\0", 100, 8, "ascii");
  header.write("0000000\0", 108, 8, "ascii");
  header.write("0000000\0", 116, 8, "ascii");
  header.write(`${size.toString(8).padStart(11, "0")}\0`, 124, 12, "ascii");
  header.write(`${Math.floor(Date.now() / 1000).toString(8).padStart(11, "0")}\0`, 136, 12, "ascii");
  header.write("        ", 148, 8, "ascii");
  header.write("0", 156, 1, "ascii");
  header.write("ustar\0", 257, 6, "ascii");
  header.write("00", 263, 2, "ascii");
  let checksum = 0;
  for (const byte of header) checksum += byte;
  header.write(`${checksum.toString(8).padStart(6, "0")}\0 `, 148, 8, "ascii");
  return header;
}

function buildTarGz(files: Record<string, string>): Buffer {
  const chunks: Buffer[] = [];
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content, "utf8");
    chunks.push(tarHeader(name, data.length));
    chunks.push(data);
    const pad = (512 - (data.length % 512)) % 512;
    if (pad) chunks.push(Buffer.alloc(pad, 0));
  }
  chunks.push(Buffer.alloc(1024, 0));
  return zlib.gzipSync(Buffer.concat(chunks));
}

export async function deployTickFunction(opts: { force?: boolean } = {}): Promise<{ ok: boolean; message: string }> {
  if (!isAppwriteConfigured()) return { ok: false, message: "Appwrite non configurato" };
  const baseUrl = (process.env.APP_URL || "").replace(/\/+$/, "");
  if (!baseUrl) return { ok: false, message: "APP_URL mancante: il cron verrÃ  attivato quando inserisci l'URL pubblico." };
  const system = await getSetting<any>("system", {});
  const cronSecret = system.cron_secret;
  if (!cronSecret) return { ok: false, message: "Segreto cron mancante" };

  const functions = adminFunctions();
  const runtime = "node-22" as any;
  let fn: any = null;
  try {
    fn = await functions.get({ functionId: TICK_FUNCTION_ID });
  } catch (error: any) {
    if (error?.code !== 404) throw error;
  }
  let canSchedule = true;
  if (!fn) {
    try {
      fn = await functions.create({
        functionId: TICK_FUNCTION_ID,
        name: "Pedale Bellariese - Cron",
        runtime,
        schedule: getCronSchedule(),
        timeout: 30,
        enabled: true,
        logging: true,
        entrypoint: "index.js",
        commands: "",
      });
    } catch (error: any) {
      const msg = String(error?.message || error);
      if (error?.code === 409) {
        fn = await functions.get({ functionId: TICK_FUNCTION_ID });
        canSchedule = Boolean(fn?.schedule);
      } else if (msg.includes("doesn't support cron schedules")) {
        // Piano Appwrite Free: niente scheduli cron sulle Function.
        // Si distribuisce la Function senza schedule; il ciclo va attivato esternamente
        // su /api/cron/run (es. un servizio cron gratuito come cron-job.org).
        canSchedule = false;
        try {
          fn = await functions.create({
            functionId: TICK_FUNCTION_ID,
            name: "Pedale Bellariese - Cron",
            runtime,
            timeout: 30,
            enabled: true,
            logging: true,
            entrypoint: "index.js",
            commands: "",
          });
        } catch (error2: any) {
          if (error2?.code !== 409) throw error2;
          fn = await functions.get({ functionId: TICK_FUNCTION_ID });
        }
      } else {
        throw error;
      }
    }
  } else if (fn.schedule !== getCronSchedule() && canSchedule) {
    // Lo schedule dipende dal piano Appwrite (Free: minimo 60 minuti) e va riallineato se cambia.
    try {
      fn = await functions.update({
        functionId: TICK_FUNCTION_ID,
        name: fn.name || "Pedale Bellariese - Cron",
        schedule: getCronSchedule(),
      });
    } catch (error) {
      console.warn("[tick] aggiornamento schedule:", getErrorMessage(error));
    }
  }

  // Variabili d'ambiente della Function
  let existingVars: any[] = [];
  try {
    const res = await functions.listVariables({ functionId: TICK_FUNCTION_ID });
    existingVars = res.variables || [];
  } catch {
    existingVars = [];
  }
  for (const [key, value, secret] of [
    ["APP_URL", baseUrl, false],
    ["CRON_SECRET", cronSecret, true],
  ] as Array<[string, string, boolean]>) {
    const found = existingVars.find((v) => v.key === key);
    try {
      if (!found) {
        await functions.createVariable({
          functionId: TICK_FUNCTION_ID,
          variableId: "v_" + key.toLowerCase(),
          key,
          value,
          secret,
        });
      } else if (found.value !== value) {
        await functions.updateVariable({ functionId: TICK_FUNCTION_ID, variableId: found.$id, key, value, secret });
      }
    } catch (error) {
      console.warn(`[tick] variabile ${key}:`, getErrorMessage(error));
    }
  }

  const codeHash = crypto
    .createHash("sha256")
    .update(TICK_FUNCTION_CODE)
    .update(baseUrl)
    .update(cronSecret)
    .update(getCronSchedule())
    .digest("hex");

  if (!opts.force && fn?.deploymentId && system.tick_deploy_hash === codeHash) {
    return { ok: true, message: "Function cron giÃ  aggiornata." };
  }

  const tar = buildTarGz({
    "index.js": TICK_FUNCTION_CODE,
    "package.json": JSON.stringify({ name: "pedale-tick", version: "1.0.0", type: "module", private: true }, null, 2),
  });

  try {
    const deployment = await functions.createDeployment({
      functionId: TICK_FUNCTION_ID,
      code: (await import("node-appwrite/file")).InputFile.fromBuffer(tar, "code.tar.gz"),
      activate: true,
      entrypoint: "index.js",
      commands: "",
    });
    system.tick_deploy_hash = codeHash;
    system.tick_function_status = "deploy_in_corso";
    system.tick_deployment_id = (deployment as any)?.$id || "";
    await setSetting("system", system);
    void refreshTickFunctionStatus().catch(() => null);
    return { ok: true, message: "Function cron in distribuzione su Appwrite. Fra un minuto premi Â«Aggiorna stato FunctionÂ» per controllare." };
  } catch (error) {
    system.tick_function_status = "errore";
    system.tick_function_error = getErrorMessage(error);
    await setSetting("system", system).catch(() => undefined);
    return { ok: false, message: getErrorMessage(error) };
  }
}

/**
 * Legge lo stato reale del deployment della Function cron e lo salva in Impostazioni â†’ Sistema.
 * Stati Appwrite: waiting, processing, building, ready, active, failed.
 */
export async function refreshTickFunctionStatus(): Promise<{ ok: boolean; status: string; message: string }> {
  if (!isAppwriteConfigured()) return { ok: false, status: "non_configurato", message: "Appwrite non configurato" };
  try {
    const res: any = await adminFunctions().listDeployments({
      functionId: TICK_FUNCTION_ID,
      queries: [Query.orderDesc("$createdAt"), Query.limit(5)],
    });
    const latest = (res?.deployments || [])[0];
    const status = latest ? String(latest.status || "sconosciuto") : "non_distribuita";
    const system = await getSetting<any>("system", {});
    system.tick_function_status = status;
    if (latest?.$id) system.tick_deployment_id = latest.$id;
    system.tick_function_checked_at = new Date().toISOString();
    if (status === "active") delete system.tick_function_error;
    await setSetting("system", system);
    const messages: Record<string, string> = {
      active: `Function cron attiva: ${describeCronSchedule(getCronSchedule())}.`,
      ready: "Deployment pronto ma non ancora attivo: attivalo da Appwrite Console â†’ Functions â†’ tick.",
      building: "Function cron in costruzione: riprova fra poco.",
      processing: "Deployment cron in elaborazione: riprova fra poco.",
      waiting: "Deployment cron in coda: riprova fra poco.",
      failed: "Deployment cron non riuscito: apri Appwrite Console â†’ Functions â†’ tick â†’ Deployments â†’ Logs.",
      non_distribuita: "Function cron non ancora distribuita.",
    };
    return { ok: status === "active", status, message: messages[status] || `Stato Function: ${status}` };
  } catch (error) {
    return { ok: false, status: "errore", message: getErrorMessage(error) };
  }
}


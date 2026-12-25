"use server";

import { getAdminDb, getAdminAuth } from "@/lib/firebase/admin";
import { getSystemConfig } from "./notifications";
import { formatDateTime, getBaseUrl, getErrorMessage, truncate } from "./utils";
import { getSetting, setSetting } from "@/lib/firebase/firestore";
import { COLLECTIONS } from "@/lib/firebase/indexes";
import { getCronScheduleStatus } from "@/lib/firebase/scheduler";
import { getDeployedRulesStatus } from "@/lib/firebase/rules";
import {
  EMPTY_LIVE,
  EMPTY_RULES,
  buildSetupChecklist,
  cronRunFresh,
  type SetupEnv,
  type SetupItem,
  type SetupLiveData,
} from "./setup-check";
import { firebaseProjectId, githubRepository } from "./deploy-config";
import { getStorageConfiguration } from "./storage-config";
import { verifyStorageBucket } from "./object-storage";
import { DEFAULT_ADMIN_PROJECT_ID, DEFAULT_BOOTSTRAP_ADMIN_EMAIL } from "./project-defaults";

export type SetupReport = {
  env: SetupEnv;
  live: SetupLiveData;
  items: SetupItem[];
};

const EXPECTED_COLLECTIONS = Object.values(COLLECTIONS);

/**
 * Legge la configurazione (variabili d'ambiente e impostazioni salvate) e, solo se `verify`,
 * interroga Firebase e Telegram. La verifica non modifica dati: aggiorna solo lo stato della
 * Cloud Scheduler in Impostazioni → Sistema.
 */
export async function collectSetup(opts: { verify: boolean; currentHost?: string }): Promise<SetupReport> {
  const [system, email, telegram] = await Promise.all([
    getSystemConfig().catch(() => ({})),
    getSetting<any>("email", {}).catch(() => ({})),
    getSetting<any>("telegram", {}).catch(() => ({})),
  ]);
  let current: Record<string, any> = system || {};
  if (opts.verify) {
    // Lo stato del job Cloud Scheduler si legge dall'API e si salva in settings/system,
    // così anche Impostazioni → Sistema mostra il valore reale.
    const status = await getCronScheduleStatus().catch(() => "");
    if (status) {
      current = { ...current, cron_function_status: status, cron_function_checked_at: new Date().toISOString() };
      await setSetting("system", current).catch(() => undefined);
    }
  }
  const projectId = firebaseProjectId() || DEFAULT_ADMIN_PROJECT_ID;
  const storageConfiguration = getStorageConfiguration();
  const env: SetupEnv = {
    projectId,
    appUrl: (process.env.APP_URL || (await getBaseUrl())).trim().replace(/\/+$/, ""),
    bootstrapAdminEmail: (process.env.BOOTSTRAP_ADMIN_EMAIL || DEFAULT_BOOTSTRAP_ADMIN_EMAIL).trim(),
    storageConfigured: Boolean(storageConfiguration.config),
    storageMissing: storageConfiguration.missing,
    hasSendGridKey: Boolean(process.env.SENDGRID_API_KEY),
    hasBrevoKey: Boolean(process.env.BREVO_API_KEY),
    hasResendKey: Boolean(process.env.RESEND_API_KEY),
    fromEmail: String(email?.from_email || ""),
    hasTelegramToken: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    telegramWebhookSecret: String(current?.telegram_webhook_secret || current?.telegramWebhookSecret || ""),
    telegramChannelId: String(telegram?.channel_id || ""),
    sendgridWebhookSecret: String(current?.sendgrid_webhook_secret || current?.brevo_webhook_secret || ""),
    cronSecret: String(current?.cron_secret || current?.cronSecret || ""),
    cronFunctionStatus: String(current?.cron_function_status || current?.tick_function_status || ""),
    currentHost: (opts.currentHost || "").toLowerCase(),
    lastBackupAt: String(current?.last_backup_at || ""),
    lastBackupSource: String(current?.last_backup_source || ""),
  };
  const live: SetupLiveData = opts.verify
    ? await probeLive(env, { githubCronAt: String(current?.github_cron_at || "") })
    : { ...EMPTY_LIVE };
  return { env, live, items: buildSetupChecklist(env, live) };
}

async function probeLive(env: SetupEnv, opts: { githubCronAt?: string } = {}): Promise<SetupLiveData> {
  const live: SetupLiveData = { ...EMPTY_LIVE, checked: true };
  if (!env.projectId) {
    live.error = "Firebase non configurato: inserisci Project ID.";
    if (env.storageConfigured) {
      try {
        await verifyStorageBucket();
        live.storageBucketOk = true;
      } catch {
        live.storageBucketOk = false;
      }
    }
    return live;
  }

  try {
    const db = getAdminDb();
    const existing = new Set<string>();
    for (const collection of await db.listCollections()) {
      existing.add(collection.id);
    }
    live.collectionsTotal = EXPECTED_COLLECTIONS.length;
    // Una collezione senza documenti non compare in listCollections: segnaliamo
    // quelle "senza documenti", che si popolano con i dati del club.
    live.collectionsMissing = EXPECTED_COLLECTIONS.filter((id) => !existing.has(id));
  } catch (error) {
    live.error = getErrorMessage(error);
  }

  if (env.storageConfigured) {
    try {
      await verifyStorageBucket();
      live.storageBucketOk = true;
    } catch (error) {
      live.storageBucketOk = false;
      live.storageError = truncate(getErrorMessage(error), 160);
    }
  }

  try {
    const rules = await getDeployedRulesStatus();
    live.rules = {
      firestore: rules.firestore.deployed,
      aligned: rules.firestore.deployed && rules.firestore.aligned !== null ? rules.firestore.aligned : null,
      error: rules.error,
      indexesExpected: rules.indexes.expected,
      indexesReady: rules.indexes.ready,
      indexesPending: rules.indexes.pending,
      indexesError: rules.indexes.error,
    };
  } catch (error) {
    live.rules = { ...EMPTY_RULES, error: getErrorMessage(error) };
  }

  try {
    const db = getAdminDb();
    const auth = getAdminAuth();
    // Amministratori: documenti user_roles con roleId "admin" (fonte del codice),
    // con ripiego sui custom claims se la collezione non è leggibile.
    const adminDocs = await db.collection(COLLECTIONS.userRoles).where("roleId", "==", "admin").get();
    live.admins = adminDocs.size;
    if (adminDocs.size) {
      const first = await auth.getUser(adminDocs.docs[0].id).catch(() => null);
      live.adminVerified = first ? first.emailVerified : null;
    }
  } catch {
    // Nessun amministratore registrato ancora
  }

  try {
    const db = getAdminDb();
    live.members = await countCollection(db, COLLECTIONS.members);
  } catch {
    live.members = 0;
  }
  try {
    const db = getAdminDb();
    live.pendingCertificates = await countCollection(db, COLLECTIONS.medicalCertificates, [["reviewStatus", "==", "in_attesa"]]);
  } catch {
    live.pendingCertificates = 0;
  }
  try {
    const db = getAdminDb();
    live.unpaidMemberships = await countCollection(db, COLLECTIONS.memberships, [["paymentStatus", "==", "da_pagare"]]);
  } catch {
    live.unpaidMemberships = 0;
  }

  if (env.hasTelegramToken) {
    try {
      const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
      const res = await fetch(`https://api.telegram.org/bot${token}/getMe`, { cache: "no-store" });
      const data: any = await res.json().catch(() => ({}));
      live.telegramBot = data?.ok ? `@${data.result?.username || "bot"}` : `errore: ${data?.description || res.status}`;
    } catch (error) {
      live.telegramBot = `errore: ${getErrorMessage(error)}`;
    }
  }

  live.githubCron = await probeGithubCron(opts.githubCronAt || "");

  return live;
}

const GITHUB_CRON_WORKFLOW = "cron.yml";

/**
 * Stato della cron gratuita di GitHub Actions: "active" se l'ultimo ciclo del
 * workflow `cron.yml` è riuscito entro la finestra (GitHub può ritardare le
 * esecuzioni pianificate), altrimenti l'ora dell'ultimo ciclo o l'errore.
 * L'API pubblica di GitHub non richiede chiavi; se non risponde (per esempio
 * 403 per il limite di richieste dell'IP condiviso dell'hosting) vale l'ultimo
 * ciclo segnato da `/api/cron/run` in settings/system.
 */
async function probeGithubCron(lastRunAt = ""): Promise<string> {
  const repository = githubRepository();
  if (!repository) return "";
  try {
    const res = await fetch(
      `https://api.github.com/repos/${repository}/actions/workflows/${GITHUB_CRON_WORKFLOW}/runs?per_page=1`,
      {
        headers: { accept: "application/vnd.github+json", "user-agent": "pedale-bellariese" },
        cache: "no-store",
      },
    );
    if (!res.ok) return githubCronFallback(lastRunAt, `errore: API GitHub ${res.status}`);
    const data: any = await res.json().catch(() => ({}));
    const run = Array.isArray(data?.workflow_runs) ? data.workflow_runs[0] : null;
    if (!run) return githubCronFallback(lastRunAt, "nessuna esecuzione");
    const at = String(run.updated_at || run.created_at || "");
    if (String(run.status) === "completed" && String(run.conclusion) === "success") {
      return cronRunFresh(at) ? "active" : `ultimo ciclo ${formatDateTime(at)}`;
    }
    return String(run.conclusion || run.status || "sconosciuto");
  } catch (error) {
    return githubCronFallback(lastRunAt, `errore: ${getErrorMessage(error)}`);
  }
}

/** Ripiego quando l'API GitHub non risponde: l'ultimo ciclo chiamato da GitHub
 *  Actions (header `x-cron-source`) segnato da /api/cron/run. */
function githubCronFallback(lastRunAt: string, fallback: string): string {
  if (!lastRunAt) return fallback;
  return cronRunFresh(lastRunAt) ? "active" : `ultimo ciclo ${formatDateTime(lastRunAt)}`;
}

async function countCollection(db: any, path: string, filters: [string, string, any][] = []): Promise<number> {
  let query: any = db.collection(path);
  for (const [field, op, value] of filters) {
    query = query.where(field, op, value);
  }
  const snap = await query.count().get();
  return snap.data().count;
}
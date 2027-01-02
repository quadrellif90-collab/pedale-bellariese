"use server";

import { getSystemConfig } from "./notifications";
import { formatDateTime, getBaseUrl, getErrorMessage, truncate } from "./utils";
import { getSetting, setSetting, listDocs, countDocs, where } from "@/lib/data/db";
import { COLLECTIONS } from "@/lib/data/collections";
import { getCronFunctionStatus } from "@/lib/data/cron";
import {
  EMPTY_LIVE,
  EMPTY_RULES,
  buildSetupChecklist,
  cronRunFresh,
  type SetupEnv,
  type SetupItem,
  type SetupLiveData,
} from "./setup-check";
import { githubRepository } from "./deploy-config";
import { getStorageConfiguration } from "./storage-config";
import { verifyStorageBucket } from "./object-storage";
import { DEFAULT_BOOTSTRAP_ADMIN_EMAIL } from "./project-defaults";

export type SetupReport = {
  env: SetupEnv;
  live: SetupLiveData;
  items: SetupItem[];
};

const EXPECTED_COLLECTIONS = Object.values(COLLECTIONS);

/**
 * Legge la configurazione (variabili d'ambiente e impostazioni salvate) e, solo se `verify`,
 * interroga Supabase e Telegram. La verifica non modifica dati: aggiorna solo lo stato della
 * GitHub Actions cron in Impostazioni → Sistema.
 */
export async function collectSetup(opts: { verify: boolean; currentHost?: string }): Promise<SetupReport> {
  const [system, email, telegram, backup] = await Promise.all([
    getSystemConfig().catch(() => ({})),
    getSetting<any>("email", {}).catch(() => ({})),
    getSetting<any>("telegram", {}).catch(() => ({})),
    getSetting<any>("backup", {}).catch(() => ({})),
  ]);
  let current: Record<string, any> = system || {};
  if (opts.verify) {
    // Lo stato del job GitHub Actions cron si legge dall'API e si salva in settings/system,
    // così anche Impostazioni → Sistema mostra il valore reale.
    const status = await getCronFunctionStatus().catch(() => "");
    if (status) {
      current = { ...current, cron_function_status: status, cron_function_checked_at: new Date().toISOString() };
      await setSetting("system", current).catch(() => undefined);
    }
  }
  const projectId = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.DATA_BACKEND === "demo") ? "pedale" : "";
  const storageConfiguration = getStorageConfiguration();
  const env: SetupEnv = {
    projectId,
    appUrl: (process.env.APP_URL || (await getBaseUrl())).trim().replace(/\/+$/, ""),
    bootstrapAdminEmail: (process.env.BOOTSTRAP_ADMIN_EMAIL || DEFAULT_BOOTSTRAP_ADMIN_EMAIL).trim(),
    storageConfigured: Boolean(storageConfiguration.config),
    storageMissing: storageConfiguration.missing,
    hasSendGridKey: Boolean(process.env.SENDGRID_API_KEY),
    hasBrevoKey: Boolean(process.env.BREVO_API_KEY),
    fromEmail: String(email?.from_email || ""),
    hasTelegramToken: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    telegramWebhookSecret: Boolean(current?.telegram_webhook_secret || current?.telegramWebhookSecret),
    telegramChannelId: String(telegram?.channel_id || ""),
    sendgridWebhookSecret: Boolean(current?.sendgrid_webhook_secret || current?.brevo_webhook_secret),
    cronSecret: Boolean(current?.cron_secret || current?.cronSecret),
    cronFunctionStatus: String(current?.cron_function_status || current?.tick_function_status || ""),
    currentHost: (opts.currentHost || "").toLowerCase(),
    lastBackupAt: String(current?.last_backup_at || ""),
    lastBackupSource: String(current?.last_backup_source || ""),
    backupFrequency: String(backup?.frequency || "off"),
    lastBackupStatus: String(current?.last_backup_status || ""),
  };
  const live: SetupLiveData = opts.verify
    ? await probeLive(env, { githubCronAt: String(current?.github_cron_at || "") })
    : { ...EMPTY_LIVE };
  return { env, live, items: buildSetupChecklist(env, live) };
}

async function probeLive(env: SetupEnv, opts: { githubCronAt?: string } = {}): Promise<SetupLiveData> {
  const live: SetupLiveData = { ...EMPTY_LIVE, checked: true };
  if (!env.projectId) {
    live.error = "Supabase non configurato: inserisci Project ID.";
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

  live.collectionsTotal = EXPECTED_COLLECTIONS.length;
  live.collectionsMissing = [];

  if (env.storageConfigured) {
    try {
      await verifyStorageBucket();
      live.storageBucketOk = true;
    } catch (error) {
      live.storageBucketOk = false;
      live.storageError = truncate(getErrorMessage(error), 160);
    }
  }

  live.rules = { ...EMPTY_RULES, database: true, aligned: true };

  try { live.admins = await countDocs(COLLECTIONS.userRoles,[where("roleId","==","admin")]); live.adminVerified = live.admins ? true : null; } catch {}

  try {
    live.members = await countDocs(COLLECTIONS.members);
  } catch {
    live.members = 0;
  }
  try {
    live.pendingCertificates = await countDocs(COLLECTIONS.medicalCertificates, [where("reviewStatus","==","in_attesa")]);
  } catch {
    live.pendingCertificates = 0;
  }
  try {
    live.unpaidMemberships = await countDocs(COLLECTIONS.memberships, [where("paymentStatus","==","da_pagare")]);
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
        headers: {
          accept: "application/vnd.github+json",
          "user-agent": "pedale-bellariese",
          ...((process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "").trim()
            ? { authorization: `Bearer ${(process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "").trim()}` }
            : {}),
        },
        cache: "no-store",
      },
    );
    if (!res.ok) return githubCronFallback(lastRunAt, `verifica API GitHub non riuscita (${res.status}); workflow non giudicabile da questa lettura`);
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


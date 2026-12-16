import "server-only";
import { Query } from "node-appwrite";
import {
  adminStorage,
  adminTables,
  adminUsers,
  countRows,
  getSetting,
  listRows,
} from "./appwrite/server";
import { refreshTickFunctionStatus } from "./appwrite/bootstrap";
import { BUCKETS, DATABASE_ID, TABLE_IDS } from "./appwrite/schema";
import { getSystemConfig } from "./notifications";
import { getErrorMessage } from "./utils";
import {
  EMPTY_LIVE,
  buildSetupChecklist,
  type SetupEnv,
  type SetupItem,
  type SetupLiveData,
} from "./setup-check";

export type SetupReport = {
  env: SetupEnv;
  live: SetupLiveData;
  items: SetupItem[];
};

/**
 * Legge la configurazione (variabili d'ambiente e impostazioni salvate) e, solo se `verify`,
 * interroga Appwrite e Telegram. La verifica non modifica dati: aggiorna solo lo stato della
 * Function cron in Impostazioni â†’ Sistema.
 */
export async function collectSetup(opts: { verify: boolean; currentHost?: string }): Promise<SetupReport> {
  const [system, email, telegram] = await Promise.all([
    getSystemConfig().catch(() => ({})),
    getSetting<any>("email", {}).catch(() => ({})),
    getSetting<any>("telegram", {}).catch(() => ({})),
  ]);
  let current = system || {};
  if (opts.verify) {
    const refreshed = await refreshTickFunctionStatus().catch(() => null);
    if (refreshed && refreshed.status !== "errore") current = { ...current, tick_function_status: refreshed.status };
  }
  const env: SetupEnv = {
    projectId: (process.env.APPWRITE_PROJECT_ID || "").trim(),
    apiKey: (process.env.APPWRITE_API_KEY || "").trim(),
    endpoint: (process.env.APPWRITE_ENDPOINT || "https://fra.cloud.appwrite.io/v1").replace(/\/+$/, ""),
    appUrl: (process.env.APP_URL || "").trim().replace(/\/+$/, ""),
    bootstrapAdminEmail: (process.env.BOOTSTRAP_ADMIN_EMAIL || "").trim(),
    hasBrevoKey: Boolean(process.env.BREVO_API_KEY),
    fromEmail: String(email?.from_email || ""),
    hasTelegramToken: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    telegramWebhookSecret: String(current?.telegram_webhook_secret || ""),
    telegramChannelId: String(telegram?.channel_id || ""),
    brevoWebhookSecret: String(current?.brevo_webhook_secret || ""),
    cronSecret: String(current?.cron_secret || ""),
    tickFunctionStatus: String(current?.tick_function_status || ""),
    tickDeploymentId: String(current?.tick_deployment_id || ""),
    currentHost: (opts.currentHost || "").toLowerCase(),
  };
  const live: SetupLiveData = opts.verify ? await probeLive(env) : { ...EMPTY_LIVE };
  return { env, live, items: buildSetupChecklist(env, live) };
}

async function probeLive(env: SetupEnv): Promise<SetupLiveData> {
  const live: SetupLiveData = { ...EMPTY_LIVE, checked: true };
  if (!env.projectId || !env.apiKey) {
    return { ...live, checked: false, error: "Appwrite non configurato: inserisci Project ID e API key." };
  }

  try {
    const res: any = await adminTables().listTables({ databaseId: DATABASE_ID, queries: [Query.limit(100)] });
    const present = new Set<string>((res?.tables || []).map((t: any) => String(t.$id || t.tableId || "")));
    live.tablesTotal = TABLE_IDS.length;
    live.tablesMissing = TABLE_IDS.filter((id) => !present.has(id));
  } catch (error) {
    live.error = getErrorMessage(error);
  }

  try {
    const res: any = await adminStorage().listBuckets();
    const present = new Set<string>((res?.buckets || []).map((b: any) => String(b.$id || "")));
    live.bucketsMissing = [...new Set(Object.values(BUCKETS))].filter((id) => !present.has(id));
  } catch (error) {
    if (!live.error) live.error = getErrorMessage(error);
  }

  try {
    const admins = await listRows("user_roles", [Query.equal("role_id", ["admin"])], 20);
    live.admins = admins.length;
    const first = admins[0];
    if (first?.user_id) {
      try {
        const user: any = await adminUsers().get({ userId: first.user_id });
        live.adminVerified = Boolean(user?.emailVerification);
      } catch {
        live.adminVerified = null;
      }
    }
  } catch {
    // Tabelle non ancora create: lo dice il controllo delle tabelle.
  }

  try {
    live.members = await countRows("members");
  } catch {
    live.members = 0;
  }
  try {
    live.pendingCertificates = await countRows("medical_certificates", [Query.equal("review_status", ["in_attesa"])]);
  } catch {
    live.pendingCertificates = 0;
  }
  try {
    live.unpaidMemberships = await countRows("memberships", [Query.equal("payment_status", ["da_pagare"])]);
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

  return live;
}


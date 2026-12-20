"use server";

import { getAdminDb, getAdminAuth, getAdminStorage } from "@/lib/firebase/admin";
import { getSystemConfig } from "./notifications";
import { getErrorMessage } from "./utils";
import { getSetting, setSetting } from "@/lib/firebase/firestore";
import { COLLECTIONS } from "@/lib/firebase/indexes";
import { getCronScheduleStatus } from "@/lib/firebase/scheduler";
import { getDeployedRulesStatus } from "@/lib/firebase/rules";
import {
  EMPTY_LIVE,
  buildSetupChecklist,
  type SetupEnv,
  type SetupItem,
  type SetupLiveData,
} from "./setup-check";
import { firebaseProjectId } from "./deploy-config";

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
  const projectId = firebaseProjectId();
  const env: SetupEnv = {
    projectId,
    appUrl: (process.env.APP_URL || "").trim().replace(/\/+$/, ""),
    bootstrapAdminEmail: (process.env.BOOTSTRAP_ADMIN_EMAIL || "").trim(),
    hasSendGridKey: Boolean(process.env.SENDGRID_API_KEY),
    fromEmail: String(email?.from_email || ""),
    hasTelegramToken: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    telegramWebhookSecret: String(current?.telegram_webhook_secret || current?.telegramWebhookSecret || ""),
    telegramChannelId: String(telegram?.channel_id || ""),
    sendgridWebhookSecret: String(current?.sendgrid_webhook_secret || current?.brevo_webhook_secret || ""),
    cronSecret: String(current?.cron_secret || current?.cronSecret || ""),
    cronFunctionStatus: String(current?.cron_function_status || current?.tick_function_status || ""),
    currentHost: (opts.currentHost || "").toLowerCase(),
  };
  const live: SetupLiveData = opts.verify ? await probeLive(env) : { ...EMPTY_LIVE };
  return { env, live, items: buildSetupChecklist(env, live) };
}

async function probeLive(env: SetupEnv): Promise<SetupLiveData> {
  const live: SetupLiveData = { ...EMPTY_LIVE, checked: true };
  if (!env.projectId) {
    return { ...live, checked: false, error: "Firebase non configurato: inserisci Project ID." };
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

  try {
    const bucketName = process.env.FIREBASE_STORAGE_BUCKET || `${env.projectId}.appspot.com`;
    const [bucketExists] = await getAdminStorage().bucket(bucketName).exists();
    live.bucketOk = bucketExists;
    if (!bucketExists) {
      live.error = (live.error ? live.error + "; " : "") + `Bucket Storage ${bucketName} non trovato.`;
    }
  } catch (error) {
    if (!live.error) live.error = getErrorMessage(error);
  }

  try {
    const rules = await getDeployedRulesStatus();
    live.rules = {
      firestore: rules.firestore.deployed,
      storage: rules.storage.deployed,
      aligned:
        rules.firestore.deployed && rules.firestore.aligned !== null && rules.storage.deployed && rules.storage.aligned !== null
          ? rules.firestore.aligned && rules.storage.aligned
          : null,
      error: rules.error,
    };
  } catch (error) {
    live.rules = { firestore: false, storage: false, aligned: null, error: getErrorMessage(error) };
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

  return live;
}

async function countCollection(db: any, path: string, filters: [string, string, any][] = []): Promise<number> {
  let query: any = db.collection(path);
  for (const [field, op, value] of filters) {
    query = query.where(field, op, value);
  }
  const snap = await query.count().get();
  return snap.data().count;
}
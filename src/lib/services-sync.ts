import "server-only";
import { getEmailConfig, getSystemConfig, getTelegramWebhookInfo, isEmailConfigured, isTelegramConfigured, setupTelegramWebhook } from "./notifications";
import { buildServiceReport, servicesSummary, type ServiceItem } from "./services-check";
import { BREVO_TRANSACTIONAL_EVENTS, isOurBrevoWebhook, tokenFromWebhookUrl } from "./webhook-sync";
import { getBaseUrl, getErrorMessage } from "./utils";
import { isBrevoWebhookConfigured, listBrevoWebhooks, syncBrevoWebhook } from "./brevo";
import { isSendGridConfigured, listSendGridWebhooks, syncSendGridWebhook } from "./sendgrid";
import { deployCronFunction, getCronFunctionStatus } from "@/lib/firebase/functions";
import { cronRunFresh } from "./setup-check";

export type ServicesReport = {
  appUrl: string;
  items: ServiceItem[];
  summary: ReturnType<typeof servicesSummary>;
  checkedAt: string;
};

export type ServicesSyncResult = {
  items: ServiceItem[];
  summary: ReturnType<typeof servicesSummary>;
  actions: string[];
};

/** Provider attivo per le email transazionali: SendGrid, poi Brevo come alternativa. */
function emailWebhookProvider(): "sendgrid" | "brevo" | "" {
  if (isSendGridConfigured()) return "sendgrid";
  if (isBrevoWebhookConfigured()) return "brevo";
  return "";
}

async function readInputs(appUrl: string) {
  const system = await getSystemConfig().catch(() => ({}) as any);
  const provider = emailWebhookProvider();
  const [email, telegramInfo, webhookListing] = await Promise.all([
    getEmailConfig().catch(() => ({ from_email: "", from_name: "", reply_to: "" })),
    isTelegramConfigured() ? getTelegramWebhookInfo() : Promise.resolve({ ok: false, url: "", pending: 0, lastError: "" }),
    provider === "sendgrid"
      ? listSendGridWebhooks()
      : provider === "brevo"
        ? listBrevoWebhooks()
        : Promise.resolve({ ok: true, webhooks: [], error: "" }),
  ]);
  const ourWebhook = webhookListing.webhooks.find((w) => isOurBrevoWebhook(w.url, appUrl));
  const expectedToken = String(system.sendgrid_webhook_secret || system.brevo_webhook_secret || "");
  const missingEvents = ourWebhook && provider === "brevo"
    ? BREVO_TRANSACTIONAL_EVENTS.filter((e) => !ourWebhook.events.includes(e))
    : [];
  const telegramError = telegramInfo.ok ? String(telegramInfo.lastError || "") : "";
  return {
    appUrl,
    firebase: true,
    cron: {
      secret: Boolean(system.cron_secret),
      status: String(system.cron_function_status || ""),
      deployHash: Boolean(system.cron_deploy_hash),
      externalCronFresh: cronRunFresh(String(system.github_cron_at || "")),
    },
    telegram: {
      token: isTelegramConfigured(),
      webhookUrl: telegramInfo.ok ? String(telegramInfo.url || "") : "",
      pending: Number(telegramInfo.pending || 0),
      lastError: telegramError,
    },
    brevo: {
      key: isEmailConfigured(),
      sender: Boolean(email.from_email),
      webhook: {
        found: Boolean(ourWebhook),
        url: ourWebhook?.url || "",
        tokenMatches: Boolean(ourWebhook && expectedToken && tokenFromWebhookUrl(ourWebhook.url) === expectedToken),
        missingEvents,
        error: webhookListing.error || "",
      },
    },
    push: { keys: Boolean(system.vapid_public_key && system.vapid_private_key) },
  };
}

async function collectReport(appUrlOverride?: string): Promise<ServicesReport> {
  const appUrl = (appUrlOverride ?? (await getBaseUrl())).replace(/\/+$/, "");
  const inputs = await readInputs(appUrl);
  const items = buildServiceReport(inputs);
  return { appUrl, items, summary: servicesSummary(items), checkedAt: new Date().toISOString() };
}

/**
 * Lettura dello stato di allineamento con i servizi collegati.
 * Interroga Firebase, il job Cloud Scheduler, il webhook Telegram (getWebhookInfo) e l'elenco webhook email.
 * Non modifica nulla: aggiorna solo lo stato del cron in settings/system.
 */
export async function collectServicesReport(opts: { appUrl?: string } = {}): Promise<ServicesReport> {
  const appUrl = (opts.appUrl ?? (await getBaseUrl())).replace(/\/+$/, "");
  const system = await getSystemConfig().catch(() => ({}) as any);
  system.cron_function_status = await getCronFunctionStatus().catch(() => "");
  await import("@/lib/firebase/firestore").then(({ setSetting }) => setSetting("system", system)).catch(() => undefined);
  return collectReport(opts.appUrl);
}

/**
 * Allinea i servizi collegati con lo stato del sito:
 * - genera i segreti interni mancanti (cron, unsubscribe, webhook Telegram, webhook Brevo, VAPID) scrivendo `settings/system`;
 * - se APP_URL c'è, ricrea/aggiorna il job Cloud Scheduler «pedale-cron» (URL, segreto e schedule attuali);
 * - se il bot è configurato, reimposta il webhook Telegram con lo stesso URL del sito;
 * - se SENDGRID_API_KEY o BREVO_API_KEY ci sono, crea/aggiorna l'event webhook con l'URL e il segreto attuali.
 *
 * Con `throttleMs` il riallineamento viene saltato se l'ultimo è più recente: serve al reconcile
 * automatico all'avvio, che non deve martellare i servizi a ogni riavvio dell'istanza.
 */
export async function syncAllServices(opts: { force?: boolean; throttleMs?: number } = {}): Promise<ServicesSyncResult> {
  const actions: string[] = [];
  const appUrl = (await getBaseUrl()).replace(/\/+$/, "");
  const force = opts.force ?? true;
  const system = await getSystemConfig().catch(() => ({}) as any);

  if (opts.throttleMs && system.services_synced_at) {
    const elapsed = Date.now() - Date.parse(String(system.services_synced_at));
    if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < opts.throttleMs) {
      const report = await collectReport(appUrl);
      return { items: report.items, summary: report.summary, actions: [] };
    }
  }

  // Generate missing secrets
  const before = JSON.stringify(system);
  const { seedSystemSecrets } = await import("@/lib/firebase/bootstrap");
  seedSystemSecrets(system);
  if (JSON.stringify(system) !== before) {
    const { setSetting } = await import("@/lib/firebase/firestore");
    await setSetting("system", system);
    actions.push("Segreti interni mancanti generati.");
  }

  if (appUrl) {
    const deploy = await deployCronFunction({ force }).catch((error) => ({ ok: false, message: getErrorMessage(error) }));
    actions.push(deploy.message);
  } else {
    actions.push("APP_URL mancante: cron e webhook non allineati.");
  }

  if (isTelegramConfigured()) {
    const res = await setupTelegramWebhook(appUrl);
    actions.push(res.message);
  }

  if (appUrl) {
    const provider = emailWebhookProvider();
    const current = await getSystemConfig();
    const secret = String(current.sendgrid_webhook_secret || current.brevo_webhook_secret || "");
    if (provider === "sendgrid") {
      const res = await syncSendGridWebhook({ appUrl, secret }).catch((error) => ({ ok: false, action: "failed" as const, message: getErrorMessage(error) }));
      actions.push(res.message);
    } else if (provider === "brevo") {
      const res = await syncBrevoWebhook({ appUrl, secret }).catch((error) => ({ ok: false, action: "failed" as const, message: getErrorMessage(error) }));
      actions.push(res.message);
    }
  }

  if (actions.length) {
    const updated = await getSystemConfig().catch(() => ({}) as any);
    updated.services_synced_at = new Date().toISOString();
    const { setSetting } = await import("@/lib/firebase/firestore");
    await setSetting("system", updated).catch(() => undefined);
  }

  const report = await collectReport(appUrl);
  return { items: report.items, summary: report.summary, actions };
}
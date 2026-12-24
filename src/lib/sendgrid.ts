import "server-only";
import { getErrorMessage } from "./utils";

/**
 * Event webhook di SendGrid: un'unica impostazione per account
 * (`/v3/user/webhooks/event/settings`). L'URL punta alla rotta condivisa
 * `/api/webhooks/brevo?token=…`, che normalizza anche gli eventi SendGrid.
 */

const SENDGRID_API = "https://api.sendgrid.com/v3";

export function isSendGridConfigured(): boolean {
  return Boolean(process.env.SENDGRID_API_KEY);
}

type Call = { path: string; method?: "GET" | "PATCH" | "POST"; body?: unknown };

async function sendGridCall({ path, method = "GET", body }: Call): Promise<{ ok: boolean; status: number; data: any; text: string }> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) return { ok: false, status: 401, data: null, text: "SENDGRID_API_KEY non configurata." };
  const res = await fetch(`${SENDGRID_API}${path}`, {
    method,
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json", accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const text = await res.text().catch(() => "");
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  return { ok: res.ok, status: res.status, data, text };
}

export type SendGridWebhook = {
  id: string;
  url: string;
  enabled: boolean;
  events: string[];
};

/** Legge la configurazione dell'event webhook di SendGrid. */
export async function listSendGridWebhooks(): Promise<{ ok: boolean; webhooks: SendGridWebhook[]; error: string }> {
  if (!isSendGridConfigured()) return { ok: false, webhooks: [], error: "SENDGRID_API_KEY non configurata." };
  try {
    const res = await sendGridCall({ path: "/user/webhooks/event/settings" });
    if (!res.ok) {
      return { ok: false, webhooks: [], error: `SendGrid event settings (${res.status}): ${res.text.slice(0, 200)}` };
    }
    const url = String(res.data?.url || "");
    const webhooks: SendGridWebhook[] = url
      ? [{ id: "event", url, enabled: Boolean(res.data?.enabled), events: [] }]
      : [];
    return { ok: true, webhooks, error: "" };
  } catch (error) {
    return { ok: false, webhooks: [], error: getErrorMessage(error) };
  }
}

export type SendGridSyncResult = {
  ok: boolean;
  action: "created" | "updated" | "unchanged" | "skipped" | "failed";
  message: string;
  webhookId?: string;
};

/** Flag eventi richiesti dal gestionale: rimbalzi, aperture, click, deferral e disiscrizioni. */
const REQUIRED_EVENT_FLAGS: Record<string, boolean> = {
  bounce: true,
  open: true,
  click: true,
  deferred: true,
  unsubscribe: true,
  group_unsubscribe: true,
  group_resubscribe: true,
  spamreport: true,
  dropped: true,
};

/** Allinea l'event webhook di SendGrid con il segreto corrente del sito. */
export async function syncSendGridWebhook(opts: { appUrl: string; secret: string }): Promise<SendGridSyncResult> {
  if (!isSendGridConfigured()) {
    return { ok: false, action: "skipped", message: "SENDGRID_API_KEY non configurata: webhook SendGrid non toccato." };
  }
  if (!opts.appUrl || !opts.secret) {
    return { ok: false, action: "skipped", message: "APP_URL o segreto webhook mancante: webhook SendGrid non toccato." };
  }
  const targetUrl = `${opts.appUrl.replace(/\/+$/, "")}/api/webhooks/brevo?token=${opts.secret}`;
  const listing = await listSendGridWebhooks();
  if (!listing.ok) return { ok: false, action: "failed", message: listing.error };

  const current = listing.webhooks[0];
  if (!current) {
    // Creazione: l'API richiede POST. SendGrid invia solo gli eventi attivati:
    // attiviamo rimbalzi, aperture, click, deferral e disiscrizioni.
    const res = await sendGridCall({
      path: "/user/webhooks/event/settings",
      method: "POST",
      body: { enabled: true, url: targetUrl, ...REQUIRED_EVENT_FLAGS },
    });
    if (!res.ok) return { ok: false, action: "failed", message: `Creazione webhook SendGrid (${res.status}): ${res.text.slice(0, 200)}` };
    return { ok: true, action: "created", message: "Webhook SendGrid creato con rimbalzi, aperture, click e disiscrizioni attive." };
  }

  if (current.enabled && current.url === targetUrl) {
    return { ok: true, action: "unchanged", message: "Webhook SendGrid già allineato." };
  }

  // Aggiornamento: PATCH mantenendo i flag eventi esistenti e attivando i richiesti.
  const settings = await sendGridCall({ path: "/user/webhooks/event/settings" });
  const existingFlags: Record<string, boolean> = settings.data && typeof settings.data === "object" ? settings.data : {};
  const mergedFlags: Record<string, boolean> = { ...existingFlags, ...REQUIRED_EVENT_FLAGS };
  delete (mergedFlags as any).enabled;
  delete (mergedFlags as any).url;
  const res = await sendGridCall({
    path: "/user/webhooks/event/settings",
    method: "PATCH",
    body: { enabled: true, url: targetUrl, ...mergedFlags },
  });
  if (!res.ok) return { ok: false, action: "failed", message: `Aggiornamento webhook SendGrid (${res.status}): ${res.text.slice(0, 200)}` };
  return {
    ok: true,
    action: "updated",
    message: current.enabled ? "Webhook SendGrid aggiornato con l'URL attuale." : "Webhook SendGrid abilitato con l'URL attuale.",
  };
}

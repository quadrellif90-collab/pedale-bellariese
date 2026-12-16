import "server-only";
import {
  BREVO_TRANSACTIONAL_EVENTS,
  brevoWebhookUrl,
  isBrevoEmptyWebhookList,
  isOurBrevoWebhook,
  mergeBrevoEvents,
  tokenFromWebhookUrl,
} from "./webhook-sync";
import { getErrorMessage } from "./utils";

const BREVO_API = "https://api.brevo.com/v3";

export type BrevoWebhook = {
  id: number;
  url: string;
  type: string;
  events: string[];
  description?: string;
};

type BrevoCall = {
  apiKey: string;
  path: string;
  method?: "GET" | "POST" | "PUT";
  body?: any;
};

async function brevoCall({ apiKey, path, method = "GET", body }: BrevoCall): Promise<{ ok: boolean; status: number; data: any; text: string }> {
  const res = await fetch(`${BREVO_API}${path}`, {
    method,
    headers: {
      "api-key": apiKey,
      accept: "application/json",
      ...(body ? { "content-type": "application/json" } : {}),
    },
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

export function isBrevoWebhookConfigured(): boolean {
  return Boolean(process.env.BREVO_API_KEY);
}

/** Elenco dei webhook transazionali dell'account Brevo. */
export async function listBrevoWebhooks(): Promise<{ ok: boolean; webhooks: BrevoWebhook[]; error: string }> {
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) return { ok: false, webhooks: [], error: "BREVO_API_KEY non configurata." };
  try {
    const res = await brevoCall({ apiKey, path: "/webhooks?type=transactional" });
    if (isBrevoEmptyWebhookList(res.status, res.data?.code)) {
      return { ok: true, webhooks: [], error: "" };
    }
    if (!res.ok) {
      return { ok: false, webhooks: [], error: `Brevo webhooks (${res.status}): ${res.text.slice(0, 200)}` };
    }
    const list: BrevoWebhook[] = (res.data?.webhooks || []).map((w: any) => ({
      id: Number(w.id),
      url: String(w.url || ""),
      type: String(w.type || ""),
      events: Array.isArray(w.events) ? w.events.map(String) : [],
      description: w.description ? String(w.description) : undefined,
    }));
    return { ok: true, webhooks: list, error: "" };
  } catch (error) {
    return { ok: false, webhooks: [], error: getErrorMessage(error) };
  }
}

export type BrevoSyncResult = {
  ok: boolean;
  action: "created" | "updated" | "unchanged" | "skipped" | "failed";
  message: string;
  webhookId?: number;
};

/**
 * Allinea il webhook transazionale Brevo con il segreto corrente del sito:
 * crea il webhook se manca, aggiorna URL ed eventi se diversi, non tocca gli altri webhook.
 */
export async function syncBrevoWebhook(opts: { appUrl: string; secret: string }): Promise<BrevoSyncResult> {
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) return { ok: false, action: "skipped", message: "BREVO_API_KEY non configurata: webhook Brevo non toccato." };
  if (!opts.appUrl || !opts.secret) {
    return { ok: false, action: "skipped", message: "APP_URL o segreto webhook mancante: webhook Brevo non toccato." };
  }
  const targetUrl = brevoWebhookUrl(opts.appUrl, opts.secret);
  const listing = await listBrevoWebhooks();
  if (!listing.ok) return { ok: false, action: "failed", message: listing.error };

  const ours =
    listing.webhooks.find((w) => isOurBrevoWebhook(w.url, opts.appUrl)) ||
    listing.webhooks.find((w) => tokenFromWebhookUrl(w.url) === opts.secret);

  if (!ours) {
    const res = await brevoCall({
      apiKey,
      path: "/webhooks",
      method: "POST",
      body: {
        url: targetUrl,
        type: "transactional",
        events: BREVO_TRANSACTIONAL_EVENTS,
        description: "Pedale Bellariese - eventi email transazionali",
      },
    });
    if (!res.ok) return { ok: false, action: "failed", message: `Creazione webhook Brevo (${res.status}): ${res.text.slice(0, 200)}` };
    const id = Number(res.data?.id) || undefined;
    return { ok: true, action: "created", message: "Webhook Brevo creato con l'URL del sito.", webhookId: id };
  }

  const desiredEvents = mergeBrevoEvents(ours.events, BREVO_TRANSACTIONAL_EVENTS);
  const urlChanged = ours.url !== targetUrl;
  const eventsMissing = BREVO_TRANSACTIONAL_EVENTS.some((e) => !ours.events.includes(e));
  if (!urlChanged && !eventsMissing) {
    return { ok: true, action: "unchanged", message: "Webhook Brevo giÃ  allineato.", webhookId: ours.id };
  }

  const res = await brevoCall({
    apiKey,
    path: `/webhooks/${ours.id}`,
    method: "PUT",
    body: {
      url: targetUrl,
      events: desiredEvents,
      description: ours.description || "Pedale Bellariese - eventi email transazionali",
    },
  });
  if (!res.ok) return { ok: false, action: "failed", message: `Aggiornamento webhook Brevo (${res.status}): ${res.text.slice(0, 200)}` };
  return {
    ok: true,
    action: "updated",
    message: urlChanged ? "Webhook Brevo aggiornato con l'URL attuale." : "Eventi del webhook Brevo completati.",
    webhookId: ours.id,
  };
}


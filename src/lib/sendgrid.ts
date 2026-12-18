import "server-only";
import { getErrorMessage } from "./utils";
import { BREVO_TRANSACTIONAL_EVENTS, brevoWebhookUrl, isBrevoEmptyWebhookList, isOurBrevoWebhook, mergeBrevoEvents, tokenFromWebhookUrl } from "./webhook-sync";

const SENDGRID_API = "https://api.sendgrid.com/v3";

export type SendGridEvent = {
  sg_message_id: string;
  event: string;
  email: string;
  timestamp: number;
  smtp_id: string;
  reason?: string;
  type?: string;
};

export type SendGridWebhook = {
  id: number;
  url: string;
  enabled: boolean;
  events: string[];
};

type SendGridCall = {
  apiKey: string;
  path: string;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: any;
};

async function sendGridCall({ apiKey, path, method = "GET", body }: SendGridCall): Promise<{ ok: boolean; status: number; data: any; text: string }> {
  const res = await fetch(`${SENDGRID_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      accept: "application/json",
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

export function isSendGridConfigured(): boolean {
  return Boolean(process.env.SENDGRID_API_KEY);
}

/** Elenco dei webhook di SendGrid. */
export async function listSendGridWebhooks(): Promise<{ ok: boolean; webhooks: SendGridWebhook[]; error: string }> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) return { ok: false, webhooks: [], error: "SENDGRID_API_KEY non configurata." };
  try {
    const res = await sendGridCall({ apiKey, path: "/asm/webhooks" });
    if (res.status === 404 || (res.status === 400 && res.data?.errors?.[0]?.field === "webhooks")) {
      return { ok: true, webhooks: [], error: "" };
    }
    if (!res.ok) {
      return { ok: false, webhooks: [], error: `SendGrid webhooks (${res.status}): ${res.text.slice(0, 200)}` };
    }
    const list: SendGridWebhook[] = Array.isArray(res.data) ? res.data.map((w: any) => ({
      id: Number(w.id),
      url: String(w.url || ""),
      enabled: Boolean(w.enabled),
      events: Array.isArray(w.events) ? w.events.map(String) : [],
    })) : [];
    return { ok: true, webhooks: list, error: "" };
  } catch (error) {
    return { ok: false, webhooks: [], error: getErrorMessage(error) };
  }
}

export type SendGridSyncResult = {
  ok: boolean;
  action: "created" | "updated" | "unchanged" | "skipped" | "failed";
  message: string;
  webhookId?: number;
};

/**
 * Allinea il webhook SendGrid con il segreto corrente del sito:
 * crea il webhook se manca, aggiorna URL ed eventi se diversi.
 */
export async function syncSendGridWebhook(opts: { appUrl: string; secret: string }): Promise<SendGridSyncResult> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) return { ok: false, action: "skipped", message: "SENDGRID_API_KEY non configurata: webhook SendGrid non toccato." };
  if (!opts.appUrl || !opts.secret) {
    return { ok: false, action: "skipped", message: "APP_URL o segreto webhook mancante: webhook SendGrid non toccato." };
  }
  const targetUrl = `${opts.appUrl.replace(/\/+$/, "")}/api/webhooks/sendgrid?token=${opts.secret}`;
  const listing = await listSendGridWebhooks();
  if (!listing.ok) return { ok: false, action: "failed", message: listing.error };

  const ours = listing.webhooks.find((w) => w.url === targetUrl);

  if (!ours) {
    const res = await sendGridCall({
      apiKey,
      path: "/asm/webhooks",
      method: "POST",
      body: {
        url: targetUrl,
        enabled: true,
        events: BREVO_TRANSACTIONAL_EVENTS,
      },
    });
    if (!res.ok) return { ok: false, action: "failed", message: `Creazione webhook SendGrid (${res.status}): ${res.text.slice(0, 200)}` };
    const id = Number(res.data?.id) || undefined;
    return { ok: true, action: "created", message: "Webhook SendGrid creato con l'URL del sito.", webhookId: id };
  }

  const eventsMatch = BREVO_TRANSACTIONAL_EVENTS.every((e) => ours.events.includes(e));
  if (ours.enabled && eventsMatch) {
    return { ok: true, action: "unchanged", message: "Webhook SendGrid già allineato.", webhookId: ours.id };
  }

  const res = await sendGridCall({
    apiKey,
    path: `/asm/webhooks/${ours.id}`,
    method: "PATCH",
    body: {
      url: targetUrl,
      enabled: true,
      events: BREVO_TRANSACTIONAL_EVENTS,
    },
  });
  if (!res.ok) return { ok: false, action: "failed", message: `Aggiornamento webhook SendGrid (${res.status}): ${res.text.slice(0, 200)}` };
  return {
    ok: true,
    action: "updated",
    message: "Webhook SendGrid aggiornato.",
    webhookId: ours.id,
  };
}

/** Invia email tramite SendGrid. */
export async function sendEmailViaSendGrid(opts: {
  to: string;
  name?: string;
  subject: string;
  html: string;
  text?: string;
  marketing?: boolean;
  unsubscribeUrl?: string;
  replyTo?: string;
}): Promise<void> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) throw new Error("SENDGRID_API_KEY non configurata.");
  
  const fromEmail = process.env.SENDGRID_FROM_EMAIL || "noreply@pedalebellariese.it";
  const fromName = process.env.SENDGRID_FROM_NAME || "Pedale Bellariese";

  const headers: Record<string, string> = {};
  if (opts.marketing && opts.unsubscribeUrl) {
    headers["List-Unsubscribe"] = `<${opts.unsubscribeUrl}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }

  const body: Record<string, any> = {
    personalizations: [
      {
        to: [{ email: opts.to, name: opts.name || opts.to }],
        headers,
      },
    ],
    from: { email: fromEmail, name: fromName },
    subject: opts.subject,
    content: [
      { type: "text/plain", value: opts.text || "" },
      { type: "text/html", value: opts.html },
    ],
  };

  if (opts.replyTo) {
    body.reply_to = { email: opts.replyTo, name: fromName };
  }

  const res = await sendGridCall({
    apiKey,
    path: "/mail/send",
    method: "POST",
    body,
  });

  if (!res.ok) {
    const text = res.text || JSON.stringify(res.data);
    throw new Error(`SendGrid ha rifiutato l'email (${res.status}): ${text.slice(0, 240)}`);
  }
}
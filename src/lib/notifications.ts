import "server-only";
import * as webpush from "web-push";
import {
  Query,
  countRows,
  createRow,
  getRowSafe,
  getSetting,
  listAllRows,
  listRows,
  setSetting,
  updateRow,
  type AppRow,
} from "./appwrite/server";
import {
  DEFAULT_EMAIL,
  DEFAULT_MEMBER_PREFS,
  DEFAULT_TELEGRAM,
  mergePrefs,
  type EmailSettings,
  type MemberPrefs,
  type TelegramSettings,
} from "./defaults";
import { certificateStatus, latestCertificateByMember, memberHasTag } from "./domain";
import {
  escapeHtml,
  formatDate,
  getBaseUrl,
  getErrorMessage,
  hmacToken,
  markdownToText,
  normalizeEmail,
  parseJson,
  renderMarkdown,
  todayInRome,
  truncate,
  verifyHmacToken,
} from "./utils";

export type EmailChannelSettings = EmailSettings;

export type Recipient = {
  type: "member" | "subscriber" | "user" | "channel";
  id: string;
  name: string;
  email: string;
  userId?: string;
  prefs?: MemberPrefs;
  token?: string;
};

export type ChannelKey = "email" | "inapp" | "telegram" | "push" | "telegram_channel";

export type CampaignInput = {
  title: string;
  subject: string;
  bodyMd: string;
  category: "servizio" | "informativa" | "marketing";
  channels: ChannelKey[];
  audience: any;
  scheduledAt?: string;
  telegramChannel?: boolean;
  createdBy?: string;
};

/* ------------------------------- Configurazione ------------------------------ */

export async function getEmailConfig(): Promise<EmailSettings> {
  const raw = await getSetting<any>("email", {});
  return { ...DEFAULT_EMAIL, ...(raw || {}) };
}

export async function getTelegramConfig(): Promise<TelegramSettings> {
  const raw = await getSetting<any>("telegram", {});
  return { ...DEFAULT_TELEGRAM, ...(raw || {}) };
}

export async function getSystemConfig(): Promise<any> {
  return getSetting<any>("system", {});
}

export async function getVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const system = await getSystemConfig();
  if (system.vapid_public_key && system.vapid_private_key) {
    return { publicKey: system.vapid_public_key, privateKey: system.vapid_private_key };
  }
  const keys = webpush.generateVAPIDKeys();
  const current = await getSetting<any>("system", {});
  await setSetting("system", { ...current, vapid_public_key: keys.publicKey, vapid_private_key: keys.privateKey });
  return keys;
}

/**
 * Segreto di firma dei link di disiscrizione.
 * Separato da `cron_secret` cosÃ¬ ruotare il cron non invalida i link giÃ  spediti.
 * Fallback al vecchio schema `${cron_secret}::unsub` finchÃ© il bootstrap non ha creato `unsubscribe_secret`.
 */
async function getSigningSecret(): Promise<string> {
  const system = await getSystemConfig();
  if (system.unsubscribe_secret) return String(system.unsubscribe_secret);
  return `${system.cron_secret || "pedale-dev"}::unsub`;
}

/** Accetta il segreto nuovo e, per i link giÃ  inviati, anche quello legacy derivato dal cron. */
export async function verifyUnsubscribeToken(memberId: string, token: string): Promise<boolean> {
  if (!memberId || !token) return false;
  const system = await getSystemConfig();
  const secrets = [`${system.cron_secret || "pedale-dev"}::unsub`];
  if (system.unsubscribe_secret) secrets.unshift(String(system.unsubscribe_secret));
  if (system.unsubscribe_legacy_secret) secrets.push(String(system.unsubscribe_legacy_secret));
  return secrets.some((secret) => verifyHmacToken(`member:${memberId}`, token, secret));
}

export function isEmailConfigured(): boolean {
  return Boolean(process.env.BREVO_API_KEY);
}

export function isTelegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN);
}

/* ---------------------------------- Email ---------------------------------- */

export function emailLayout(opts: { title: string; bodyMd: string; unsubscribeUrl?: string; preheader?: string }): string {
  const content = renderMarkdown(opts.bodyMd);
  const unsub = opts.unsubscribeUrl
    ? `<p style="margin:24px 0 0;font-size:12px;line-height:1.6;color:#66707a">Non vuoi ricevere queste comunicazioni? <a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#19364a">Disiscriviti</a>.</p>`
    : "";
  return `<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(opts.title)}</title></head>
<body style="margin:0;padding:0;background:#f3eee4;color:#111a22;font-family:Arial,Helvetica,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(opts.preheader || opts.title)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3eee4;padding:24px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#fbf8f1;border:1px solid #e2d8c8">
        <tr><td style="background:#111a22;padding:22px 28px">
          <div style="font-family:Impact,'Arial Narrow',sans-serif;font-size:26px;letter-spacing:1px;text-transform:uppercase;color:#f3eee4">Pedale <span style="color:#e2402c">Bellariese</span></div>
          <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#c9bfae;margin-top:4px">Bellaria-Igea Marina</div>
        </td></tr>
        <tr><td style="padding:30px 28px 26px">
          <h1 style="margin:0 0 18px;font-family:Impact,'Arial Narrow',sans-serif;font-size:30px;line-height:1.05;text-transform:uppercase;color:#111a22">${escapeHtml(opts.title)}</h1>
          <div style="font-size:15px;line-height:1.65;color:#26323c">${content}</div>
          ${unsub}
        </td></tr>
        <tr><td style="padding:18px 28px;background:#ece4d6;font-size:11px;line-height:1.6;color:#5d6670">
          ASD Pedale Bellariese Â· Bellaria-Igea Marina (RN) Â· Messaggio inviato dal sito del club.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

export async function sendEmailNow(opts: {
  to: string;
  name?: string;
  subject: string;
  html: string;
  text?: string;
  marketing?: boolean;
  unsubscribeUrl?: string;
  replyTo?: string;
}): Promise<void> {
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) throw new Error("BREVO_API_KEY non configurata: il canale email non Ã¨ attivo.");
  const cfg = await getEmailConfig();
  if (!cfg.from_email) throw new Error("Mittente email non configurato in Impostazioni â†’ Email.");
  const headers: Record<string, string> = {};
  if (opts.marketing && opts.unsubscribeUrl) {
    headers["List-Unsubscribe"] = `<${opts.unsubscribeUrl}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  const body: Record<string, any> = {
    sender: { name: cfg.from_name || "Pedale Bellariese", email: cfg.from_email },
    to: [{ email: opts.to, name: opts.name || opts.to }],
    subject: opts.subject,
    htmlContent: opts.html,
    textContent: opts.text || markdownToText(opts.html),
  };
  const replyTo = opts.replyTo || cfg.reply_to;
  if (replyTo) body.replyTo = { email: replyTo, name: cfg.from_name || "Pedale Bellariese" };
  if (Object.keys(headers).length) body.headers = headers;

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Brevo ha rifiutato l'email (${res.status}): ${truncate(text, 240)}`);
  }
}

export async function sendTestEmail(toEmail: string, name: string, subject: string, bodyMd: string) {  const cfg = await getEmailConfig();
  await sendEmailNow({
    to: toEmail,
    name,
    subject: `[TEST] ${subject}`,
    html: emailLayout({ title: subject, bodyMd, preheader: "Invio di prova dal gestionale" }),
    text: markdownToText(bodyMd),
    replyTo: cfg.reply_to || undefined,
  });
}

/* --------------------------------- Telegram -------------------------------- */

async function telegramApi(method: string, payload: Record<string, any>): Promise<any> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN non configurato.");
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.ok === false) {
    throw new Error(`Telegram: ${data?.description || `errore ${res.status}`}`);
  }
  return data?.result;
}

export async function sendTelegramMessage(chatId: string, text: string) {
  if (!isTelegramConfigured()) throw new Error("TELEGRAM_BOT_TOKEN non configurato.");
  await telegramApi("sendMessage", {
    chat_id: chatId,
    text: text.slice(0, 4000),
    disable_web_page_preview: true,
  });
}

export async function sendTelegramChannel(text: string) {
  const cfg = await getTelegramConfig();
  if (!cfg.channel_id) throw new Error("Canale Telegram non configurato in Impostazioni â†’ Telegram.");
  await sendTelegramMessage(cfg.channel_id, text);
}

/**
 * Legge lo stato reale del webhook del bot (getWebhookInfo): URL registrato,
 * aggiornamenti in coda e ultimo errore restituito da Telegram.
 */
export async function getTelegramWebhookInfo(): Promise<{
  ok: boolean;
  url: string;
  pending: number;
  lastError: string;
  message?: string;
}> {
  if (!isTelegramConfigured()) {
    return { ok: false, url: "", pending: 0, lastError: "", message: "TELEGRAM_BOT_TOKEN non configurato." };
  }
  try {
    const result = await telegramApi("getWebhookInfo", {});
    return {
      ok: true,
      url: String(result?.url || ""),
      pending: Number(result?.pending_update_count || 0),
      lastError: String(result?.last_error_message || ""),
    };
  } catch (error) {
    return { ok: false, url: "", pending: 0, lastError: "", message: getErrorMessage(error) };
  }
}

export async function setupTelegramWebhook(baseUrl: string): Promise<{ ok: boolean; message: string }> {
  if (!isTelegramConfigured()) return { ok: false, message: "TELEGRAM_BOT_TOKEN non configurato." };
  const system = await getSystemConfig();
  const secret = system.telegram_webhook_secret;
  if (!secret) return { ok: false, message: "Segreto webhook mancante." };
  try {
    await telegramApi("setWebhook", {
      url: `${baseUrl.replace(/\/+$/, "")}/api/telegram/webhook`,
      secret_token: secret,
      allowed_updates: ["message"],
      drop_pending_updates: false,
    });
    return { ok: true, message: "Webhook Telegram configurato." };
  } catch (error) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/* ----------------------------------- Push ---------------------------------- */

export async function sendPushToUser(
  userId: string,
  payload: { title: string; body: string; url?: string; tag?: string },
): Promise<{ sent: number }> {
  const subs = await listRows("push_subscriptions", [Query.equal("user_id", [userId]), Query.equal("active", [true])], 20);
  if (!subs.length) throw new Error("Nessun dispositivo push attivo per questo socio.");
  const keys = await getVapidKeys();
  const email = (await getEmailConfig()).from_email || "info@pedalebellariese.it";
  webpush.setVapidDetails(`mailto:${email}`, keys.publicKey, keys.privateKey);
  let sent = 0;
  let lastError: any = null;
  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify({ title: payload.title, body: payload.body, url: payload.url || "/area/comunicazioni", tag: payload.tag || "pb" }),
      );
      sent++;
    } catch (error: any) {
      lastError = error;
      if (error?.statusCode === 404 || error?.statusCode === 410) {
        await updateRow("push_subscriptions", sub.$id, { active: false }).catch(() => undefined);
      }
    }
  }
  if (sent === 0) throw new Error(lastError ? `Push: ${getErrorMessage(lastError)}` : "Invio push non riuscito.");
  return { sent };
}

/* ------------------------------- Destinatari ------------------------------- */

export async function getStaffRecipients(roleIds = ["admin", "segreteria", "comunicazioni"]): Promise<Recipient[]> {
  const rows = await listAllRows("user_roles", [], 500).catch(() => []);
  const seen = new Set<string>();
  const out: Recipient[] = [];
  for (const row of rows) {
    if (roleIds.length && !roleIds.includes(row.role_id)) continue;
    const email = normalizeEmail(row.user_email);
    if (!email || seen.has(email)) continue;
    const key = `${row.user_id}|${row.role_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    seen.add(email);
    out.push({
      type: "user",
      id: row.user_id,
      name: row.user_name || email,
      email,
      userId: row.user_id,
    });
  }
  return out;
}

export async function resolveAudience(audienceRaw: any, category: string): Promise<Recipient[]> {
  const audience = typeof audienceRaw === "string" ? parseJson<any>(audienceRaw, {}) : audienceRaw || {};
  const kind = audience.kind || "members";
  const recipients: Recipient[] = [];
  const emails = new Set<string>();
  const add = (r: Recipient) => {
    const email = normalizeEmail(r.email);
    if (email && emails.has(email)) return;
    if (email) emails.add(email);
    recipients.push(r);
  };

  if (kind === "staff") {
    return getStaffRecipients();
  }

  if (kind === "mailing") {
    const subs = await listAllRows("mailing_subscribers", [Query.equal("status", ["confermato"])], 5000).catch(() => []);
    for (const sub of subs) {
      if (!sub.email) continue;
      add({ type: "subscriber", id: sub.$id, name: `${sub.first_name || ""} ${sub.last_name || ""}`.trim() || sub.email, email: normalizeEmail(sub.email), token: sub.token || "" });
    }
    return recipients;
  }

  // kind === "members"
  let members = await listAllRows("members", [], 5000).catch(() => []);
  if ((audience.status || "attivo") === "attivo") {
    members = members.filter((m) => m.status === "attivo");
  } else {
    members = members.filter((m) => m.status !== "cessato");
  }

  const filter = audience.filter || "all";
  if (filter === "cert_expiring" || filter === "cert_missing") {
    const certs = await listAllRows("medical_certificates", [], 5000).catch(() => []);
    const latest = latestCertificateByMember(certs);
    members = members.filter((m) => {
      const cert = latest[m.$id];
      if (filter === "cert_missing") {
        return !cert || certificateStatus(cert).code !== "valido";
      }
      if (!cert) return true;
      const st = certificateStatus(cert);
      return st.code === "in_scadenza" || st.code === "scaduto";
    });
  } else if (filter === "membership_unpaid") {
    const year = Number(todayInRome().slice(0, 4));
    const memberships = await listAllRows("memberships", [Query.equal("season_year", [year])], 5000).catch(() => []);
    const paid = new Set(
      memberships.filter((m) => m.payment_status === "pagato" || m.payment_status === "esente").map((m) => m.member_id),
    );
    members = members.filter((m) => !paid.has(m.$id));
  } else if (filter === "tag") {
    const tag = String(audience.tag || "").trim();
    members = tag ? members.filter((m) => memberHasTag(m, tag)) : [];
  } else if (filter === "event") {
    const eventId = String(audience.event_id || "");
    if (!eventId) {
      members = [];
    } else {
      const regs = await listAllRows("event_registrations", [Query.equal("event_id", [eventId])], 5000).catch(() => []);
      const registered = new Set(regs.filter((r) => r.status !== "annullata").map((r) => r.member_id));
      members = members.filter((m) => registered.has(m.$id));
    }
  }

  for (const m of members) {
    const email = normalizeEmail(m.email);
    if (!email) continue;
    add({
      type: "member",
      id: m.$id,
      name: `${m.first_name || ""} ${m.last_name || ""}`.trim() || email,
      email,
      userId: m.user_id || undefined,
      prefs: mergePrefs(m.prefs),
    });
  }

  if (audience.includeSubscribers || kind === "members+mailing") {
    const subs = await listAllRows("mailing_subscribers", [Query.equal("status", ["confermato"])], 5000).catch(() => []);
    for (const sub of subs) {
      if (!sub.email) continue;
      add({ type: "subscriber", id: sub.$id, name: `${sub.first_name || ""} ${sub.last_name || ""}`.trim() || sub.email, email: normalizeEmail(sub.email), token: sub.token || "" });
    }
  }
  return recipients;
}

export function audienceLabel(audience: any): string {
  const a = typeof audience === "string" ? parseJson<any>(audience, {}) : audience || {};
  if (a.kind === "mailing") return "Solo mailing list";
  if (a.kind === "staff") return "Staff";
  const who = (a.status || "attivo") === "attivo" ? "Soci attivi" : "Tutti i soci";
  const filter =
    a.filter === "cert_expiring"
      ? " Â· certificato in scadenza o scaduto"
      : a.filter === "cert_missing"
        ? " Â· senza certificato valido"
        : a.filter === "membership_unpaid"
          ? " Â· quota non pagata"
          : a.filter === "tag"
            ? ` Â· tag ${a.tag || "â€”"}`
            : a.filter === "event"
              ? ` Â· iscritti a ${a.event_title || "evento selezionato"}`
              : "";
  return `${who}${filter}${a.includeSubscribers ? " + mailing list" : ""}`;
}

/* ------------------------- Accodamento e spedizione ------------------------ */

function shouldDeliver(r: Recipient, channel: ChannelKey, category: string): { ok: boolean; reason?: string } {
  if (channel === "telegram_channel") return { ok: true };
  if (channel === "email") {
    if (!r.email) return { ok: false, reason: "Email mancante" };
    if (category === "marketing") {
      if (r.type === "subscriber") return { ok: true };
      if (r.type === "member") return { ok: (r.prefs || DEFAULT_MEMBER_PREFS).email_marketing, reason: "Consenso marketing assente" };
      return { ok: false, reason: "Destinatario non in mailing list" };
    }
    if (r.type === "member") return { ok: (r.prefs || DEFAULT_MEMBER_PREFS).email_service !== false, reason: "Email di servizio disattivate" };
    if (r.type === "subscriber") return { ok: false, reason: "Gli iscritti alla mailing list ricevono solo newsletter" };
    return { ok: true };
  }
  if (category === "marketing") return { ok: false, reason: "Canale non disponibile per il marketing" };
  if (!r.userId) return { ok: false, reason: "Nessun account collegato" };
  const prefs = r.prefs || DEFAULT_MEMBER_PREFS;
  if (channel === "inapp") return { ok: prefs.inapp !== false, reason: "Notifiche interne disattivate" };
  if (channel === "telegram") return { ok: prefs.telegram !== false, reason: "Telegram disattivato" };
  if (channel === "push") return { ok: prefs.push !== false, reason: "Push disattivato" };
  return { ok: false };
}

async function queueDeliveriesForRecipients(opts: {
  messageId: string;
  channels: ChannelKey[];
  recipients: Recipient[];
  category: string;
  telegramChannel?: boolean;
}) {
  const now = new Date().toISOString();
  let queued = 0;
  const rows: Array<Record<string, any>> = [];
  for (const r of opts.recipients) {
    for (const channel of opts.channels) {
      if (channel === "telegram_channel") continue;
      const check = shouldDeliver(r, channel, opts.category);
      if (!check.ok) continue;
      const userTargeted = channel === "inapp" || channel === "telegram" || channel === "push";
      rows.push({
        message_id: opts.messageId,
        channel,
        recipient_type: r.type,
        recipient_id: userTargeted && r.userId ? r.userId : r.id,
        recipient_name: r.name || "",
        address: channel === "email" ? r.email : "",
        status: "in_coda",
        attempts: 0,
        created_at: now,
      });
      queued++;
    }
  }
  if (opts.telegramChannel && opts.category !== "marketing") {
    const cfg = await getTelegramConfig();
    if (cfg.channel_id) {
      rows.push({
        message_id: opts.messageId,
        channel: "telegram_channel",
        recipient_type: "channel",
        recipient_id: "telegram_channel",
        recipient_name: cfg.channel_name || "Canale Telegram",
        address: cfg.channel_id,
        status: "in_coda",
        attempts: 0,
        created_at: now,
      });
      queued++;
    }
  }
  const worker = async (row: Record<string, any>) => {
    await createRow("message_deliveries", row);
  };
  // piccoli lotti paralleli per non sovraccaricare Appwrite
  for (let i = 0; i < rows.length; i += 8) {
    await Promise.all(rows.slice(i, i + 8).map(worker));
  }
  return queued;
}

async function createMessageRow(input: {
  title: string;
  subject: string;
  bodyMd: string;
  category: string;
  channels: string[];
  audience: any;
  status: string;
  scheduledAt?: string;
  createdBy?: string;
}): Promise<AppRow> {
  return createRow("messages", {
    title: input.title,
    subject: input.subject || input.title,
    body_md: input.bodyMd,
    category: input.category,
    channels: input.channels,
    audience: JSON.stringify(input.audience || {}),
    status: input.status,
    scheduled_at: input.scheduledAt || null,
    created_by: input.createdBy || "",
    created_at: new Date().toISOString(),
    stats: JSON.stringify({ total: 0, queued: 0, sent: 0, failed: 0, skipped: 0 }),
  });
}

export async function queueBulkMessage(opts: {
  title: string;
  subject?: string;
  bodyMd: string;
  category: "servizio" | "informativa" | "marketing";
  channels: ChannelKey[];
  recipients: Recipient[];
  audience?: any;
  telegramChannel?: boolean;
  createdBy?: string;
  processNow?: boolean;
}): Promise<{ messageId: string; queued: number }> {
  const message = await createMessageRow({
    title: opts.title,
    subject: opts.subject || opts.title,
    bodyMd: opts.bodyMd,
    category: opts.category,
    channels: opts.channels,
    audience: opts.audience || { resolved: opts.recipients.length },
    status: "in_invio",
    createdBy: opts.createdBy,
  });
  const queued = await queueDeliveriesForRecipients({
    messageId: message.$id,
    channels: opts.channels,
    recipients: opts.recipients,
    category: opts.category,
    telegramChannel: opts.telegramChannel,
  });
  await recomputeMessageStats(message.$id);
  if (opts.processNow !== false && queued > 0) {
    await processQueue(40).catch((error) => console.warn("[queue] process:", getErrorMessage(error)));
  }
  return { messageId: message.$id, queued };
}

export async function dispatchCampaign(input: CampaignInput & { createdBy?: string }): Promise<{
  messageId?: string;
  queued: number;
  recipients: number;
  message: string;
}> {
  const channels = input.category === "marketing" ? ["email" as ChannelKey] : input.channels;
  const recipients = await resolveAudience(input.audience, input.category);
  if (!recipients.length) {
    throw new Error("Nessun destinatario corrisponde all'audience selezionata.");
  }
  if (input.scheduledAt && new Date(input.scheduledAt).getTime() > Date.now() + 60_000) {
    const message = await createMessageRow({
      title: input.title,
      subject: input.subject || input.title,
      bodyMd: input.bodyMd,
      category: input.category,
      channels,
      audience: input.audience,
      status: "programmata",
      scheduledAt: input.scheduledAt,
      createdBy: input.createdBy,
    });
    return { messageId: message.$id, queued: 0, recipients: recipients.length, message: "Campagna programmata." };
  }
  const res = await queueBulkMessage({
    title: input.title,
    subject: input.subject || input.title,
    bodyMd: input.bodyMd,
    category: input.category,
    channels,
    recipients,
    audience: input.audience,
    telegramChannel: input.telegramChannel,
    createdBy: input.createdBy,
    processNow: true,
  });
  return { messageId: res.messageId, queued: res.queued, recipients: recipients.length, message: "Campagna messa in coda." };
}

export async function releaseScheduledMessages(): Promise<number> {
  const now = Date.now();
  const scheduled = await listAllRows("messages", [Query.equal("status", ["programmata"])], 200).catch(() => []);
  let released = 0;
  for (const message of scheduled) {
    if (!message.scheduled_at || new Date(message.scheduled_at).getTime() > now) continue;
    const category = message.category || "informativa";
    const audience = parseJson<any>(message.audience, {});
    const channels = (message.channels || ["email"]).filter((c: string) => c !== "telegram_channel") as ChannelKey[];
    const telegramChannel = (message.channels || []).includes("telegram_channel");
    const recipients = await resolveAudience(audience, category);
    await queueDeliveriesForRecipients({ messageId: message.$id, channels, recipients, category, telegramChannel });
    await updateRow("messages", message.$id, { status: "in_invio" });
    released++;
  }
  return released;
}

async function getNotificationSecret(): Promise<string> {
  return getSigningSecret();
}

async function unsubscribeUrlForRecipient(
  recipientType: string,
  recipientId: string,
  channel: string,
): Promise<string | undefined> {
  if (channel !== "email") return undefined;
  const base = await getBaseUrl();
  if (recipientType === "member") {
    const secret = await getNotificationSecret();
    const token = hmacToken(`member:${recipientId}`, secret);
    return `${base}/disiscrizione?k=m&t=${encodeURIComponent(token)}&id=${encodeURIComponent(recipientId)}`;
  }
  if (recipientType === "subscriber") {
    const sub = await getRowSafe("mailing_subscribers", recipientId);
    if (sub?.token) return `${base}/disiscrizione?k=s&t=${encodeURIComponent(sub.token)}`;
  }
  return undefined;
}

async function deliverOne(delivery: AppRow, message: AppRow): Promise<{ status: "inviata" | "saltata"; error?: string }> {
  const channel = delivery.channel as ChannelKey;
  const category = message.category || "informativa";
  const title = message.title || "Comunicazione";
  const bodyMd = message.body_md || "";
  const subject = message.subject || title;

  if (channel === "inapp") {
    await createRow("notifications", {
      user_id: delivery.recipient_id,
      title,
      body: truncate(markdownToText(bodyMd), 600),
      link: "/area/comunicazioni",
      category,
      created_at: new Date().toISOString(),
    });
    return { status: "inviata" };
  }

  if (channel === "telegram_channel") {
    await sendTelegramChannel(`${title}\n\n${markdownToText(bodyMd)}`);
    return { status: "inviata" };
  }

  if (channel === "telegram") {
    const link = await getRowSafe("telegram_links", delivery.recipient_id);
    if (!link || !link.active || !link.chat_id) throw new Error("Telegram non collegato");
    await sendTelegramMessage(link.chat_id, `${title}\n\n${markdownToText(bodyMd)}`);
    return { status: "inviata" };
  }

  if (channel === "push") {
    await sendPushToUser(delivery.recipient_id, {
      title,
      body: truncate(markdownToText(bodyMd), 160),
      url: "/area/comunicazioni",
      tag: message.$id,
    });
    return { status: "inviata" };
  }

  if (channel === "email") {
    const unsub = category === "marketing" ? await unsubscribeUrlForRecipient(delivery.recipient_type, delivery.recipient_id, "email") : undefined;
    const html = emailLayout({ title, bodyMd, unsubscribeUrl: unsub, preheader: subject });
    await sendEmailNow({
      to: delivery.address,
      name: delivery.recipient_name || delivery.address,
      subject,
      html,
      text: markdownToText(bodyMd),
      marketing: category === "marketing",
      unsubscribeUrl: unsub,
    });
    return { status: "inviata" };
  }

  throw new Error(`Canale sconosciuto: ${channel}`);
}

export async function recomputeMessageStats(messageId: string): Promise<void> {
  try {
    const rows = await listAllRows("message_deliveries", [Query.equal("message_id", [messageId])], 5000);
    const stats = { total: rows.length, queued: 0, sent: 0, failed: 0, skipped: 0 };
    for (const row of rows) {
      if (row.status === "in_coda") stats.queued++;
      else if (row.status === "inviata") stats.sent++;
      else if (row.status === "fallita") stats.failed++;
      else if (row.status === "saltata") stats.skipped++;
    }
    const message = await getRowSafe("messages", messageId);
    if (!message) return;
    const patch: Record<string, any> = { stats: JSON.stringify(stats) };
    if (stats.queued === 0 && message.status === "in_invio") {
      patch.status = "inviata";
      patch.sent_at = new Date().toISOString();
    }
    await updateRow("messages", messageId, patch);
  } catch (error) {
    console.warn("[queue] stats:", getErrorMessage(error));
  }
}

export async function processQueue(limit = 30): Promise<{ processed: number; sent: number; retry: number; failed: number }> {
  const summary = { processed: 0, sent: 0, retry: 0, failed: 0 };
  let due: AppRow[] = [];
  try {
    due = await listRows("message_deliveries", [Query.equal("status", ["in_coda"]), Query.orderAsc("created_at")], limit);
  } catch (error) {
    console.warn("[queue] lettura coda:", getErrorMessage(error));
    return summary;
  }
  const messages = new Map<string, AppRow | null>();
  const touchedMessages = new Set<string>();

  for (const delivery of due) {
    summary.processed++;
    touchedMessages.add(delivery.message_id);
    if (!messages.has(delivery.message_id)) {
      messages.set(delivery.message_id, await getRowSafe("messages", delivery.message_id).catch(() => null));
    }
    const message = messages.get(delivery.message_id);
    if (!message) {
      await updateRow("message_deliveries", delivery.$id, { status: "saltata", last_error: "Messaggio non trovato" }).catch(() => undefined);
      summary.failed++;
      continue;
    }
    if (message.status === "annullata") {
      await updateRow("message_deliveries", delivery.$id, { status: "saltata", last_error: "Campagna annullata" }).catch(() => undefined);
      continue;
    }
    try {
      const result = await deliverOne(delivery, message);
      await updateRow("message_deliveries", delivery.$id, {
        status: result.status,
        attempts: Number(delivery.attempts || 0) + 1,
        sent_at: new Date().toISOString(),
      });
      if (result.status === "inviata") summary.sent++;
    } catch (error) {
      const attempts = Number(delivery.attempts || 0) + 1;
      const permanentConfigError = /non configurat|Mittente email non configurato/i.test(getErrorMessage(error));
      const nextStatus = attempts >= 3 ? "fallita" : permanentConfigError ? "in_coda" : "in_coda";
      await updateRow("message_deliveries", delivery.$id, {
        attempts,
        last_error: getErrorMessage(error).slice(0, 500),
        status: nextStatus,
      }).catch(() => undefined);
      if (nextStatus === "fallita") summary.failed++;
      else summary.retry++;
    }
  }
  for (const messageId of touchedMessages) {
    await recomputeMessageStats(messageId);
  }
  return summary;
}

export async function createNotification(input: { userId: string; title: string; body: string; link?: string; category?: string }) {
  if (!input.userId) return;
  await createRow("notifications", {
    user_id: input.userId,
    title: input.title,
    body: truncate(input.body, 800),
    link: input.link || "/area/comunicazioni",
    category: input.category || "servizio",
    created_at: new Date().toISOString(),
  }).catch((error) => console.warn("[notify] in-app:", getErrorMessage(error)));
}

export async function sendMailingConfirmation(sub: { email: string; first_name?: string; token: string }) {
  const base = await getBaseUrl();
  const link = `${base}/api/mailing/conferma?token=${encodeURIComponent(sub.token)}`;
  const bodyMd = `Ciao${sub.first_name ? ` ${sub.first_name}` : ""},

hai chiesto di iscriverti alla mailing list del **Pedale Bellariese**.

Conferma la tua iscrizione con un clic:

[Conferma iscrizione](${link})

Se non sei stato tu, ignora questa email: senza conferma non riceverai nessuna comunicazione.`;
  await sendEmailNow({
    to: sub.email,
    name: sub.first_name || sub.email,
    subject: "Conferma la tua iscrizione alla mailing list",
    html: emailLayout({ title: "Conferma l'iscrizione", bodyMd }),
    text: markdownToText(bodyMd),
  });
}

export async function sendVerificationApprovedEmail(opts: { to: string; name: string; expiresOn: string }) {
  const bodyMd = `Ciao ${opts.name},

il tuo certificato medico Ã¨ stato verificato e approvato dalla segreteria. Scadenza registrata: **${formatDate(opts.expiresOn)}**.

Ricorda di caricare il rinnovo prima della scadenza dalla tua area soci.`;
  await sendEmailNow({
    to: opts.to,
    name: opts.name,
    subject: "Certificato medico approvato",
    html: emailLayout({ title: "Certificato approvato", bodyMd }),
    text: markdownToText(bodyMd),
  }).catch((error) => console.warn("[cert] email approvazione:", getErrorMessage(error)));
}

export async function countDeliveriesForMessage(messageId: string) {
  const rows = await listAllRows("message_deliveries", [Query.equal("message_id", [messageId])], 5000).catch(() => []);
  return rows.length;
}


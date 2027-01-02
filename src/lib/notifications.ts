import * as webpush from "web-push";
import { brevoEmailPayload, emailProviderFromEnv, sendgridEmailPayload, type EmailFileAttachment } from "./email-payload";
import {
  createDoc,
  updateDoc,
  getDoc,
  docRef,
  listDocs,
  listAllDocs,
  countDocs,
  where,
  orderBy,
  getSetting,
  setSetting,
  runTransaction,
  COLLECTIONS,
  FieldValue,
} from "@/lib/data/db";
import { downloadMedia, downloadPrivateFile } from "./object-storage";
import { isStaleClaim } from "./queue-claim";
import { isCancelledMessage, isScheduledMessage, isScheduledMessageDue } from "./campaign-status";
import { emptyMessageStats, messageStatsFromDeliveries } from "./communication-metrics";
import {
  emailAttachmentsHtml,
  emailAttachmentsText,
  normalizeCommunicationAttachmentRefs,
  type CommunicationAttachmentRef,
} from "./communication-attachments";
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
import { guardianEmails, minorGuardians } from "./guardians";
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
  type: "member" | "subscriber" | "user" | "channel" | "guardian";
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
  attachments?: CommunicationAttachmentRef[];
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

async function getSigningSecret(): Promise<string> {
  const system = await getSystemConfig();
  if (system.unsubscribe_secret) return String(system.unsubscribe_secret);
  return system.cron_secret ? `${system.cron_secret}::unsub` : "";
}

export async function verifyUnsubscribeToken(memberId: string, token: string): Promise<boolean> {
  if (!memberId || !token) return false;
  const system = await getSystemConfig();
  const secrets = system.cron_secret ? [`${system.cron_secret}::unsub`] : [];
  if (system.unsubscribe_secret) secrets.unshift(String(system.unsubscribe_secret));
  if (system.unsubscribe_legacy_secret) secrets.push(String(system.unsubscribe_legacy_secret));
  return secrets.some((secret) => verifyHmacToken(`member:${memberId}`, token, secret));
}

export function isEmailConfigured(): boolean {
  return emailProviderFromEnv() !== "";
}

export function isTelegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN);
}

/* ---------------------------------- Email ---------------------------------- */

export type EmailLayoutOptions = {
  title: string;
  bodyMd: string;
  unsubscribeUrl?: string;
  preheader?: string;
  /** URL pubblico del sito: rende assoluti link e immagini relativi del corpo. */
  baseUrl?: string;
  /** Documenti PDF allegati alla comunicazione, mostrati con nome e link di download. */
  attachments?: CommunicationAttachmentRef[];
};

/** Contenuto HTML dell'email (tabelle e stili inline): è quello che si vede
 *  nell'anteprima del composer e dentro il documento completo di emailLayout. */
export function emailContent(opts: EmailLayoutOptions): string {
  const content = renderMarkdown(opts.bodyMd, { baseUrl: opts.baseUrl });
  const attachments = emailAttachmentsHtml(opts.attachments, opts.baseUrl);
  const unsub = opts.unsubscribeUrl
    ? `<p style="margin:24px 0 0;font-size:12px;line-height:1.6;color:#4c5a61">Non vuoi ricevere queste comunicazioni? <a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#0a7a88">Disiscriviti</a>.</p>`
    : "";
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f7f7f7;padding:24px 12px;border-collapse:collapse">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#ffffff;border:1px solid #d9dee0;border-collapse:collapse">
        <tr><td style="background:#001319;padding:22px 28px">
          <div style="font-family:Impact,'Arial Narrow',sans-serif;font-size:26px;letter-spacing:1px;text-transform:uppercase;color:#f7f7f7">Pedale <span style="color:#1DBECF">Bellariese</span></div>
          <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#b8c4c8;margin-top:4px">Bellaria-Igea Marina</div>
        </td></tr>
        <tr><td style="padding:30px 28px 26px">
          <h1 style="margin:0 0 18px;font-family:Impact,'Arial Narrow',sans-serif;font-size:30px;line-height:1.05;text-transform:uppercase;color:#001319">${escapeHtml(opts.title)}</h1>
          <div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;color:#26323c">${content}</div>
          ${attachments}
          ${unsub}
        </td></tr>
        <tr><td style="padding:18px 28px;background:#eef1f2;font-size:11px;line-height:1.6;color:#4c5a61">
          ASD Pedale Bellariese · Bellaria-Igea Marina (RN) · Messaggio inviato dal sito del club.
        </td></tr>
      </table>
    </td></tr>
  </table>`;
}

export function emailLayout(opts: EmailLayoutOptions): string {
  return `<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(opts.title)}</title></head>
<body style="margin:0;padding:0;background:#f7f7f7;color:#001319;font-family:Arial,Helvetica,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(opts.preheader || opts.title)}</div>
  ${emailContent(opts)}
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
  /** Id della consegna: viaggia nei custom_args del provider e torna negli eventi del webhook. */
  deliveryId?: string;
  fileAttachments?: EmailFileAttachment[];
}): Promise<void> {
  const provider = emailProviderFromEnv();
  if (!provider) throw new Error("Né SENDGRID_API_KEY né BREVO_API_KEY configurate: il canale email non è attivo.");
  const fromEmail = process.env.SENDGRID_FROM_EMAIL || process.env.EMAIL_FROM || "noreply@pedalebellariese.it";
  const fromName = process.env.SENDGRID_FROM_NAME || "Pedale Bellariese";
  const message = {
    to: opts.to,
    name: opts.name,
    subject: opts.subject,
    html: opts.html,
    text: opts.text || markdownToText(opts.html),
    marketing: opts.marketing,
    unsubscribeUrl: opts.unsubscribeUrl,
    replyTo: opts.replyTo,
    deliveryId: opts.deliveryId,
    fileAttachments: opts.fileAttachments,
  };

  if (provider === "brevo") {
    const apiKey = String(process.env.BREVO_API_KEY || "").trim();
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(brevoEmailPayload(message, { email: fromEmail, name: fromName })),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Brevo ha rifiutato l'email (${res.status}): ${truncate(text, 240)}`);
    }
    return;
  }


  const apiKey = String(process.env.SENDGRID_API_KEY || "").trim();
  const res = await fetch(`https://api.sendgrid.com/v3/mail/send`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify(sendgridEmailPayload(message, { email: fromEmail, name: fromName })),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`SendGrid ha rifiutato l'email (${res.status}): ${truncate(text, 240)}`);
  }
}

export async function sendTestEmail(
  toEmail: string,
  name: string,
  subject: string,
  bodyMd: string,
  attachments: CommunicationAttachmentRef[] = [],
) {
  const cfg = await getEmailConfig();
  const baseUrl = await getBaseUrl();
  const refs = normalizeCommunicationAttachmentRefs(attachments);
  const text = [markdownToText(bodyMd), emailAttachmentsText(refs, baseUrl)].filter(Boolean).join("\n\n");
  await sendEmailNow({
    to: toEmail,
    name,
    subject: `[TEST] ${subject}`,
    html: emailLayout({ title: subject, bodyMd, preheader: "Invio di prova dal gestionale", baseUrl, attachments: refs }),
    text,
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
  if (!cfg.channel_id) throw new Error("Canale Telegram non configurato in Impostazioni → Telegram.");
  await sendTelegramMessage(cfg.channel_id, text);
}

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
  const subs = await listDocs(COLLECTIONS.pushSubscriptions, [where("userId", "==", userId), where("active", "==", true)], null, 20);
  if (!subs.length) throw new Error("Nessun dispositivo push attivo per questo socio.");
  const keys = await getVapidKeys();
  const email = (await getEmailConfig()).from_email || "pedalebellariese@gmail.com";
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
        await updateDoc(COLLECTIONS.pushSubscriptions, sub.id, { active: false }).catch(() => undefined);
      }
    }
  }
  if (sent === 0) throw new Error(lastError ? `Push: ${getErrorMessage(lastError)}` : "Invio push non riuscito.");
  return { sent };
}

/* ------------------------------- Destinatari ------------------------------- */

export async function getStaffRecipients(roleIds = ["admin", "segreteria", "comunicazioni"]): Promise<Recipient[]> {
  const rows = await listAllDocs(COLLECTIONS.userRoles, [], null, 500).catch(() => []);
  const seen = new Set<string>();
  const out: Recipient[] = [];
  for (const row of rows) {
    if (roleIds.length && !roleIds.includes(row.roleId)) continue;
    const email = normalizeEmail(row.userEmail);
    if (!email || seen.has(email)) continue;
    const key = `${row.userId}|${row.roleId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    seen.add(email);
    out.push({
      type: "user",
      id: row.userId,
      name: row.userName || email,
      email,
      userId: row.userId,
    });
  }
  return out;
}

/** Destinatari tutori (solo email) di un socio minorenne, con email valida. */
export function memberGuardianRecipients(member: any, today = todayInRome()): Recipient[] {
  if (!member) return [];
  const emails = new Set(guardianEmails(member, today));
  if (!emails.size) return [];
  const memberId = String(member.id || member.memberId || "");
  return minorGuardians(member, today)
    .filter((guardian) => emails.has(guardian.email))
    .map((guardian) => ({
      type: "guardian" as const,
      id: `${memberId}:${guardian.id}`,
      name: guardian.name || guardian.email,
      email: guardian.email,
    }));
}

/**
 * Destinatari di un socio: il socio stesso (email e account collegato) e, per
 * i minorenni, i tutori via email. Le email duplicate vengono inviate una volta.
 */
export function memberRecipients(member: any, today = todayInRome()): Recipient[] {
  if (!member) return [];
  const list: Recipient[] = [];
  const email = normalizeEmail(member.email);
  if (email || member.userId) {
    list.push({
      type: "member",
      id: String(member.id || ""),
      name: `${member.firstName || ""} ${member.lastName || ""}`.trim() || email || String(member.id || ""),
      email,
      userId: member.userId || undefined,
      prefs: mergePrefs(member.prefs),
    });
  }
  const seen = new Set<string>(email ? [email] : []);
  for (const recipient of memberGuardianRecipients(member, today)) {
    const guardianEmail = normalizeEmail(recipient.email);
    if (!guardianEmail || seen.has(guardianEmail)) continue;
    seen.add(guardianEmail);
    list.push(recipient);
  }
  return list;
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
    const subs = await listAllDocs(COLLECTIONS.mailingSubscribers, [where("status", "==", "confermato")], null, 5000).catch(() => []);
    for (const sub of subs) {
      if (!sub.email) continue;
      add({ type: "subscriber", id: sub.id, name: `${sub.firstName || ""} ${sub.lastName || ""}`.trim() || sub.email, email: normalizeEmail(sub.email), token: sub.token || "" });
    }
    return recipients;
  }

  let members = await listAllDocs(COLLECTIONS.members, [], orderBy("createdAt", "desc"), 5000).catch(() => []);
  if ((audience.status || "attivo") === "attivo") {
    members = members.filter((m) => m.status === "attivo");
  } else {
    members = members.filter((m) => m.status !== "cessato");
  }

  const filter = audience.filter || "all";
  if (filter === "cert_expiring" || filter === "cert_missing") {
    const certs = await listAllDocs(COLLECTIONS.medicalCertificates, [], null, 5000).catch(() => []);
    const latest = latestCertificateByMember(certs);
    members = members.filter((m) => {
      const cert = latest[m.id];
      if (filter === "cert_missing") {
        return !cert || certificateStatus(cert).code !== "valido";
      }
      if (!cert) return true;
      const st = certificateStatus(cert);
      return st.code === "in_scadenza" || st.code === "scaduto";
    });
  } else if (filter === "membership_unpaid") {
    const year = Number(todayInRome().slice(0, 4));
    const memberships = await listAllDocs(COLLECTIONS.memberships, [where("seasonYear", "==", year)], null, 5000).catch(() => []);
    const paid = new Set(
      memberships.filter((m) => m.paymentStatus === "pagato" || m.paymentStatus === "esente").map((m) => m.memberId),
    );
    members = members.filter((m) => !paid.has(m.id));
  } else if (filter === "tag") {
    const tag = String(audience.tag || "").trim();
    members = tag ? members.filter((m) => memberHasTag(m, tag)) : [];
  } else if (filter === "event") {
    const eventId = String(audience.event_id || "");
    if (!eventId) {
      members = [];
    } else {
      const regs = await listAllDocs(COLLECTIONS.eventRegistrations, [where("eventId", "==", eventId)], null, 5000).catch(() => []);
      const registered = new Set(regs.filter((r) => r.status !== "annullata").map((r) => r.memberId));
      members = members.filter((m) => registered.has(m.id));
    }
  }

  const today = todayInRome();
  for (const m of members) {
    const email = normalizeEmail(m.email);
    if (email) {
      add({
        type: "member",
        id: m.id,
        name: `${m.firstName || ""} ${m.lastName || ""}`.trim() || email,
        email,
        userId: m.userId || undefined,
        prefs: mergePrefs(m.prefs),
      });
    }
    if (category !== "marketing") {
      for (const guardian of memberGuardianRecipients(m, today)) add(guardian);
    }
  }

  if (audience.includeSubscribers || kind === "members+mailing") {
    const subs = await listAllDocs(COLLECTIONS.mailingSubscribers, [where("status", "==", "confermato")], null, 5000).catch(() => []);
    for (const sub of subs) {
      if (!sub.email) continue;
      add({ type: "subscriber", id: sub.id, name: `${sub.firstName || ""} ${sub.lastName || ""}`.trim() || sub.email, email: normalizeEmail(sub.email), token: sub.token || "" });
    }
  }
  return recipients;
}

export function audienceLabel(audience: any): string {
  const a = typeof audience === "string" ? parseJson<any>(audience, {}) : audience || {};
  if (a.kind === "mailing") return "Solo mailing list";
  if (a.kind === "staff") return "Staff";
  if (a.kind === "staff_digest") return "Staff · digest settimanale";
  if (a.kind === "expense_digest") return "Amministratori · riepilogo mensile spese";
  if (a.kind === "annual_balance_digest") return "Amministratori · bilancio annuale";
  if (a.kind === "expense_budget_alert") return "Amministratori · budget spese superato";
  const who = (a.status || "attivo") === "attivo" ? "Soci attivi" : "Tutti i soci";
  const filter =
    a.filter === "cert_expiring"
      ? " · certificato in scadenza o scaduto"
      : a.filter === "cert_missing"
        ? " · senza certificato valido"
        : a.filter === "membership_unpaid"
          ? " · quota non pagata"
          : a.filter === "tag"
            ? ` · tag ${a.tag || "—"}`
            : a.filter === "event"
              ? ` · iscritti a ${a.event_title || "evento selezionato"}`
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
        messageId: opts.messageId,
        channel,
        recipientType: r.type,
        recipientId: userTargeted && r.userId ? r.userId : r.id,
        recipientName: r.name || "",
        address: channel === "email" ? r.email : "",
        status: "in_coda",
        attempts: 0,
        createdAt: now,
      });
      queued++;
    }
  }
  if (opts.telegramChannel && opts.category !== "marketing") {
    const cfg = await getTelegramConfig();
    if (cfg.channel_id) {
      rows.push({
        messageId: opts.messageId,
        channel: "telegram_channel",
        recipientType: "channel",
        recipientId: "telegram_channel",
        recipientName: cfg.channel_name || "Canale Telegram",
        address: cfg.channel_id,
        status: "in_coda",
        attempts: 0,
        createdAt: now,
      });
      queued++;
    }
  }
  if (rows.length) {
    const batch = (await import("@/lib/data/db")).getBatch();
    for (const row of rows) {
      const ref = (await import("@/lib/data/db")).docRef(COLLECTIONS.messageDeliveries);
      batch.set(ref, row);
    }
    await batch.commit();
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
  attachments?: CommunicationAttachmentRef[];
  link?: string;
  entityType?: string;
  entityId?: string;
}): Promise<string> {
  return createDoc(COLLECTIONS.messages, {
    title: input.title,
    subject: input.subject || input.title,
    bodyMd: input.bodyMd,
    category: input.category,
    channels: input.channels,
    audience: JSON.stringify(input.audience || {}),
    status: input.status,
    scheduledAt: input.scheduledAt || null,
    createdBy: input.createdBy || "",
    attachments: normalizeCommunicationAttachmentRefs(input.attachments),
    ...(input.link ? { link: String(input.link).trim() } : {}),
    ...(input.entityType ? { entityType: String(input.entityType) } : {}),
    ...(input.entityId ? { entityId: String(input.entityId) } : {}),
    stats: JSON.stringify(emptyMessageStats()),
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
  attachments?: CommunicationAttachmentRef[];
  link?: string;
  entityType?: string;
  entityId?: string;
}): Promise<{ messageId: string; queued: number }> {
  const messageId = await createMessageRow({
    title: opts.title,
    subject: opts.subject || opts.title,
    bodyMd: opts.bodyMd,
    category: opts.category,
    channels: opts.channels,
    audience: opts.audience || { resolved: opts.recipients.length },
    status: "in_invio",
    createdBy: opts.createdBy,
    attachments: opts.attachments,
    link: opts.link,
    entityType: opts.entityType,
    entityId: opts.entityId,
  });
  const queued = await queueDeliveriesForRecipients({
    messageId,
    channels: opts.channels,
    recipients: opts.recipients,
    category: opts.category,
    telegramChannel: opts.telegramChannel,
  });
  await recomputeMessageStats(messageId);
  if (opts.processNow !== false && queued > 0) {
    await processQueue(40).catch((error) => console.warn("[queue] process:", getErrorMessage(error)));
  }
  return { messageId, queued };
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
    const messageId = await createMessageRow({
      title: input.title,
      subject: input.subject || input.title,
      bodyMd: input.bodyMd,
      category: input.category,
      channels,
      audience: input.audience,
      status: "programmata",
      scheduledAt: input.scheduledAt,
      createdBy: input.createdBy,
      attachments: input.attachments,
    });
    return { messageId, queued: 0, recipients: recipients.length, message: "Campagna programmata." };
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
    attachments: input.attachments,
  });
  return { messageId: res.messageId, queued: res.queued, recipients: recipients.length, message: "Campagna messa in coda." };
}

export async function releaseScheduledMessages(): Promise<number> {
  const now = Date.now();
  const scheduled = await listAllDocs(COLLECTIONS.messages, [where("status", "==", "programmata")], null, 200).catch(() => []);
  let released = 0;
  for (const message of scheduled) {
    if (!isScheduledMessageDue(message, now)) continue;
    // Il passaggio a «in_invio» avviene in transazione: se un altro ciclo (cron o
    // «Esegui ciclo ora») ha già preso in carico il messaggio o lo ha annullato,
    // le consegne non si duplicano e il messaggio annullato resta tale.
    const claimed = await runTransaction(async (tx) => {
      const ref = docRef(COLLECTIONS.messages, message.id);
      const snap = await tx.get(ref);
      if (!snap.exists) return false;
      const data = snap.data() as any;
      if (!isScheduledMessage(data)) return false;
      tx.update(ref, { status: "in_invio", releasedAt: new Date().toISOString(), updatedAt: FieldValue.serverTimestamp() });
      return true;
    }).catch(() => false);
    if (!claimed) continue;
    try {
      const category = message.category || "informativa";
      const audience = parseJson<any>(message.audience, {});
      const channels = (message.channels || ["email"]).filter((c: string) => c !== "telegram_channel") as ChannelKey[];
      const telegramChannel = (message.channels || []).includes("telegram_channel");
      const recipients = await resolveAudience(audience, category);
      await queueDeliveriesForRecipients({ messageId: message.id, channels, recipients, category, telegramChannel });
      released++;
    } catch (error) {
      console.warn("[queue] rilascio programmata:", getErrorMessage(error));
      await updateDoc(COLLECTIONS.messages, message.id, { status: "programmata" }).catch(() => undefined);
    }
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
    const sub = await getDoc(COLLECTIONS.mailingSubscribers, recipientId);
    if (sub?.token) return `${base}/disiscrizione?k=s&t=${encodeURIComponent(sub.token)}`;
  }
  return undefined;
}

async function deliverOne(delivery: any, message: any): Promise<{ status: "inviata" | "saltata"; error?: string }> {
  const channel = delivery.channel as ChannelKey;
  const category = message.category || "informativa";
  const title = message.title || "Comunicazione";
  const bodyMd = message.bodyMd || "";
  const subject = message.subject || title;

  if (channel === "inapp") {
    await createDoc(COLLECTIONS.notifications, {
      userId: delivery.recipientId,
      title,
      body: truncate(markdownToText(bodyMd), 600),
      link: message.link || "/area/comunicazioni",
      category,
    });
    return { status: "inviata" };
  }

  if (channel === "telegram_channel") {
    await sendTelegramChannel(`${title}\n\n${markdownToText(bodyMd)}`);
    return { status: "inviata" };
  }

  if (channel === "telegram") {
    const link = await getDoc(COLLECTIONS.telegramLinks, delivery.recipientId);
    if (!link || !link.active || !link.chatId) throw new Error("Telegram non collegato");
    await sendTelegramMessage(link.chatId, `${title}\n\n${markdownToText(bodyMd)}`);
    return { status: "inviata" };
  }

  if (channel === "push") {
    await sendPushToUser(delivery.recipientId, {
      title,
      body: truncate(markdownToText(bodyMd), 160),
      url: message.link || "/area/comunicazioni",
      tag: message.id,
    });
    return { status: "inviata" };
  }

  if (channel === "email") {
    const unsub = category === "marketing" ? await unsubscribeUrlForRecipient(delivery.recipientType, delivery.recipientId, "email") : undefined;
    const baseUrl = await getBaseUrl();
    const attachments = normalizeCommunicationAttachmentRefs(message.attachments);
    const fileAttachments = [];
    for (const ref of attachments) {
      const buffer = ref.fileId.startsWith("documents/") ? await downloadPrivateFile(ref.fileId) : (await downloadMedia(ref.fileId)).buffer;
      fileAttachments.push({ name: ref.name, contentBase64: Buffer.from(buffer).toString("base64"), contentType: "application/pdf" });
    }
    const html = emailLayout({ title, bodyMd, unsubscribeUrl: unsub, preheader: subject, baseUrl, attachments });
    const text = [markdownToText(bodyMd), emailAttachmentsText(attachments, baseUrl)].filter(Boolean).join("\n\n");
    await sendEmailNow({
      to: delivery.address,
      name: delivery.recipientName || delivery.address,
      subject,
      html,
      text,
      marketing: category === "marketing",
      unsubscribeUrl: unsub,
      deliveryId: delivery.id,
      fileAttachments,
    });
    return { status: "inviata" };
  }

  throw new Error(`Canale sconosciuto: ${channel}`);
}

export async function recomputeMessageStats(messageId: string): Promise<void> {
  try {
    const rows = await listAllDocs(COLLECTIONS.messageDeliveries, [where("messageId", "==", messageId)], null, 5000);
    const stats = messageStatsFromDeliveries(rows);
    const message = await getDoc(COLLECTIONS.messages, messageId);
    if (!message) return;
    const patch: Record<string, any> = { stats: JSON.stringify(stats) };
    if (stats.queued === 0 && message.status === "in_invio") {
      patch.status = "inviata";
      patch.sentAt = new Date().toISOString();
    }
    await updateDoc(COLLECTIONS.messages, messageId, patch);
  } catch (error) {
    console.warn("[queue] stats:", getErrorMessage(error));
  }
}

/** Riporta in coda le consegne rimaste in «in_corso» dopo un processo interrotto. */
async function releaseStaleClaims(): Promise<number> {
  try {
    const stuck = await listDocs(COLLECTIONS.messageDeliveries, [where("status", "==", "in_corso")], null, 100);
    let released = 0;
    for (const delivery of stuck) {
      if (!isStaleClaim(delivery.claimedAt)) continue;
      await updateDoc(COLLECTIONS.messageDeliveries, delivery.id, {
        status: "in_coda",
        claimedAt: FieldValue.delete(),
        claimId: FieldValue.delete(),
      }).catch(() => undefined);
      released++;
    }
    return released;
  } catch {
    return 0;
  }
}

/** Prende in carico le consegne in coda in un'unica transazione: due processi
 *  concorrenti non possono inviare la stessa consegna due volte. */
async function claimDueDeliveries(limit: number): Promise<any[]> {
  // La query con status + orderBy createdAt richiederebbe un indice composto:
  // si leggono le consegne in coda con il solo filtro su status e si ordinano
  // in memoria, così la coda parte anche senza quell'indice.
  const pending = await listDocs<any>(
    COLLECTIONS.messageDeliveries,
    [where("status", "==", "in_coda")],
    null,
    Math.max(limit * 5, 200),
  );
  const due = [...pending]
    .sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")) || String(a.id).localeCompare(String(b.id)))
    .slice(0, limit);
  if (!due.length) return [];
  const claimedAt = new Date().toISOString();
  const claimId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const claimed: any[] = [];
  await runTransaction(async (tx) => {
    claimed.length = 0;
    const snaps = await tx.getAll(...due.map((delivery) => docRef(COLLECTIONS.messageDeliveries, delivery.id)));
    for (const snap of snaps) {
      if (!snap.exists) continue;
      const data = snap.data() as any;
      if (data.status !== "in_coda") continue;
      tx.update(snap.ref, { status: "in_corso", claimedAt, claimId });
      claimed.push({ id: snap.id, ...data, status: "in_corso", claimedAt, claimId });
    }
  });
  return claimed;
}

export async function processQueue(limit = 30): Promise<{ processed: number; sent: number; retry: number; failed: number }> {
  const summary = { processed: 0, sent: 0, retry: 0, failed: 0 };
  await releaseStaleClaims().catch(() => 0);
  let due: any[] = [];
  try {
    due = await claimDueDeliveries(limit);
  } catch (error) {
    console.warn("[queue] lettura coda:", getErrorMessage(error));
    return summary;
  }
  const messages = new Map<string, any | null>();
  const touchedMessages = new Set<string>();

  for (const delivery of due) {
    summary.processed++;
    touchedMessages.add(delivery.messageId);
    if (!messages.has(delivery.messageId)) {
      messages.set(delivery.messageId, await getDoc(COLLECTIONS.messages, delivery.messageId).catch(() => null));
    }
    const message = messages.get(delivery.messageId);
    if (!message) {
      await updateDoc(COLLECTIONS.messageDeliveries, delivery.id, {
        status: "saltata",
        lastError: "Messaggio non trovato",
        claimedAt: FieldValue.delete(),
        claimId: FieldValue.delete(),
      }).catch(() => undefined);
      summary.failed++;
      continue;
    }
    if (isCancelledMessage(message)) {
      await updateDoc(COLLECTIONS.messageDeliveries, delivery.id, {
        status: "saltata",
        lastError: "Campagna annullata",
        claimedAt: FieldValue.delete(),
        claimId: FieldValue.delete(),
      }).catch(() => undefined);
      continue;
    }
    try {
      const result = await deliverOne(delivery, message);
      await updateDoc(COLLECTIONS.messageDeliveries, delivery.id, {
        status: result.status,
        attempts: Number(delivery.attempts || 0) + 1,
        sentAt: new Date().toISOString(),
        claimedAt: FieldValue.delete(),
        claimId: FieldValue.delete(),
      });
      if (result.status === "inviata") summary.sent++;
    } catch (error) {
      const attempts = Number(delivery.attempts || 0) + 1;
      const permanentConfigError = /non configurat|Mittente email non configurato/i.test(getErrorMessage(error));
      const nextStatus = attempts >= 3 ? "fallita" : permanentConfigError ? "in_coda" : "in_coda";
      await updateDoc(COLLECTIONS.messageDeliveries, delivery.id, {
        attempts,
        lastError: getErrorMessage(error).slice(0, 500),
        status: nextStatus,
        claimedAt: FieldValue.delete(),
        claimId: FieldValue.delete(),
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
  await createDoc(COLLECTIONS.notifications, {
    userId: input.userId,
    title: input.title,
    body: truncate(input.body, 800),
    link: input.link || "/area/comunicazioni",
    category: input.category || "servizio",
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

il tuo certificato medico è stato verificato e approvato dalla segreteria. Scadenza registrata: **${formatDate(opts.expiresOn)}**.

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
  const rows = await listAllDocs(COLLECTIONS.messageDeliveries, [where("messageId", "==", messageId)], null, 5000).catch(() => []);
  return rows.length;
}
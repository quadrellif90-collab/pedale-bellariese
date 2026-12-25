/**
 * Payload delle email transazionali per i provider supportati (SendGrid,
 * Brevo e Resend). Funzioni pure: niente rete né segreti, così il contenuto
 * delle richieste è coperto dai test unitari.
 */

export type EmailProvider = "sendgrid" | "brevo" | "resend" | "";

export type OutgoingEmail = {
  to: string;
  name?: string;
  subject: string;
  html: string;
  text: string;
  marketing?: boolean;
  unsubscribeUrl?: string;
  replyTo?: string;
  /** Id della consegna: viaggia nei custom_args di SendGrid e torna negli eventi del webhook. */
  deliveryId?: string;
};

export type EmailSender = { email: string; name: string };

/** Provider attivo in base alle chiavi presenti: SendGrid, poi Brevo, poi Resend. */
export function emailProviderFromEnv(env: Record<string, string | undefined> = process.env): EmailProvider {
  if (String(env.SENDGRID_API_KEY || "").trim()) return "sendgrid";
  if (String(env.BREVO_API_KEY || "").trim()) return "brevo";
  if (String(env.RESEND_API_KEY || "").trim()) return "resend";
  return "";
}

function listUnsubscribeHeaders(opts: OutgoingEmail): Record<string, string> {
  if (!opts.marketing || !opts.unsubscribeUrl) return {};
  return {
    "List-Unsubscribe": `<${opts.unsubscribeUrl}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

/** Corpo della richiesta SendGrid v3 mail/send. */
export function sendgridEmailPayload(opts: OutgoingEmail, from: EmailSender): Record<string, any> {
  const personalization: Record<string, any> = {
    to: [{ email: opts.to, name: opts.name || opts.to }],
    headers: listUnsubscribeHeaders(opts),
  };
  if (opts.deliveryId) personalization.custom_args = { deliveryId: opts.deliveryId };
  const body: Record<string, any> = {
    personalizations: [personalization],
    from: { email: from.email, name: from.name },
    subject: opts.subject,
    content: [
      { type: "text/plain", value: opts.text },
      { type: "text/html", value: opts.html },
    ],
  };
  if (opts.replyTo) body.reply_to = { email: opts.replyTo, name: from.name };
  return body;
}

/** Corpo della richiesta Brevo v3 smtp/email. */
export function brevoEmailPayload(opts: OutgoingEmail, from: EmailSender): Record<string, any> {
  const body: Record<string, any> = {
    sender: { email: from.email, name: from.name },
    to: [{ email: opts.to, name: opts.name || opts.to }],
    subject: opts.subject,
    htmlContent: opts.html,
    textContent: opts.text,
  };
  if (opts.replyTo) body.replyTo = { email: opts.replyTo, name: from.name };
  const headers = listUnsubscribeHeaders(opts);
  if (Object.keys(headers).length) body.headers = headers;
  return body;
}

/** Corpo della richiesta Resend POST /emails. */
export function resendEmailPayload(opts: OutgoingEmail, from: EmailSender): Record<string, any> {
  const name = String(from.name || "").trim();
  const body: Record<string, any> = {
    from: name ? `${name} <${from.email}>` : from.email,
    to: [opts.to],
    subject: opts.subject,
    html: opts.html,
    text: opts.text,
  };
  if (opts.replyTo) body.reply_to = opts.replyTo;
  const headers = listUnsubscribeHeaders(opts);
  if (Object.keys(headers).length) body.headers = headers;
  return body;
}

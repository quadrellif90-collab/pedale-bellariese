/**
 * Pagamenti online con Stripe Checkout: funzioni pure per configurazione,
 * importi da incassare (quote, rate e ordini), link firmati, parametri della
 * sessione Checkout, firma del webhook, stato degli eventi e idempotenza.
 * Nessun accesso a database né chiamate di rete.
 */

import crypto from "node:crypto";
import { orderStage } from "./domain";
import {
  effectiveMembershipPaymentStatus,
  installmentPaymentReason,
  summarizeMembershipInstallments,
} from "./membership-installments";
import { hmacToken } from "./utils";

export const STRIPE_PAYMENT_METHOD = "stripe";
export const STRIPE_CURRENCY = "eur";

export type StripeTargetType = "membership" | "clothing_order";

export type StripeSettings = { enabled: boolean };

/** Normalizza l'impostazione Stripe salvata in `settings/stripe`. */
export function normalizeStripeSettings(raw: any): StripeSettings {
  const value = raw?.enabled;
  return {
    enabled: value === true || value === "true" || value === "on" || value === 1 || value === "1",
  };
}

export type StripeEnv = { secretKey: string; webhookSecret: string };

/** Chiavi Stripe lette solo dalle variabili d'ambiente dell'hosting. */
export function stripeEnvConfig(env: Record<string, string | undefined> = process.env): StripeEnv {
  return {
    secretKey: String(env?.STRIPE_SECRET_KEY || "").trim(),
    webhookSecret: String(env?.STRIPE_WEBHOOK_SECRET || "").trim(),
  };
}

export type StripeAvailability = {
  enabled: boolean;
  secretKeyConfigured: boolean;
  webhookSecretConfigured: boolean;
  ready: boolean;
  missing: string[];
  adminMessage: string;
  memberMessage: string;
};

/** Stato della configurazione: per incassare servono abilitazione e entrambe le chiavi. */
export function stripeAvailability(settings: StripeSettings, env: StripeEnv): StripeAvailability {
  const enabled = Boolean(settings?.enabled);
  const secretKeyConfigured = Boolean(env?.secretKey);
  const webhookSecretConfigured = Boolean(env?.webhookSecret);
  const missing: string[] = [];
  if (!secretKeyConfigured) missing.push("STRIPE_SECRET_KEY");
  if (!webhookSecretConfigured) missing.push("STRIPE_WEBHOOK_SECRET");
  const ready = enabled && missing.length === 0;
  const adminMessage = !enabled
    ? "Pagamenti online non attivi: abilita Stripe in Impostazioni."
    : missing.length
      ? `Pagamenti online non disponibili: manca ${missing.join(" e ")} nelle variabili d'ambiente dell'hosting.`
      : "";
  const memberMessage = !enabled
    ? "I pagamenti online non sono attivi in questo momento."
    : missing.length
      ? "I pagamenti online non sono disponibili al momento (configurazione incompleta). Puoi pagare con bonifico o contattare la segreteria."
      : "";
  return {
    enabled,
    secretKeyConfigured,
    webhookSecretConfigured,
    ready,
    missing,
    adminMessage,
    memberMessage,
  };
}

/* ------------------------------ Link firmato di pagamento ------------------------------ */

const PAYMENT_TOKEN_SIGNATURE_HEX = 24;

/** Segreto del link di pagamento: derivato dal segreto di sistema, senza nuove voci. */
export function stripeLinkSecret(system: any): string {
  const checkin = String(system?.checkin_secret || "").trim();
  if (checkin) return `${checkin}::stripe-pay`;
  const cron = String(system?.cron_secret || "").trim();
  if (cron) return `${cron}::stripe-pay`;
  return "pedale-dev::stripe-pay";
}

function normalizeStripeTargetType(value: any): StripeTargetType | "" {
  const type = String(value || "").trim();
  return type === "membership" || type === "clothing_order" ? type : "";
}

/** Token firmato per un pagamento: `<tipo>:<id>:<firma>` (HMAC del tipo e dell'id). */
export function stripePaymentToken(targetType: StripeTargetType, targetId: string, secret: string): string {
  const type = normalizeStripeTargetType(targetType);
  const id = String(targetId || "").trim();
  if (!type || !id || !secret) return "";
  const signed = `${type}:${id}`;
  return `${signed}:${hmacToken(`stripe-pay:${signed}`, secret).slice(0, PAYMENT_TOKEN_SIGNATURE_HEX)}`;
}

/** Legge tipo e id dal token di pagamento se la firma è valida, altrimenti null. */
export function parseStripePaymentToken(
  token: string,
  secret: string,
): { targetType: StripeTargetType; targetId: string } | null {
  if (!token || !secret) return null;
  const parts = String(token).split(":");
  if (parts.length !== 3) return null;
  const type = normalizeStripeTargetType(parts[0]);
  const id = parts[1];
  const signature = parts[2];
  if (!type || !id || !signature) return null;
  const expected = hmacToken(`stripe-pay:${type}:${id}`, secret).slice(0, PAYMENT_TOKEN_SIGNATURE_HEX);
  if (signature.length !== expected.length) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) diff |= signature.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0 ? { targetType: type, targetId: id } : null;
}

/** Link pubblico di pagamento da condividere: `/pagamento?token=...`. */
export function stripePaymentLink(
  baseUrl: string,
  targetType: StripeTargetType,
  targetId: string,
  secret: string,
): string {
  const token = stripePaymentToken(targetType, targetId, secret);
  if (!token) return "";
  return `${String(baseUrl || "").replace(/\/+$/, "")}/pagamento?token=${encodeURIComponent(token)}`;
}

/* --------------------------------- Importi da pagare --------------------------------- */

export type StripePayable = {
  ok: boolean;
  error?: string;
  targetType?: StripeTargetType;
  targetId?: string;
  memberId?: string;
  amountCents?: number;
  currency?: "eur";
  reason?: string;
  description?: string;
  installmentNumber?: number;
};

export type StripePayableInput = {
  targetType?: any;
  targetId?: string;
  membership?: any;
  order?: any;
  member?: any;
  today?: string;
};

/**
 * Importo e causale da incassare per una quota o un ordine: una quota divisa
 * in rate fa pagare la prossima rata non pagata; quote e ordini già saldati,
 * esenti o annullati non si possono pagare.
 */
export function resolveStripePaymentTarget(input: StripePayableInput = {}): StripePayable {
  const targetType = normalizeStripeTargetType(input?.targetType);
  if (!targetType) return { ok: false, error: "Pagamento non disponibile." };
  if (targetType === "membership") {
    const membership = input.membership;
    if (!membership) return { ok: false, error: "Tesseramento non trovato." };
    const targetId = String(input.targetId || membership.id || "").trim();
    const memberId = String(membership.memberId || input.member?.id || "").trim();
    if (!targetId) return { ok: false, error: "Tesseramento mancante." };
    if (!memberId) return { ok: false, error: "Socio del tesseramento mancante." };
    const rawStatus = String(membership.paymentStatus || "").trim().toLowerCase();
    if (rawStatus === "esente") return { ok: false, error: "Questo tesseramento è esente dal pagamento." };
    const today = input.today;
    const paymentStatus = effectiveMembershipPaymentStatus(membership, today as any);
    if (paymentStatus === "pagato") return { ok: false, error: "Questa quota risulta già saldata." };
    const summary = summarizeMembershipInstallments(membership, today as any);
    const season = String(membership.seasonYear || "").trim();
    if (summary.hasPlan) {
      const next = summary.installments.find((row) => !row.isPaid);
      if (!next) return { ok: false, error: "Questa quota risulta già saldata." };
      if (next.amountCents <= 0) return { ok: false, error: "L'importo della rata non è valido." };
      const reason = installmentPaymentReason(season, next.number);
      return {
        ok: true,
        targetType,
        targetId,
        memberId,
        amountCents: next.amountCents,
        currency: STRIPE_CURRENCY,
        reason,
        description: reason,
        installmentNumber: next.number,
      };
    }
    const feeCents = Math.round(Number(membership.feeCents ?? membership.fee_cents ?? 0));
    if (!Number.isFinite(feeCents) || feeCents <= 0) {
      return { ok: false, error: "La quota non ha un importo da pagare." };
    }
    const reason = season ? `Quota ${season}` : "Quota tesseramento";
    return {
      ok: true,
      targetType,
      targetId,
      memberId,
      amountCents: feeCents,
      currency: STRIPE_CURRENCY,
      reason,
      description: reason,
    };
  }
  const order = input.order;
  if (!order) return { ok: false, error: "Ordine non trovato." };
  const targetId = String(input.targetId || order.id || "").trim();
  const memberId = String(order.memberId || input.member?.id || "").trim();
  if (!targetId) return { ok: false, error: "Ordine mancante." };
  if (!memberId) return { ok: false, error: "Socio dell'ordine mancante." };
  if (orderStage(order.status) === "annullato") return { ok: false, error: "L'ordine è stato annullato." };
  if (orderStage(order.status) === "bozza") return { ok: false, error: "Invia prima l'ordine: la bozza non è pagabile." };
  const paymentStatus = String(order.paymentStatus || "").trim().toLowerCase();
  if (paymentStatus === "esente") return { ok: false, error: "Questo ordine non richiede pagamento." };
  if (paymentStatus === "pagato") return { ok: false, error: "Questo ordine risulta già saldato." };
  const totalCents = Math.round(Number(order.totalCents ?? order.total_cents ?? 0));
  if (!Number.isFinite(totalCents) || totalCents <= 0) {
    return { ok: false, error: "L'ordine non ha un importo da pagare." };
  }
  const numberLabel = String(order.orderNumber || targetId).trim();
  const reason = `Ordine vestiario${numberLabel ? ` ${numberLabel}` : ""}`;
  return {
    ok: true,
    targetType,
    targetId,
    memberId,
    amountCents: totalCents,
    currency: STRIPE_CURRENCY,
    reason,
    description: reason,
  };
}

/* ------------------------------- Sessione Checkout ------------------------------- */

export type StripeCheckoutParamsInput = {
  payable: StripePayable;
  memberEmail?: string;
  successUrl: string;
  cancelUrl: string;
  source?: string;
};

/** Parametri form-encoded della sessione Stripe Checkout (modalità pagamento). */
export function buildStripeCheckoutParams(input: StripeCheckoutParamsInput): Record<string, string> {
  const payable = input.payable;
  const targetType = String(payable.targetType || "");
  const targetId = String(payable.targetId || "");
  const memberId = String(payable.memberId || "");
  const reason = String(payable.reason || "");
  const description = String(payable.description || reason);
  const params: Record<string, string> = {
    mode: "payment",
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    locale: "it",
    client_reference_id: `${targetType}:${targetId}`.slice(0, 200),
    "line_items[0][price_data][currency]": payable.currency || STRIPE_CURRENCY,
    "line_items[0][price_data][product_data][name]": `Pedale Bellariese · ${description}`.slice(0, 250),
    "line_items[0][price_data][unit_amount]": String(Math.round(Number(payable.amountCents || 0))),
    "line_items[0][quantity]": "1",
    "metadata[targetType]": targetType,
    "metadata[targetId]": targetId,
    "metadata[memberId]": memberId,
    "metadata[reason]": reason.slice(0, 500),
  };
  if (payable.installmentNumber) params["metadata[installmentNumber]"] = String(payable.installmentNumber);
  const email = String(input.memberEmail || "").trim();
  if (email) params.customer_email = email;
  const source = String(input.source || "").trim();
  if (source) params["metadata[source]"] = source.slice(0, 40);
  return params;
}

/** URL di ritorno dopo il pagamento sul sito (pagina pubblica di esito). */
export function stripeCheckoutReturnUrls(baseUrl: string, token: string): { successUrl: string; cancelUrl: string } {
  const base = String(baseUrl || "").replace(/\/+$/, "");
  const url = `${base}/pagamento?token=${encodeURIComponent(String(token || ""))}`;
  return { successUrl: `${url}&esito=ok`, cancelUrl: `${url}&esito=annullato` };
}

/* --------------------------------- Webhook Stripe --------------------------------- */

/** Verifica la firma `Stripe-Signature` (t + v1, HMAC-SHA256) con tolleranza di tempo. */
export function verifyStripeWebhookSignature(
  payload: string,
  signatureHeader: string,
  secret: string,
  opts: { toleranceSeconds?: number; nowSeconds?: number } = {},
): { ok: boolean; error?: string } {
  if (!secret) return { ok: false, error: "STRIPE_WEBHOOK_SECRET mancante." };
  const header = String(signatureHeader || "").trim();
  if (!header) return { ok: false, error: "Firma Stripe mancante." };
  let timestamp = "";
  const signatures: string[] = [];
  for (const entry of header.split(",")) {
    const trimmed = entry.trim();
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (key === "t") timestamp = value;
    else if (key === "v1" && value) signatures.push(value);
  }
  if (!/^\d+$/.test(timestamp)) return { ok: false, error: "Timestamp della firma Stripe non valido." };
  if (!signatures.length) return { ok: false, error: "Firma Stripe non valida." };
  const tolerance = Math.max(1, Math.trunc(Number(opts.toleranceSeconds ?? 300) || 300));
  const now = Number.isFinite(Number(opts.nowSeconds))
    ? Number(opts.nowSeconds)
    : Math.floor(Date.now() / 1000);
  if (Math.abs(now - Number(timestamp)) > tolerance) return { ok: false, error: "Firma Stripe scaduta." };
  const expected = crypto.createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex");
  const expectedBuf = Buffer.from(expected, "utf8");
  for (const signature of signatures) {
    const candidate = Buffer.from(signature, "utf8");
    if (candidate.length === expectedBuf.length && crypto.timingSafeEqual(candidate, expectedBuf)) {
      return { ok: true };
    }
  }
  return { ok: false, error: "Firma Stripe non valida." };
}

export type StripeWebhookOutcome =
  | { kind: "paid"; session: any; eventId: string; eventType: string }
  | { kind: "failed"; session: any; eventId: string; eventType: string }
  | { kind: "expired"; session: any; eventId: string; eventType: string }
  | { kind: "ignored"; session: any; eventId: string; eventType: string; reason: string };

/** Traduce l'evento Stripe in ciò che il webhook deve fare: registrare, ignorare o annullare. */
export function stripeWebhookOutcome(event: any): StripeWebhookOutcome {
  const eventId = String(event?.id || "");
  const eventType = String(event?.type || "");
  const session = event?.data?.object || null;
  if (!session || String(session.object || "") !== "checkout.session") {
    return { kind: "ignored", session, eventId, eventType, reason: "not_checkout_session" };
  }
  if (eventType === "checkout.session.completed" || eventType === "checkout.session.async_payment_succeeded") {
    const paymentStatus = String(session.payment_status || "").toLowerCase();
    if (paymentStatus === "paid" || paymentStatus === "no_payment_required") {
      return { kind: "paid", session, eventId, eventType };
    }
    return { kind: "ignored", session, eventId, eventType, reason: "payment_pending" };
  }
  if (eventType === "checkout.session.async_payment_failed") {
    return { kind: "failed", session, eventId, eventType };
  }
  if (eventType === "checkout.session.expired") {
    return { kind: "expired", session, eventId, eventType };
  }
  return { kind: "ignored", session, eventId, eventType, reason: "event_ignored" };
}

export type ParsedStripeSessionPayment = {
  ok: boolean;
  error?: string;
  sessionId?: string;
  targetType?: StripeTargetType;
  targetId?: string;
  memberId?: string;
  amountCents?: number;
  currency?: string;
  reason?: string;
  installmentNumber?: number;
};

/** Legge e valida i dati di pagamento dalla sessione Checkout confermata. */
export function parseStripeSessionPayment(session: any): ParsedStripeSessionPayment {
  if (!session || (session.object && String(session.object) !== "checkout.session")) {
    return { ok: false, error: "Sessione Stripe non valida." };
  }
  const sessionId = String(session.id || "").trim();
  if (!sessionId) return { ok: false, error: "Sessione Stripe senza identificativo." };
  const metadata = session.metadata && typeof session.metadata === "object" ? session.metadata : {};
  const targetType = normalizeStripeTargetType(metadata.targetType);
  const targetId = String(metadata.targetId || "").trim();
  const memberId = String(metadata.memberId || "").trim();
  if (!targetType) return { ok: false, error: "Tipo di pagamento Stripe non riconosciuto." };
  if (!targetId) return { ok: false, error: "Riferimento del pagamento Stripe mancante." };
  if (!memberId) return { ok: false, error: "Socio del pagamento Stripe mancante." };
  const amountCents = Number(session.amount_total);
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    return { ok: false, error: "Importo del pagamento Stripe non valido." };
  }
  const currency = String(session.currency || "").trim().toLowerCase();
  if (currency !== STRIPE_CURRENCY) return { ok: false, error: "Valuta del pagamento Stripe non supportata." };
  let installmentNumber: number | undefined;
  if (metadata.installmentNumber !== undefined && metadata.installmentNumber !== null && String(metadata.installmentNumber).trim() !== "") {
    const number = Number.parseInt(String(metadata.installmentNumber), 10);
    if (!Number.isFinite(number) || number < 1) return { ok: false, error: "Numero rata Stripe non valido." };
    installmentNumber = number;
  }
  const fallbackReason = targetType === "membership" ? "Quota tesseramento" : "Ordine vestiario";
  const reason = String(metadata.reason || "").trim() || fallbackReason;
  return {
    ok: true,
    sessionId,
    targetType,
    targetId,
    memberId,
    amountCents,
    currency,
    reason,
    ...(installmentNumber ? { installmentNumber } : {}),
  };
}

/** Identificativo deterministico del pagamento registrato da una sessione Stripe. */
export function stripePaymentId(sessionId: any): string {
  const raw = String(sessionId || "").trim();
  if (!raw) return "";
  return `stripe_${raw.replace(/[^A-Za-z0-9_-]/g, "_")}`;
}

/** Vero se un pagamento per questa sessione Stripe è già stato registrato. */
export function stripePaymentAlreadyRecorded(payments: any[], sessionId: any): boolean {
  const raw = String(sessionId || "").trim();
  const id = stripePaymentId(raw);
  if (!id) return false;
  return (payments || []).some((payment) => {
    if (!payment) return false;
    return String(payment.id || "") === id || String(payment.stripeSessionId || "") === raw;
  });
}

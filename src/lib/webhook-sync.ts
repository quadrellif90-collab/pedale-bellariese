/**
 * Logica pura per tenere allineati i webhook esterni (Brevo) con il sito.
 * Niente rete né Appwrite: così è testabile con Vitest e riusabile dalla route.
 */

/** Eventi transazionali Brevo che il gestionale sa gestire (aperture, click, rimbalzi e disiscrizioni). */
export const BREVO_TRANSACTIONAL_EVENTS = [
  "hardBounce",
  "softBounce",
  "blocked",
  "spam",
  "invalid",
  "deferred",
  "opened",
  "click",
  "unsubscribed",
];

const EVENT_ALIASES: Record<string, string> = {
  hardbounce: "hard_bounce",
  softbounce: "soft_bounce",
  invalid: "invalid_email",
  invalidemail: "invalid_email",
  unsubscribe: "unsubscribed",
  spam: "spam",
  blocked: "blocked",
  deferred: "deferred",
  delivered: "delivered",
  opened: "opened",
  uniqueopened: "opened",
  click: "click",
  request: "sent",
  sent: "sent",
};

/** Porta `hardBounce`, `hard_bounce`, `Hard Bounce` e simili allo stesso identificativo interno. */
export function normalizeBrevoEvent(raw: unknown): string {
  const original = String(raw ?? "").toLowerCase();
  const key = original.replace(/[^a-z]/g, "");
  return EVENT_ALIASES[key] || original;
}

/** Unione degli eventi già sottoscritti con quelli richiesti, senza duplicati. */
export function mergeBrevoEvents(existing: string[] | undefined | null, desired: string[]): string[] {
  const set = new Set<string>();
  for (const event of [...(existing || []), ...desired]) {
    const value = String(event || "").trim();
    if (value) set.add(value);
  }
  return [...set];
}

/** Token `?token=` contenuto nell'URL del webhook (stringa vuota se manca o non è un URL). */
export function tokenFromWebhookUrl(raw: string): string {
  try {
    return new URL(String(raw || "")).searchParams.get("token") || "";
  } catch {
    return "";
  }
}

/** Vero se l'URL appartiene a questo sito e punta alla route dei webhook Brevo. */
export function isOurBrevoWebhook(raw: string, appUrl: string): boolean {
  try {
    const url = new URL(String(raw || ""));
    const base = new URL(String(appUrl || ""));
    return url.host === base.host && url.pathname.replace(/\/+$/, "").endsWith("/api/webhooks/brevo");
  } catch {
    return false;
  }
}

/** URL completo da registrare nel pannello Brevo. */
export function brevoWebhookUrl(appUrl: string, secret: string): string {
  return `${String(appUrl || "").replace(/\/+$/, "")}/api/webhooks/brevo?token=${secret}`;
}

/**
 * Brevo non restituisce una lista vuota: se l'account non ha webhook risponde
 * `400` con `code: "document_not_found"`. Va trattato come «nessun webhook»,
 * altrimenti la creazione automatica non partirebbe mai sul primo allineamento.
 */
export function isBrevoEmptyWebhookList(status: number, code: unknown): boolean {
  return Number(status) === 400 && String(code ?? "").trim().toLowerCase() === "document_not_found";
}


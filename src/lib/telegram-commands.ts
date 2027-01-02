/**
 * Comandi Telegram in sola lettura (/aiuto, /uscite, /scadenze, /ordini).
 * Parsing e formattazione puri: il webhook carica i dati e passa qui solo
 * ciò che il socio collegato può vedere di sé (eventi pubblici per /uscite,
 * certificato/tesseramento/ordini propri per gli altri). Nessuna scrittura,
 * nessun dato di altri soci.
 */

import { certificateStatus, membershipStatusLabel, orderStage, orderStatusLabel } from "./domain";

export type TelegramCommand = "aiuto" | "uscite" | "scadenze" | "ordini";

const ALIASES: Record<string, TelegramCommand> = {
  aiuto: "aiuto",
  help: "aiuto",
  start: "aiuto",
  uscite: "uscite",
  eventi: "uscite",
  scadenze: "scadenze",
  certificato: "scadenze",
  ordini: "ordini",
  vestiario: "ordini",
};

/** Comando riconosciuto dal testo del messaggio, o null se non è un comando. */
export function parseTelegramCommand(text: string): TelegramCommand | null {
  const match = String(text || "").trim().match(/^\/([a-z_]+)(?:@\w+)?(?:\s|$)/i);
  if (!match) return null;
  return ALIASES[match[1].toLowerCase()] || null;
}

/** Vero se il testo è un comando slash (anche non riconosciuto). */
export function isSlashCommand(text: string): boolean {
  return /^\/[a-z_]+/i.test(String(text || "").trim());
}

export function telegramHelpText(linked: boolean): string {
  const lines = [
    "Comandi del bot Pedale Bellariese:",
    "/uscite — prossime uscite ed eventi pubblici",
    "/scadenze — scadenza del tuo certificato e tesseramento",
    "/ordini — stato dei tuoi ordini vestiario",
    "/aiuto — questo elenco",
  ];
  if (!linked) {
    lines.push(
      "",
      "Il tuo account non è ancora collegato: /scadenze e /ordini funzionano dopo il collegamento da Area soci → Preferenze → Telegram.",
    );
  }
  return lines.join("\n");
}

function romeDay(value: any): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(date);
}

function formatDayTime(value: any): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatYmd(value: any): string {
  const ymd = String(value || "").slice(0, 10);
  const match = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
}

/** Prossimi eventi pubblici (solo pubblicati, da oggi in poi, max 5). */
export function formatUpcomingEvents(events: any[], today: string): string {
  const upcoming = (events || [])
    .filter((event) => event && event.status === "published" && romeDay(event.startAt) >= today)
    .sort((a, b) => String(a.startAt || "").localeCompare(String(b.startAt || "")))
    .slice(0, 5);
  if (!upcoming.length) return "Nessuna uscita o evento in calendario al momento. Controlla il sito per le novità.";
  const lines = upcoming.map((event) => {
    const when = formatDayTime(event.startAt);
    const where = event.locationName ? ` · ${event.locationName}` : "";
    return `• ${event.title || "Evento"} — ${when}${where}`;
  });
  return ["Prossime uscite ed eventi:", ...lines].join("\n");
}

/** Scadenze personali: certificato più recente e tesseramento corrente/prossimo. */
export function formatDeadlines(input: {
  certificates: any[];
  memberships: any[];
  today: string;
}): string {
  const certs = [...(input.certificates || [])].sort((a, b) =>
    String(b?.expiresOn || "").localeCompare(String(a?.expiresOn || "")),
  );
  const cert = certs[0] || null;
  const certState = certificateStatus(cert, undefined, input.today);
  const certLine = cert
    ? `Certificato medico: ${certState.label}${formatYmd(cert.expiresOn) ? ` (scadenza ${formatYmd(cert.expiresOn)})` : ""}.`
    : "Certificato medico: nessun certificato registrato.";

  const year = Number(input.today.slice(0, 4));
  const membershipYear = (m: any) => Number(m?.seasonYear ?? m?.season);
  const memberships = [...(input.memberships || [])]
    .filter((m) => membershipYear(m) >= year)
    .sort((a, b) => membershipYear(a) - membershipYear(b));
  const membership = memberships[0] || null;
  const membershipLine = membership
    ? `Tesseramento ${membershipYear(membership)}: ${membershipStatusLabel(String(membership.status || ""))}.`
    : `Tesseramento ${year}: nessun tesseramento registrato.`;

  return ["Le tue scadenze:", certLine, membershipLine].join("\n");
}

function euro(cents: any): string {
  const value = Number(cents || 0) / 100;
  return `${value.toFixed(2).replace(".", ",")} €`;
}

/** Ordini vestiario propri: ultimi 5 non annullati, con stato e totale. */
export function formatOwnOrders(orders: any[]): string {
  const visible = [...(orders || [])]
    .filter((order) => order && orderStage(order.status) !== "annullato")
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
    .slice(0, 5);
  if (!visible.length) return "Non hai ordini vestiario registrati.";
  const lines = visible.map((order) => {
    const total = Number(order.totalCents || 0) > 0 ? ` · totale ${euro(order.totalCents)}` : "";
    const when = formatYmd(order.createdAt) ? ` del ${formatYmd(order.createdAt)}` : "";
    return `• Ordine${when}: ${orderStatusLabel(String(order.status || ""))}${total}`;
  });
  return ["I tuoi ordini vestiario:", ...lines].join("\n");
}

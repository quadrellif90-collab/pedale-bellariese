/**
 * Avvisi agli iscritti di un evento pubblicato: funzioni pure che rilevano le
 * modifiche a data, ora o luogo tra prima e dopo e l'eventuale annullamento, e
 * compongono titolo, oggetto e testo dei messaggi con data e ora in
 * Europe/Rome, luogo e link all'evento. Nessun accesso a Firestore.
 */

import { asDate, formatDateLong, formatDateTime, formatTime } from "./utils";

const DEFAULT_CLUB_NAME = "Pedale Bellariese";

export type EventChangeKind = "startAt" | "endAt" | "location";

export type EventChange = {
  kind: EventChangeKind;
  label: string;
  before: string;
  after: string;
};

export type EventChangeNoticeMessage = {
  title: string;
  subject: string;
  bodyMd: string;
  eventId: string;
  eventTitle: string;
  eventUrl: string;
  changes: EventChange[];
};

export type EventCancellationMessage = {
  title: string;
  subject: string;
  bodyMd: string;
  eventId: string;
  eventTitle: string;
  startAt: string;
  whenLabel: string;
  locationLabel: string;
  eventUrl: string;
};

function cleanText(value: any): string {
  return String(value ?? "").trim();
}

function isPublishedEvent(event: any): boolean {
  return cleanText(event?.status).toLowerCase() === "published";
}

function sameInstant(a: any, b: any): boolean {
  const left = asDate(a);
  const right = asDate(b);
  if (!left && !right) return true;
  if (!left || !right) return false;
  return left.getTime() === right.getTime();
}

function formatInstant(value: any, fallback = "Non indicata"): string {
  const date = asDate(value);
  if (!date) return cleanText(value) || fallback;
  return formatDateTime(date.toISOString());
}

function eventLocationText(event: any): string {
  return [event?.locationName, event?.address]
    .map((value) => cleanText(value))
    .filter(Boolean)
    .join(" — ");
}

/**
 * Rileva le modifiche a data/ora di inizio, data/ora di fine e luogo tra due
 * versioni dello stesso evento. Restituisce un elenco vuoto se l'evento non è
 * pubblicato prima e dopo o se nulla è cambiato.
 */
export function detectEventChanges(previous: any, next: any): EventChange[] {
  if (!previous || !next) return [];
  if (!isPublishedEvent(previous) || !isPublishedEvent(next)) return [];
  const changes: EventChange[] = [];
  if (!sameInstant(previous.startAt ?? previous.start_at, next.startAt ?? next.start_at)) {
    changes.push({
      kind: "startAt",
      label: "Data e ora di inizio",
      before: formatInstant(previous.startAt ?? previous.start_at),
      after: formatInstant(next.startAt ?? next.start_at),
    });
  }
  if (!sameInstant(previous.endAt ?? previous.end_at, next.endAt ?? next.end_at)) {
    changes.push({
      kind: "endAt",
      label: "Data e ora di fine",
      before: formatInstant(previous.endAt ?? previous.end_at),
      after: formatInstant(next.endAt ?? next.end_at),
    });
  }
  const previousLocation = eventLocationText(previous);
  const nextLocation = eventLocationText(next);
  if (previousLocation !== nextLocation) {
    changes.push({
      kind: "location",
      label: "Luogo",
      before: previousLocation || "Non indicato",
      after: nextLocation || "Non indicato",
    });
  }
  return changes;
}

function eventPublicUrl(event: any, baseUrl: string): string {
  const base = cleanText(baseUrl).replace(/\/+$/, "");
  const key = cleanText(event?.slug || event?.id);
  if (!base) return key ? `/eventi/${encodeURIComponent(key)}` : "/eventi";
  return key ? `${base}/eventi/${encodeURIComponent(key)}` : `${base}/eventi`;
}

/**
 * Vero se il salvataggio porta un evento da pubblicato ad annullato e
 * l'avviso di annullamento non è ancora stato registrato sull'evento.
 */
export function detectEventCancellation(previous: any, next: any): boolean {
  if (!previous || !next) return false;
  if (!isPublishedEvent(previous)) return false;
  if (cleanText(next?.status).toLowerCase() !== "cancelled") return false;
  if (cleanText(previous?.cancellationNotifiedAt ?? previous?.cancellation_notified_at)) return false;
  if (cleanText(next?.cancellationNotifiedAt ?? next?.cancellation_notified_at)) return false;
  return true;
}

/**
 * Compone titolo, oggetto e testo dell'avviso di annullamento con titolo,
 * data e ora in Europe/Rome, luogo e link alla pagina pubblica dell'evento.
 */
export function buildEventCancellationMessage(
  event: any,
  options: { baseUrl?: string; clubName?: string } = {},
): EventCancellationMessage | null {
  if (!event) return null;
  const clubName = cleanText(options.clubName) || DEFAULT_CLUB_NAME;
  const eventTitle = cleanText(event.title) || "Evento";
  const eventUrl = eventPublicUrl(event, options.baseUrl || "");
  const locationLabel = eventLocationText(event) || "Luogo da definire";
  const start = asDate(event.startAt ?? event.start_at);
  const startAt = start ? start.toISOString() : "";
  const allDay = event.allDay === true || event.all_day === true;
  const whenLabel = start
    ? allDay
      ? `${formatDateLong(startAt)} (giornata intera)`
      : `${formatDateLong(startAt)} alle ${formatTime(startAt)} (ora italiana)`
    : "Data da definire";
  const title = `Evento annullato: ${eventTitle}`;
  const subject = `${title} · ${clubName}`;
  const bodyMd = `Ciao,

ti informiamo che l'evento **${eventTitle}** è stato annullato.

- **Data e ora**: ${whenLabel}
- **Luogo**: ${locationLabel}
- **Dettagli**: [Apri l'evento](${eventUrl})

A presto,
${clubName}`;
  return {
    title,
    subject,
    bodyMd,
    eventId: cleanText(event.id),
    eventTitle,
    startAt,
    whenLabel,
    locationLabel,
    eventUrl,
  };
}

/**
 * Compone titolo, oggetto e testo dell'avviso di modifica evento con valore
 * precedente e nuovo per ogni cambiamento e il link alla pagina dell'evento.
 */
export function buildEventChangeMessage(
  event: any,
  changes: EventChange[],
  options: { baseUrl?: string; clubName?: string } = {},
): EventChangeNoticeMessage | null {
  if (!event || !Array.isArray(changes) || !changes.length) return null;
  const clubName = cleanText(options.clubName) || DEFAULT_CLUB_NAME;
  const eventTitle = cleanText(event.title) || "Evento";
  const eventUrl = eventPublicUrl(event, options.baseUrl || "");
  const title = `Evento modificato: ${eventTitle}`;
  const subject = `${title} · ${clubName}`;
  const lines = [
    "Ciao,",
    "",
    `sono state modificate le informazioni dell'evento **${eventTitle}** a cui sei iscritto:`,
    "",
    ...changes.map((change) => `- **${change.label}**: prima ${change.before}, ora **${change.after}**`),
  ];
  if (changes.some((change) => change.kind === "startAt" || change.kind === "endAt")) {
    lines.push("", "Gli orari sono indicati in ora italiana (Europe/Rome).");
  }
  lines.push(
    "",
    `Controlla i dettagli aggiornati: [Apri l'evento](${eventUrl})`,
    "",
    "A presto,",
    clubName,
  );
  return {
    title,
    subject,
    bodyMd: lines.join("\n"),
    eventId: cleanText(event.id),
    eventTitle,
    eventUrl,
    changes,
  };
}

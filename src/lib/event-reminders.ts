/**
 * Promemoria per gli eventi pubblicati in programma nelle prossime 48 ore:
 * funzioni pure che scelgono gli eventi dovuti, selezionano gli iscritti
 * confermati contattabili e compongono titolo, oggetto e testo del messaggio
 * con data e ora in Europe/Rome, luogo e link all'evento. Nessun accesso a Firestore.
 */

import { guardianEmails } from "./guardians";
import { asDate, formatDateLong, formatTime, normalizeEmail, todayInRome } from "./utils";

export const EVENT_REMINDER_RULE = "event_reminder";
export const EVENT_REMINDER_WINDOW_HOURS = 48;

const DEFAULT_CLUB_NAME = "Pedale Bellariese";

function cleanText(value: any): string {
  return String(value ?? "").trim();
}

/** Chiave di deduplica del promemoria: l'inizio canonico dell'evento (ISO UTC). */
export function eventReminderDueKey(event: any): string {
  const start = asDate(event?.startAt ?? event?.start_at);
  return start ? start.toISOString() : "";
}

/**
 * Vero se l'evento è pubblicato e inizia nel futuro entro la finestra di 48 ore
 * dal momento indicato: gli eventi annullati, in bozza, passati o senza data
 * non ricevono il promemoria.
 */
export function isEventReminderDue(event: any, now: Date = new Date()): boolean {
  if (!event) return false;
  if (cleanText(event.status).toLowerCase() !== "published") return false;
  const start = asDate(event.startAt ?? event.start_at);
  if (!start) return false;
  const diff = start.getTime() - now.getTime();
  if (diff <= 0) return false;
  return diff <= EVENT_REMINDER_WINDOW_HOURS * 60 * 60 * 1000;
}

/** Eventi pubblicati da promemoriare, ordinati dal più vicino per data di inizio. */
export function selectEventsDueForReminder(events: any[] = [], now: Date = new Date()): any[] {
  return (events || [])
    .filter((event) => isEventReminderDue(event, now))
    .sort((a, b) => {
      const aStart = asDate(a?.startAt ?? a?.start_at)?.getTime() || 0;
      const bStart = asDate(b?.startAt ?? b?.start_at)?.getTime() || 0;
      return aStart - bStart || cleanText(a?.title).localeCompare(cleanText(b?.title), "it");
    });
}

export type EventReminderRecipient = {
  memberId: string;
  member: any;
  registrationIds: string[];
};

export type EventReminderRecipientSelection = {
  eventId: string;
  recipients: EventReminderRecipient[];
  memberIds: string[];
};

function memberIsContactable(member: any, today: string): boolean {
  if (normalizeEmail(member?.email)) return true;
  if (cleanText(member?.userId ?? member?.user_id)) return true;
  return guardianEmails(member, today).length > 0;
}

/**
 * Iscritti confermati contattabili di un evento, senza duplicati per socio:
 * salta lista d'attesa, iscrizioni annullate, soci mancanti e soci senza email,
 * account collegato né tutori con email.
 */
export function selectEventReminderRecipients(input: {
  eventId?: any;
  registrations?: any[];
  members?: any[];
  today?: string;
} = {}): EventReminderRecipientSelection {
  const eventId = cleanText(input.eventId);
  if (!eventId) return { eventId, recipients: [], memberIds: [] };
  const today = cleanText(input.today) || todayInRome();
  const membersById: Record<string, any> = {};
  for (const member of input.members || []) {
    if (member?.id) membersById[String(member.id)] = member;
  }
  const selected: Record<string, EventReminderRecipient> = {};
  const order: string[] = [];
  for (const registration of input.registrations || []) {
    if (!registration) continue;
    const registrationEventId = cleanText(registration.eventId ?? registration.event_id);
    if (registrationEventId !== eventId) continue;
    if (cleanText(registration.status).toLowerCase() !== "confermata") continue;
    const memberId = cleanText(registration.memberId ?? registration.member_id);
    if (!memberId) continue;
    const member = membersById[memberId];
    if (!member || !memberIsContactable(member, today)) continue;
    const registrationId = cleanText(registration.id);
    if (!selected[memberId]) {
      selected[memberId] = { memberId, member, registrationIds: [] };
      order.push(memberId);
    }
    if (registrationId) selected[memberId].registrationIds.push(registrationId);
  }
  return { eventId, recipients: order.map((id) => selected[id]), memberIds: order };
}

export type EventReminderMessage = {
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

function eventLocationLabel(event: any): string {
  const location = [event?.locationName, event?.address]
    .map((value) => cleanText(value))
    .filter(Boolean)
    .join(" — ");
  return location || "Luogo da definire";
}

function eventPublicUrl(event: any, baseUrl: string): string {
  const base = cleanText(baseUrl).replace(/\/+$/, "");
  const key = cleanText(event?.slug || event?.id);
  if (!base) return key ? `/eventi/${encodeURIComponent(key)}` : "/eventi";
  return key ? `${base}/eventi/${encodeURIComponent(key)}` : `${base}/eventi`;
}

/**
 * Compone titolo, oggetto e corpo del promemoria evento con titolo, data e ora
 * in Europe/Rome, luogo e link alla pagina pubblica dell'evento.
 */
export function buildEventReminderMessage(
  event: any,
  options: { baseUrl?: string; clubName?: string } = {},
): EventReminderMessage | null {
  if (!event) return null;
  const start = asDate(event.startAt ?? event.start_at);
  if (!start) return null;
  const clubName = cleanText(options.clubName) || DEFAULT_CLUB_NAME;
  const eventTitle = cleanText(event.title) || "Evento";
  const startAt = start.toISOString();
  const dateLabel = formatDateLong(startAt);
  const allDay = event.allDay === true || event.all_day === true;
  const whenLabel = allDay
    ? `${dateLabel} (giornata intera)`
    : `${dateLabel} alle ${formatTime(startAt)} (ora italiana)`;
  const locationLabel = eventLocationLabel(event);
  const eventUrl = eventPublicUrl(event, options.baseUrl || "");
  const title = `Promemoria evento: ${eventTitle}`;
  const subject = `${title} · ${clubName}`;
  const bodyMd = `Ciao,

ti ricordiamo che **${eventTitle}** è in programma **${whenLabel}**.

- **Luogo**: ${locationLabel}
- **Dettagli e aggiornamenti**: [Apri l'evento](${eventUrl})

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

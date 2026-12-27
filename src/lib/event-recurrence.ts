/**
 * Eventi ricorrenti del club: funzioni pure per validare la ricorrenza
 * (settimanale o quindicinale, giorno, intervallo in settimane e data di fine),
 * generare le occorrenze come bozze collegate saltando le date già presenti e
 * aggiornare in blocco le date di una serie. Usa lo stesso trattamento di
 * Europe/Rome dell'import ICS. Nessun accesso a Firestore.
 */

import { addDaysYmd, zonedToUtcIso } from "./ics-import";
import { asDate } from "./utils";

const TIMEZONE = "Europe/Rome";

export const EVENT_RECURRENCE_MAX_OCCURRENCES = 100;
export const EVENT_RECURRENCE_MAX_INTERVAL_WEEKS = 26;

export const WEEKDAYS = [
  { value: 1, label: "Lunedì" },
  { value: 2, label: "Martedì" },
  { value: 3, label: "Mercoledì" },
  { value: 4, label: "Giovedì" },
  { value: 5, label: "Venerdì" },
  { value: 6, label: "Sabato" },
  { value: 7, label: "Domenica" },
] as const;

export type RecurrenceFrequency = "weekly" | "biweekly";

export type EventRecurrence = {
  frequency: RecurrenceFrequency;
  /** Giorno della settimana ISO: 1 = lunedì, 7 = domenica. */
  weekday: number;
  /** Intervallo in settimane (>= 1; per la quindicinale almeno 2). */
  interval: number;
  /** Data di fine inclusa, YYYY-MM-DD. */
  until: string;
};

export type RecurringOccurrence = {
  startAt: string;
  endAt: string;
  dateKey: string;
};

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function isValidYmd(ymd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  const [y, m, d] = ymd.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

type WallParts = { ymd: string; minutes: number };

function romeWallParts(value: any): WallParts | null {
  const date = asDate(value);
  if (!date) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value || 0);
  const ymd = `${get("year")}-${pad2(get("month"))}-${pad2(get("day"))}`;
  const minutes = get("hour") * 60 + get("minute");
  return { ymd, minutes };
}

function ymdDayNumber(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function ymdFromDayNumber(dayNumber: number): string {
  const date = new Date(dayNumber * 86400000);
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

function wallAbs(parts: WallParts): number {
  return ymdDayNumber(parts.ymd) * 1440 + parts.minutes;
}

function wallAbsFromIso(value: any): number | null {
  const parts = romeWallParts(value);
  return parts ? wallAbs(parts) : null;
}

function isoFromWallAbs(absMinutes: number): string {
  const dayNumber = Math.floor(absMinutes / 1440);
  const minutes = ((absMinutes % 1440) + 1440) % 1440;
  const ymd = ymdFromDayNumber(dayNumber);
  const hh = Math.floor(minutes / 60);
  const mm = minutes % 60;
  return zonedToUtcIso(ymd, `${pad2(hh)}${pad2(mm)}00`, TIMEZONE);
}

function isoWeekdayFromYmd(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 ? 7 : day;
}

/** Giorno della settimana ISO (1 lunedì – 7 domenica) di una data; 0 se non valida. */
export function eventWeekday(value: any): number {
  const parts = romeWallParts(value);
  return parts ? isoWeekdayFromYmd(parts.ymd) : 0;
}

/** Chiave di calendario a Roma (YYYY-MM-DD) di una data ISO; "" se non valida. */
export function eventDateKey(value: any): string {
  return romeWallParts(value)?.ymd || "";
}

function normalizeFrequency(value: any): RecurrenceFrequency | "" {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw || raw === "none" || raw === "nessuna") return "";
  if (raw === "weekly" || raw === "settimanale") return "weekly";
  if (raw === "biweekly" || raw === "quindicinale" || raw === "fortnightly") return "biweekly";
  return "";
}

/** Settimane effettive tra un'occorrenza e la successiva. */
export function recurrenceStepWeeks(frequency: any, interval: any): number {
  const raw = Math.trunc(Number(interval) || 1);
  const n = raw >= 1 ? Math.min(EVENT_RECURRENCE_MAX_INTERVAL_WEEKS, raw) : 1;
  return normalizeFrequency(frequency) === "biweekly" ? Math.max(2, n) : n;
}

export type RecurrenceValidationInput = {
  startAt?: any;
  frequency?: any;
  weekday?: any;
  interval?: any;
  until?: any;
};

export type RecurrenceValidationResult =
  | { ok: true; recurrence: EventRecurrence | null }
  | { ok: false; error: string };

/** Valida e normalizza la ricorrenza; senza periodicità restituisce null. */
export function validateEventRecurrence(input: RecurrenceValidationInput = {}): RecurrenceValidationResult {
  const frequency = normalizeFrequency(input.frequency);
  if (!frequency) return { ok: true, recurrence: null };
  const startParts = romeWallParts(input.startAt);
  if (!startParts) return { ok: false, error: "Imposta una data di inizio valida per la ricorrenza." };
  const until = String(input.until ?? "").trim();
  if (!isValidYmd(until)) return { ok: false, error: "Indica una data di fine valida per la ricorrenza." };
  if (until < startParts.ymd) {
    return { ok: false, error: "La data di fine della ricorrenza deve essere uguale o successiva all'inizio." };
  }
  const rawWeekday = String(input.weekday ?? "").trim();
  const weekday =
    rawWeekday === ""
      ? isoWeekdayFromYmd(startParts.ymd)
      : Number.isInteger(Number(rawWeekday)) && Number(rawWeekday) >= 1 && Number(rawWeekday) <= 7
        ? Number(rawWeekday)
        : 0;
  if (!weekday) return { ok: false, error: "Scegli un giorno della settimana valido per la ricorrenza." };
  const rawInterval = String(input.interval ?? "").trim();
  let interval = rawInterval === "" ? (frequency === "biweekly" ? 2 : 1) : Number.parseInt(rawInterval, 10);
  if (!Number.isInteger(interval) || interval < 1 || interval > EVENT_RECURRENCE_MAX_INTERVAL_WEEKS) {
    return { ok: false, error: `L'intervallo della ricorrenza deve essere tra 1 e ${EVENT_RECURRENCE_MAX_INTERVAL_WEEKS} settimane.` };
  }
  if (frequency === "biweekly") interval = Math.max(2, interval);
  return { ok: true, recurrence: { frequency, weekday, interval, until } };
}

/** Etichetta leggibile della ricorrenza, per la scheda evento. */
export function recurrenceLabel(recurrence: any): string {
  if (!recurrence) return "";
  const frequency = normalizeFrequency(recurrence.frequency);
  if (!frequency) return "";
  const weekday = Number(recurrence.weekday);
  const dayLabel = WEEKDAYS.find((day) => day.value === weekday)?.label || "";
  const weeks = recurrenceStepWeeks(frequency, recurrence.interval);
  const cadence = weeks === 1 ? "Ogni settimana" : weeks === 2 ? "Ogni 2 settimane" : `Ogni ${weeks} settimane`;
  const until = String(recurrence.until || "").trim();
  return `${cadence}${dayLabel ? ` di ${dayLabel.toLowerCase()}` : ""}${until ? ` fino al ${until}` : ""}`;
}

export type RecurrenceOccurrencesInput = {
  startAt?: any;
  endAt?: any;
  recurrence?: Partial<EventRecurrence> | null;
  existingEvents?: any[];
  maxOccurrences?: number;
};

export type RecurrenceOccurrencesResult =
  | { ok: true; occurrences: RecurringOccurrence[]; skipped: number }
  | { ok: false; error: string };

/**
 * Genera le occorrenze successive alla prima (che resta l'evento salvato):
 * date sulla cadenza scelta fino alla data di fine, stessa durata e stessi
 * orari dell'evento di partenza. Salta le date già presenti nel calendario.
 */
export function buildRecurringOccurrences(input: RecurrenceOccurrencesInput = {}): RecurrenceOccurrencesResult {
  const validated = validateEventRecurrence({
    startAt: input.startAt,
    ...(input.recurrence || {}),
  });
  if (validated.ok === false) return validated;
  const recurrence = validated.recurrence;
  if (!recurrence) return { ok: true, occurrences: [], skipped: 0 };
  const startParts = romeWallParts(input.startAt);
  if (!startParts) return { ok: false, error: "Data di inizio della ricorrenza non valida." };
  const endParts = input.endAt ? romeWallParts(input.endAt) : null;
  const durationMinutes = endParts ? wallAbs(endParts) - wallAbs(startParts) : 0;
  if (input.endAt && !endParts) return { ok: false, error: "Data di fine evento non valida." };
  if (endParts && durationMinutes < 0) return { ok: false, error: "La fine non può precedere l'inizio." };

  const existingDates = new Set<string>();
  for (const event of input.existingEvents || []) {
    const key = eventDateKey(event?.startAt ?? event?.start_at);
    if (key) existingDates.add(key);
  }

  const stepDays = recurrenceStepWeeks(recurrence.frequency, recurrence.interval) * 7;
  const maxOccurrences = Math.max(1, Math.trunc(Number(input.maxOccurrences) || EVENT_RECURRENCE_MAX_OCCURRENCES));
  const untilDayNumber = ymdDayNumber(recurrence.until);
  let cursor = startParts.ymd;
  for (let guard = 0; guard < 7 && isoWeekdayFromYmd(cursor) !== recurrence.weekday; guard++) {
    cursor = addDaysYmd(cursor, 1);
  }
  const occurrences: RecurringOccurrence[] = [];
  let skipped = 0;
  while (ymdDayNumber(cursor) <= untilDayNumber && occurrences.length < maxOccurrences) {
    if (cursor > startParts.ymd) {
      const key = cursor;
      if (existingDates.has(key)) {
        skipped += 1;
      } else {
        const occurrenceStart = zonedToUtcIso(
          cursor,
          `${pad2(Math.floor(startParts.minutes / 60))}${pad2(startParts.minutes % 60)}00`,
          TIMEZONE,
        );
        const occurrenceEnd =
          durationMinutes > 0
            ? isoFromWallAbs(ymdDayNumber(cursor) * 1440 + startParts.minutes + durationMinutes)
            : "";
        occurrences.push({ startAt: occurrenceStart, endAt: occurrenceEnd, dateKey: key });
      }
    }
    cursor = addDaysYmd(cursor, stepDays);
  }
  return { ok: true, occurrences, skipped };
}

/** Trasla una data ISO della differenza di orologio (data e ora a Roma) tra due riferimenti. */
export function shiftEventDateTime(value: any, oldReference: any, newReference: any): string {
  if (!value) return "";
  const valueAbs = wallAbsFromIso(value);
  const oldAbs = wallAbsFromIso(oldReference);
  const newAbs = wallAbsFromIso(newReference);
  if (valueAbs === null || oldAbs === null || newAbs === null) return String(value || "");
  return isoFromWallAbs(valueAbs + (newAbs - oldAbs));
}

/** Applica a una data la stessa distanza di orologio che separa un riferimento dalla sua occorrenza. */
function applyRelativeToStart(startIso: string, referenceStart: any, referenceValue: any): string {
  const startParts = romeWallParts(startIso);
  const refStartParts = romeWallParts(referenceStart);
  const refValueParts = romeWallParts(referenceValue);
  if (!startParts || !refStartParts || !refValueParts) return "";
  const offset = wallAbs(refValueParts) - wallAbs(refStartParts);
  return isoFromWallAbs(wallAbs(startParts) + offset);
}

/** Dati della bozza di occorrenza: stessi dati dell'evento, orari traslati sulla data dell'occorrenza. */
export function buildSeriesOccurrenceData(
  sourceEvent: any,
  occurrence: RecurringOccurrence,
  opts: { seriesId: string; seriesMasterId: string; slug: string },
): Record<string, any> {
  const source = sourceEvent || {};
  const data: Record<string, any> = {
    slug: opts.slug,
    title: String(source.title || "Evento"),
    type: String(source.type || "evento"),
    description: String(source.description || ""),
    locationName: String(source.locationName || ""),
    address: String(source.address || ""),
    startAt: occurrence.startAt,
    endAt: occurrence.endAt || null,
    allDay: Boolean(source.allDay),
    regOpensAt: source.regOpensAt ? shiftEventDateTime(source.regOpensAt, source.startAt, occurrence.startAt) || null : null,
    regClosesAt: source.regClosesAt ? shiftEventDateTime(source.regClosesAt, source.startAt, occurrence.startAt) || null : null,
    maxParticipants: Number(source.maxParticipants || 0),
    waitlistEnabled: source.waitlistEnabled !== false,
    feeCents: Number(source.feeCents || 0),
    paymentNote: String(source.paymentNote || ""),
    status: "draft",
    publishedAt: null,
    seriesId: opts.seriesId,
    seriesMasterId: opts.seriesMasterId,
  };
  if (source.customFields !== undefined && source.customFields !== null) data.customFields = source.customFields;
  if (source.coverFileId) data.coverFileId = String(source.coverFileId);
  return data;
}

/**
 * Nuove date di un'occorrenza quando si modifica l'intera serie: conserva la
 * sua data ma applica l'orario e la durata del nuovo evento di riferimento e
 * le stesse distanze per apertura/chiusura iscrizioni.
 */
export function shiftSeriesOccurrenceDates(
  sibling: any,
  oldMaster: any,
  newMaster: any,
): { startAt: string; endAt: string | null; regOpensAt: string | null; regClosesAt: string | null } {
  const siblingStart = String(sibling?.startAt || "");
  const shiftedStart = siblingStart ? shiftEventDateTime(siblingStart, oldMaster?.startAt, newMaster?.startAt) : "";
  const startAt = shiftedStart || siblingStart;
  const newMasterStart = newMaster?.startAt || "";
  const newMasterEnd = newMaster?.endAt || "";
  const endAt =
    newMasterEnd && newMasterStart && startAt
      ? applyRelativeToStart(startAt, newMasterStart, newMasterEnd)
      : newMasterEnd
        ? startAt || ""
        : null;
  const regOpensAt =
    newMaster?.regOpensAt && newMasterStart && startAt
      ? applyRelativeToStart(startAt, newMasterStart, newMaster.regOpensAt)
      : null;
  const regClosesAt =
    newMaster?.regClosesAt && newMasterStart && startAt
      ? applyRelativeToStart(startAt, newMasterStart, newMaster.regClosesAt)
      : null;
  return { startAt, endAt: endAt || null, regOpensAt: regOpensAt || null, regClosesAt: regClosesAt || null };
}

/**
 * Importazione eventi da un file iCalendar (.ics) esportato da un altro calendario.
 * Funzioni pure, senza Firestore: estraggono titolo, inizio, fine, giornata intera,
 * luogo e descrizione, espandono le regole semplici (RRULE giornaliera o settimanale
 * con intervallo, data di fine o numero di volte) nelle occorrenze dei prossimi
 * 12 mesi e segnalano i duplicati per titolo e data di inizio già presenti.
 */

export type IcsImportedEvent = {
  uid: string;
  title: string;
  startAt: string;
  endAt: string;
  allDay: boolean;
  locationName: string;
  description: string;
};

export type IcsEventWithDuplicate = IcsImportedEvent & { duplicate: boolean };

export const ICS_IMPORT_MONTHS = 12;
export const ICS_IMPORT_MAX_OCCURRENCES_PER_EVENT = 400;
export const ICS_IMPORT_MAX_OCCURRENCES = 1000;
export const ICS_IMPORT_MAX_BYTES = 1024 * 1024;
const ICS_TIMEZONE = "Europe/Rome";

type IcsProperty = { name: string; params: Record<string, string>; value: string };

type ParsedIcsDate = { ymd: string; time: string; dateOnly: boolean; utc: boolean; tzid: string };

type RepeatRule = {
  freq: "DAILY" | "WEEKLY";
  interval: number;
  untilMs: number | null;
  count: number | null;
};

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function isValidYmd(ymd: string): boolean {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

function tzOffsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
  const wall = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return wall - utcMs;
}

/** Converte data e ora "da orologio" nel fuso indicato (default Europe/Rome) in ISO UTC. */
export function zonedToUtcIso(ymd: string, time: string, timeZone: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const hh = Number(time.slice(0, 2) || 0);
  const mm = Number(time.slice(2, 4) || 0);
  const ss = Number(time.slice(4, 6) || 0);
  const wall = Date.UTC(y, m - 1, d, hh, mm, ss);
  let tz = timeZone || ICS_TIMEZONE;
  let offset: number;
  try {
    offset = tzOffsetMs(wall, tz);
  } catch {
    tz = ICS_TIMEZONE;
    offset = tzOffsetMs(wall, tz);
  }
  let utc = wall - offset;
  const second = tzOffsetMs(utc, tz);
  if (second !== offset) utc = wall - second;
  return new Date(utc).toISOString();
}

function romeYmd(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: ICS_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "00";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Srotola le righe piegate (RFC 5545 §3.1) e le divide in righe. */
export function unfoldIcsLines(content: unknown): string[] {
  const text = String(content ?? "").replace(/\r\n|\r/g, "\n");
  const out: string[] = [];
  for (const raw of text.split("\n")) {
    if ((raw.startsWith(" ") || raw.startsWith("\t")) && out.length) {
      out[out.length - 1] += raw.slice(1);
    } else if (raw !== "") {
      out.push(raw);
    }
  }
  return out;
}

function parseContentLine(line: string): IcsProperty | null {
  const colon = line.indexOf(":");
  if (colon <= 0) return null;
  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const [rawName, ...rawParams] = head.split(";");
  const name = rawName.trim().toUpperCase();
  if (!name) return null;
  const params: Record<string, string> = {};
  for (const rawParam of rawParams) {
    const eq = rawParam.indexOf("=");
    if (eq <= 0) continue;
    const key = rawParam.slice(0, eq).trim().toUpperCase();
    const paramValue = rawParam.slice(eq + 1).trim().replace(/^"(.*)"$/, "$1");
    params[key] = paramValue;
  }
  return { name, params, value };
}

/** Testo iCalendar (RFC 5545 §3.3.11): virgole, punti e virgola, barre e \n. */
export function unescapeIcsText(value: unknown): string {
  const raw = String(value ?? "");
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "\\" && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next === "n" || next === "N") out += "\n";
      else if (next === "\\" || next === "," || next === ";") out += next;
      else out += next;
      i++;
      continue;
    }
    out += ch;
  }
  return out.trim();
}

function parseIcsDate(value: string, params: Record<string, string>): ParsedIcsDate | null {
  const raw = String(value ?? "").trim();
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(raw);
  if (!match) return null;
  const ymd = `${match[1]}-${match[2]}-${match[3]}`;
  if (!isValidYmd(ymd)) return null;
  const tzid = params.TZID || "";
  if (params.VALUE === "DATE" || !match[4]) {
    return { ymd, time: "000000", dateOnly: true, utc: false, tzid };
  }
  const hh = Number(match[4]);
  const mm = Number(match[5]);
  const ss = Number(match[6] || 0);
  if (hh > 23 || mm > 59 || ss > 59) return null;
  return { ymd, time: `${match[4]}${match[5]}${match[6] || "00"}`, dateOnly: false, utc: Boolean(match[7]), tzid };
}

function parsedDateToIso(date: ParsedIcsDate, ymd = date.ymd): string {
  if (date.utc) {
    const [y, m, d] = ymd.split("-").map(Number);
    return new Date(
      Date.UTC(y, m - 1, d, Number(date.time.slice(0, 2)), Number(date.time.slice(2, 4)), Number(date.time.slice(4, 6))),
    ).toISOString();
  }
  return zonedToUtcIso(ymd, date.time, date.tzid || ICS_TIMEZONE);
}

function parseUntilMs(value: string, params: Record<string, string>): number | null {
  const parsed = parseIcsDate(value, { TZID: params.TZID || ICS_TIMEZONE });
  if (!parsed) return null;
  if (parsed.dateOnly) {
    // UNTIL con solo data: comprende tutto il giorno.
    return Date.parse(zonedToUtcIso(addDaysYmd(parsed.ymd, 1), "000000", ICS_TIMEZONE)) - 1;
  }
  return Date.parse(parsedDateToIso(parsed));
}

function parseRepeatRule(raw: string | undefined): RepeatRule | null {
  if (!raw) return null;
  const parts: Record<string, string> = {};
  for (const piece of String(raw).split(";")) {
    const eq = piece.indexOf("=");
    if (eq <= 0) continue;
    parts[piece.slice(0, eq).trim().toUpperCase()] = piece.slice(eq + 1).trim();
  }
  const freq = parts.FREQ?.toUpperCase();
  if (freq !== "DAILY" && freq !== "WEEKLY") return null;
  const rawInterval = Number(parts.INTERVAL || 1);
  const interval = Number.isFinite(rawInterval) && rawInterval >= 1 ? Math.min(1000, Math.floor(rawInterval)) : 1;
  const rawCount = Number(parts.COUNT || 0);
  const count = Number.isFinite(rawCount) && rawCount > 0 ? Math.floor(rawCount) : null;
  return { freq, interval, untilMs: parseUntilMs(parts.UNTIL || "", {}), count };
}

type ParsedVevent = {
  uid: string;
  title: string;
  locationName: string;
  description: string;
  start: ParsedIcsDate;
  end: ParsedIcsDate | null;
  rule: RepeatRule | null;
};

function readVevent(props: IcsProperty[]): ParsedVevent | null {
  let dtstart: ParsedIcsDate | null = null;
  let dtend: ParsedIcsDate | null = null;
  let summary = "";
  let location = "";
  let description = "";
  let uid = "";
  let rruleRaw = "";
  for (const prop of props) {
    if (prop.name === "DTSTART") dtstart = parseIcsDate(prop.value, prop.params);
    else if (prop.name === "DTEND") dtend = parseIcsDate(prop.value, prop.params);
    else if (prop.name === "SUMMARY" && !summary) summary = unescapeIcsText(prop.value);
    else if (prop.name === "LOCATION" && !location) location = unescapeIcsText(prop.value);
    else if (prop.name === "DESCRIPTION" && !description) description = unescapeIcsText(prop.value);
    else if (prop.name === "UID" && !uid) uid = unescapeIcsText(prop.value);
    else if (prop.name === "RRULE" && !rruleRaw) rruleRaw = prop.value;
  }
  if (!dtstart) return null;
  return {
    uid,
    title: summary || "Evento",
    locationName: location,
    description,
    start: dtstart,
    end: dtend,
    rule: parseRepeatRule(rruleRaw),
  };
}

function parseVevents(content: unknown): ParsedVevent[] {
  const lines = unfoldIcsLines(content);
  const events: ParsedVevent[] = [];
  let current: IcsProperty[] | null = null;
  for (const line of lines) {
    const upper = line.trim().toUpperCase();
    if (upper === "BEGIN:VEVENT") {
      current = [];
      continue;
    }
    if (upper === "END:VEVENT") {
      if (current) {
        const event = readVevent(current);
        if (event) events.push(event);
      }
      current = null;
      continue;
    }
    if (!current) continue;
    const prop = parseContentLine(line);
    if (prop) current.push(prop);
  }
  return events;
}

function occurrenceEndIso(event: ParsedVevent, offsetDays: number): string {
  if (!event.end) return "";
  const endYmd = addDaysYmd(event.end.ymd, offsetDays);
  if (event.start.dateOnly || event.end.dateOnly) {
    // DTEND in iCalendar è esclusivo: nell'app l'evento comprende fino al giorno prima.
    const lastIncluded = addDaysYmd(endYmd, -1);
    return zonedToUtcIso(lastIncluded >= event.start.ymd ? lastIncluded : event.start.ymd, "000000", ICS_TIMEZONE);
  }
  return parsedDateToIso(event.end, endYmd);
}

/**
 * Estrae gli eventi del file .ics e genera le occorrenze dei prossimi 12 mesi
 * (12 mesi da `now`) come bozze. Le ripetizioni supportate sono RRULE con
 * FREQ=DAILY o WEEKLY, INTERVAL, UNTIL e COUNT.
 */
export function parseIcsEvents(content: unknown, options: { now?: Date } = {}): IcsImportedEvent[] {
  const now = options.now || new Date();
  const windowStartMs = now.getTime();
  const windowEnd = new Date(now.getTime());
  windowEnd.setUTCFullYear(windowEnd.getUTCFullYear() + 1);
  const windowEndMs = windowEnd.getTime();
  const todayYmd = romeYmd(now);
  const windowEndYmd = romeYmd(windowEnd);
  const out: IcsImportedEvent[] = [];

  for (const event of parseVevents(content)) {
    const stepDays = event.rule ? (event.rule.freq === "WEEKLY" ? 7 : 1) * event.rule.interval : 0;
    const maxIterations = event.rule ? ICS_IMPORT_MAX_OCCURRENCES_PER_EVENT : 1;
    // Le serie iniziate anni fa partono direttamente vicino alla finestra dei 12 mesi.
    let firstIndex = 0;
    if (event.rule) {
      const stepMs = stepDays * 24 * 60 * 60 * 1000;
      const diff = event.start.dateOnly
        ? Date.parse(`${todayYmd}T00:00:00Z`) - Date.parse(`${event.start.ymd}T00:00:00Z`)
        : windowStartMs - Date.parse(parsedDateToIso(event.start));
      if (diff > 0) firstIndex = Math.max(0, Math.floor(diff / stepMs) - 1);
    }
    for (let k = firstIndex; k < firstIndex + maxIterations && out.length < ICS_IMPORT_MAX_OCCURRENCES; k++) {
      if (event.rule?.count && k >= event.rule.count) break;
      const offsetDays = stepDays * k;
      const ymd = addDaysYmd(event.start.ymd, offsetDays);
      const startIso = event.start.dateOnly
        ? zonedToUtcIso(ymd, "000000", event.start.tzid || ICS_TIMEZONE)
        : parsedDateToIso(event.start, ymd);
      const startMs = Date.parse(startIso);
      if (event.rule?.untilMs != null && startMs > event.rule.untilMs) break;
      const inWindow = event.start.dateOnly
        ? ymd >= todayYmd && ymd <= windowEndYmd
        : startMs >= windowStartMs && startMs <= windowEndMs;
      if (inWindow) {
        out.push({
          uid: event.uid || `${event.title}-${startIso}`,
          title: event.title,
          startAt: startIso,
          endAt: occurrenceEndIso(event, offsetDays),
          allDay: event.start.dateOnly,
          locationName: event.locationName,
          description: event.description,
        });
      }
      if (!event.rule) break;
      const beyondWindow = event.start.dateOnly ? ymd > windowEndYmd : startMs > windowEndMs;
      if (beyondWindow) break;
      if (event.rule.untilMs != null && startMs > event.rule.untilMs) break;
    }
  }
  return out;
}

function normalizeTitle(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

function normalizeStart(value: unknown): string {
  if (!value) return "";
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString() : "";
  if (typeof (value as { toDate?: () => Date }).toDate === "function") {
    const date = (value as { toDate: () => Date }).toDate();
    return Number.isFinite(date.getTime()) ? date.toISOString() : "";
  }
  const time = Date.parse(String(value));
  return Number.isFinite(time) ? new Date(time).toISOString() : String(value).trim();
}

/** Segnala come duplicati gli eventi importati che hanno stesso titolo e stessa
 *  data di inizio di un evento già presente (o di un'occorrenza precedente). */
export function markIcsDuplicates(
  drafts: IcsImportedEvent[],
  existingEvents: Array<Record<string, any>> = [],
): IcsEventWithDuplicate[] {
  const seen = new Set<string>();
  for (const event of existingEvents || []) {
    const title = normalizeTitle(event?.title);
    const start = normalizeStart(event?.startAt);
    if (title && start) seen.add(`${title}|${start}`);
  }
  return (drafts || []).map((draft) => {
    const key = `${normalizeTitle(draft.title)}|${normalizeStart(draft.startAt)}`;
    const duplicate = seen.has(key);
    seen.add(key);
    return { ...draft, duplicate };
  });
}

/**
 * Verbali di assemblea e consiglio direttivo: funzioni pure per validare e
 * normalizzare i dati del verbale, filtrare e ordinare l'elenco per tipo e
 * anno, raccogliere gli anni disponibili e comporre il foglio A4 di stampa
 * (intestazione, dati, partecipanti, ordine del giorno, testo e firme).
 * Nessun accesso a Firestore, coperta dai test unitari.
 */

import type { SiteSettings } from "./defaults";
import { asDate, formatDate, parseDateFlexible, todayInRome } from "./utils";

export const MEETING_MINUTES_TYPES = [
  { value: "assemblea", label: "Assemblea dei soci", shortLabel: "Assemblea" },
  { value: "consiglio", label: "Consiglio direttivo", shortLabel: "Consiglio" },
] as const;

export type MeetingMinutesType = (typeof MEETING_MINUTES_TYPES)[number]["value"];

export const MEETING_MINUTES_SIGNATURES = ["Il Presidente", "Il Segretario verbalizzante"] as const;

export type MeetingMinutesFilters = {
  type?: string;
  year?: string;
  tipo?: string;
  anno?: string;
};

export type NormalizedMeetingMinutesFilters = {
  type: string;
  year: string;
};

function text(value: any): string {
  return String(value ?? "").trim();
}

function multiline(value: any): string {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();
}

function pickText(source: any, ...keys: string[]): string {
  for (const key of keys) {
    const value = text(source?.[key]);
    if (value) return value;
  }
  return "";
}

function pickMultiline(source: any, ...keys: string[]): string {
  for (const key of keys) {
    const value = multiline(source?.[key]);
    if (value) return value;
  }
  return "";
}

function isValidYmd(ymd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  const [y, m, d] = ymd.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Normalizza il tipo di verbale: assemblea o consiglio direttivo; "" se assente o sconosciuto. */
export function normalizeMeetingMinutesType(value: any): MeetingMinutesType | "" {
  const raw = text(value).toLowerCase();
  if (!raw) return "";
  if (
    raw === "assemblea" ||
    raw === "assemblea dei soci" ||
    raw === "assemblea soci" ||
    raw === "assemblea_soci" ||
    raw === "soci"
  ) {
    return "assemblea";
  }
  if (
    raw === "consiglio" ||
    raw === "consiglio direttivo" ||
    raw === "consiglio_direttivo" ||
    raw === "direttivo"
  ) {
    return "consiglio";
  }
  return "";
}

/** Etichetta leggibile del tipo di verbale. */
export function meetingMinutesTypeLabel(value: any): string {
  const type = normalizeMeetingMinutesType(value);
  return MEETING_MINUTES_TYPES.find((item) => item.value === type)?.label || "—";
}

/** Anno del verbale ricavato dalla data YYYY-MM-DD; "" se assente. */
export function meetingMinutesYear(minute: any): string {
  const date = parseDateFlexible(minute?.date ?? minute?.data);
  if (!isValidYmd(date)) return "";
  return date.slice(0, 4);
}

/** Normalizza i filtri dell'elenco verbali: tipo noto e anno di quattro cifre. */
export function normalizeMeetingMinutesFilters(input: Record<string, any> = {}): NormalizedMeetingMinutesFilters {
  const type = normalizeMeetingMinutesType(input.tipo ?? input.type);
  const rawYear = text(input.anno ?? input.year);
  return {
    type: type || "",
    year: /^\d{4}$/.test(rawYear) ? rawYear : "",
  };
}

/** Vero se almeno un filtro dell'elenco verbali è impostato. */
export function hasMeetingMinutesFilters(filters: MeetingMinutesFilters = {}): boolean {
  const normalized = normalizeMeetingMinutesFilters(filters as Record<string, any>);
  return Boolean(normalized.type || normalized.year);
}

/** Applica i filtri per tipo e anno alle righe caricate, conservandone l'ordine. */
export function filterMeetingMinutesForList(minutes: any[], filters: MeetingMinutesFilters = {}): any[] {
  const normalized = normalizeMeetingMinutesFilters(filters as Record<string, any>);
  return (minutes || []).filter((minute) => {
    if (!minute) return false;
    if (normalized.type && normalizeMeetingMinutesType(minute.type ?? minute.tipo) !== normalized.type) return false;
    if (normalized.year && meetingMinutesYear(minute) !== normalized.year) return false;
    return true;
  });
}

/** Ordina i verbali dal più recente: prima per data, poi per data di creazione. */
export function sortMeetingMinutesForList(minutes: any[]): any[] {
  return [...(minutes || [])]
    .filter(Boolean)
    .sort((a, b) => {
      const dateCmp = String(b?.date || "").localeCompare(String(a?.date || ""));
      if (dateCmp) return dateCmp;
      const createdCmp = (asDate(b?.createdAt)?.getTime() || 0) - (asDate(a?.createdAt)?.getTime() || 0);
      if (createdCmp) return createdCmp;
      return String(a?.title || "").localeCompare(String(b?.title || ""), "it", { sensitivity: "base" });
    });
}

/** Anni disponibili nel selettore: anno corrente, anno richiesto e anni dei verbali. */
export function availableMeetingMinutesYears(
  minutes: any[],
  currentYear = todayInRome().slice(0, 4),
  requestedYear = "",
): string[] {
  const years = new Set<string>();
  if (/^\d{4}$/.test(String(currentYear))) years.add(String(currentYear));
  if (/^\d{4}$/.test(String(requestedYear))) years.add(String(requestedYear));
  for (const minute of minutes || []) {
    const year = meetingMinutesYear(minute);
    if (year) years.add(year);
  }
  return [...years].sort().reverse();
}

export type MeetingMinutesData = {
  type: MeetingMinutesType;
  title: string;
  date: string;
  place: string;
  participants: string;
  agenda: string;
  body: string;
};

export type MeetingMinutesBuildResult =
  | { ok: true; data: MeetingMinutesData }
  | { ok: false; error: string };

/** Valida e normalizza i dati di un verbale prima del salvataggio. */
export function buildMeetingMinutes(input: Record<string, any> = {}): MeetingMinutesBuildResult {
  const type = normalizeMeetingMinutesType(input.type ?? input.tipo);
  if (!type) return { ok: false, error: "Scegli il tipo di verbale (assemblea o consiglio)." };
  const title = text(input.title ?? input.titolo);
  if (!title) return { ok: false, error: "Titolo del verbale mancante." };
  const rawDate = text(input.date ?? input.data);
  if (!rawDate) return { ok: false, error: "Data del verbale mancante." };
  const date = parseDateFlexible(rawDate);
  if (!isValidYmd(date)) return { ok: false, error: "Data del verbale non valida." };
  return {
    ok: true,
    data: {
      type,
      title,
      date,
      place: text(input.place ?? input.luogo),
      participants: multiline(input.participants ?? input.partecipanti),
      agenda: multiline(input.agenda ?? input.ordineDelGiorno ?? input.ordine_giorno),
      body: multiline(input.body ?? input.text ?? input.testo ?? input.content),
    },
  };
}

function splitLines(value: string): string[] {
  return String(value || "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function splitParagraphs(value: string): string[] {
  const normalized = String(value || "").replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];
  return normalized
    .split(/\n[ \t]*\n+/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

export type MeetingMinutesSignature = { label: string };

export type MeetingMinutesSheet = {
  minuteId: string;
  clubName: string;
  clubKicker: string;
  type: MeetingMinutesType | "";
  typeLabel: string;
  title: string;
  date: string;
  dateLabel: string;
  place: string;
  placeLabel: string;
  participants: string;
  participantLines: string[];
  agenda: string;
  agendaLines: string[];
  body: string;
  bodyParagraphs: string[];
  signatures: MeetingMinutesSignature[];
  generatedOn: string;
};

export type MeetingMinutesSheetInput = {
  minute?: any;
  settings?: Partial<SiteSettings> | null;
  clubName?: string;
  today?: string;
};

/** Compone i dati del foglio A4 del verbale: intestazione, dati, testo e firme. */
export function buildMeetingMinutesSheet(input: MeetingMinutesSheetInput = {}): MeetingMinutesSheet {
  const minute = input?.minute || {};
  const settings = input?.settings || {};
  const type = normalizeMeetingMinutesType(minute.type ?? minute.tipo);
  const title = pickText(minute, "title", "titolo") || "Verbale";
  const rawDate = pickText(minute, "date", "data");
  const parsedDate = parseDateFlexible(rawDate);
  const date = isValidYmd(parsedDate) ? parsedDate : "";
  const place = pickText(minute, "place", "luogo");
  const participants = pickMultiline(minute, "participants", "partecipanti");
  const agenda = pickMultiline(minute, "agenda", "ordineDelGiorno", "ordine_giorno");
  const body = pickMultiline(minute, "body", "text", "testo", "content");
  const clubName = text(settings?.club_name) || text(input?.clubName) || "Pedale Bellariese";
  return {
    minuteId: pickText(minute, "id"),
    clubName,
    clubKicker: "Verbale",
    type,
    typeLabel: meetingMinutesTypeLabel(type),
    title,
    date,
    dateLabel: date ? formatDate(date, "") : "",
    place,
    placeLabel: place || "—",
    participants,
    participantLines: splitLines(participants),
    agenda,
    agendaLines: splitLines(agenda),
    body,
    bodyParagraphs: splitParagraphs(body),
    signatures: MEETING_MINUTES_SIGNATURES.map((label) => ({ label })),
    generatedOn: text(input?.today) || todayInRome(),
  };
}

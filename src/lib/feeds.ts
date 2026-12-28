/**
 * Feed pubblici del sito: calendario iCalendar degli eventi (/eventi.ics) e
 * feed RSS delle news (/news/rss.xml). Funzioni pure, senza Firestore né
 * intestazioni della richiesta: le rotte passano i dati pubblicati e l'URL
 * pubblico (APP_URL). I feed si aggiornano quando si pubblica o modifica un
 * evento o una news.
 */

import { addDays, asDate, escapeHtml, markdownToText, truncate } from "./utils";

/** Cache breve dei feed pubblici: si aggiornano a ogni pubblicazione o modifica. */
export const FEED_CACHE_CONTROL = "public, max-age=300, s-maxage=300";

/** Fuso orario del calendario del club. */
export const ICS_TIMEZONE = "Europe/Rome";

/** Fuso Europe/Rome in formato VTIMEZONE (regola UE: ultima domenica di marzo e di ottobre). */
const VTIMEZONE_ROME = [
  "BEGIN:VTIMEZONE",
  `TZID:${ICS_TIMEZONE}`,
  "BEGIN:DAYLIGHT",
  "TZOFFSETFROM:+0100",
  "TZOFFSETTO:+0200",
  "TZNAME:CEST",
  "DTSTART:19700329T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
  "END:DAYLIGHT",
  "BEGIN:STANDARD",
  "TZOFFSETFROM:+0200",
  "TZOFFSETTO:+0100",
  "TZNAME:CET",
  "DTSTART:19701025T030000",
  "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
  "END:STANDARD",
  "END:VTIMEZONE",
];

/** Testo per una proprietà iCalendar (RFC 5545 §3.3.11). */
export function icsEscape(value: any): string {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** Piegatura delle righe a 75 ottetti (RFC 5545 §3.1), senza spezzare i caratteri. */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  const chunks: string[] = [];
  let current = "";
  let octets = 0;
  for (const ch of String(line ?? "")) {
    const size = encoder.encode(ch).length;
    if (octets + size > 75) {
      chunks.push(current);
      current = ` ${ch}`;
      octets = 1 + size;
    } else {
      current += ch;
      octets += size;
    }
  }
  chunks.push(current);
  return chunks.join("\r\n");
}

function romeDateTime(value: any): { date: Date; ymd: string; stamp: string } | null {
  const date = asDate(value);
  if (!date) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ICS_TIMEZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "00";
  const year = get("year");
  const month = get("month");
  const day = get("day");
  return {
    date,
    ymd: `${year}-${month}-${day}`,
    stamp: `${year}${month}${day}T${get("hour")}${get("minute")}${get("second")}`,
  };
}

function utcStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function feedBase(baseUrl: string): string {
  return String(baseUrl || "").replace(/\/+$/, "");
}

function feedHost(baseUrl: string): string {
  try {
    return new URL(baseUrl).host || "pedale-bellariese.onrender.com";
  } catch {
    return "pedale-bellariese.onrender.com";
  }
}

function eventLink(baseUrl: string, event: any): string {
  const key = String(event?.slug || event?.id || "").trim();
  return key ? `${baseUrl}/eventi/${encodeURIComponent(key)}` : `${baseUrl}/eventi`;
}

function isPublished(doc: any): boolean {
  return !doc?.status || doc.status === "published";
}

function eventLocation(event: any): string {
  return [event?.locationName, event?.address]
    .map((value) => String(value || "").trim())
    .filter(Boolean)
    .join(" — ");
}

/** Un VEVENT iCalendar per un evento pubblicato; null se manca l'inizio. */
export function buildIcsEvent(event: any, baseUrl = "", now: Date = new Date()): string | null {
  const start = romeDateTime(event?.startAt);
  if (!start) return null;
  const base = feedBase(baseUrl);
  const end = romeDateTime(event?.endAt);
  const multiDay = Boolean(end && end.ymd > start.ymd);
  const allDay = Boolean(event?.allDay) || multiDay;
  const url = eventLink(base, event);
  const uidKey = String(event?.id || event?.slug || `${start.ymd}-${event?.title || "evento"}`).replace(/\s+/g, "-");
  const lines: string[] = [
    "BEGIN:VEVENT",
    `UID:${icsEscape(`${uidKey}@${feedHost(base)}`)}`,
    `DTSTAMP:${utcStamp(now)}`,
  ];
  if (allDay) {
    const lastDay = end && end.ymd >= start.ymd ? end.ymd : start.ymd;
    lines.push(`DTSTART;VALUE=DATE:${start.ymd.replace(/-/g, "")}`);
    lines.push(`DTEND;VALUE=DATE:${addDays(lastDay, 1).replace(/-/g, "")}`);
  } else {
    lines.push(`DTSTART;TZID=${ICS_TIMEZONE}:${start.stamp}`);
    if (end && end.date.getTime() > start.date.getTime()) {
      lines.push(`DTEND;TZID=${ICS_TIMEZONE}:${end.stamp}`);
    }
  }
  lines.push(`SUMMARY:${icsEscape(event?.title || "Evento")}`);
  const location = eventLocation(event);
  if (location) lines.push(`LOCATION:${icsEscape(location)}`);
  const description = [markdownToText(event?.description).trim(), url].filter(Boolean).join("\n\n");
  lines.push(`DESCRIPTION:${icsEscape(description)}`);
  lines.push(`URL:${url}`);
  const modified = asDate(event?.updatedAt);
  if (modified) lines.push(`LAST-MODIFIED:${utcStamp(modified)}`);
  lines.push("STATUS:CONFIRMED");
  lines.push("END:VEVENT");
  return lines.map((line) => foldIcsLine(line)).join("\r\n");
}

/**
 * Link «Aggiungi al calendario» di Google Calendar per un evento pubblicato:
 * date e ora nel fuso Europe/Rome, luogo, descrizione e link all'evento.
 * Gli eventi a giornata intera usano date di calendario con fine esclusiva.
 */
export function googleCalendarUrl(event: any, options: { baseUrl?: string } = {}): string | null {
  const start = romeDateTime(event?.startAt);
  if (!start || !isPublished(event)) return null;
  const base = feedBase(options.baseUrl || "");
  const end = romeDateTime(event?.endAt);
  const multiDay = Boolean(end && end.ymd > start.ymd);
  const allDay = Boolean(event?.allDay) || multiDay;
  let dates: string;
  if (allDay) {
    const lastDay = end && end.ymd >= start.ymd ? end.ymd : start.ymd;
    dates = `${start.ymd.replace(/-/g, "")}/${addDays(lastDay, 1).replace(/-/g, "")}`;
  } else {
    const endDate = end && end.date.getTime() > start.date.getTime()
      ? end.date
      : new Date(start.date.getTime() + 60 * 60 * 1000);
    const endRome = romeDateTime(endDate);
    dates = `${start.stamp}/${endRome ? endRome.stamp : start.stamp}`;
  }
  const url = eventLink(base, event);
  const location = eventLocation(event);
  const details = [markdownToText(event?.description).trim(), url].filter(Boolean).join("\n\n");
  const params = new URLSearchParams();
  params.set("action", "TEMPLATE");
  params.set("text", String(event?.title || "Evento"));
  params.set("dates", dates);
  if (location) params.set("location", location);
  if (details) params.set("details", details);
  if (!allDay) params.set("ctz", ICS_TIMEZONE);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** Calendario iCalendar con il solo evento pubblicato indicato; null se manca o non è pubblicato. */
export function buildEventIcs(event: any, options: { baseUrl?: string; now?: Date } = {}): string | null {
  if (!event || !isPublished(event) || !romeDateTime(event?.startAt)) return null;
  return buildIcs([event], options);
}

/** Calendario iCalendar degli eventi pubblicati, con fuso Europe/Rome. */
export function buildIcs(events: any[], options: { baseUrl?: string; now?: Date } = {}): string {
  const base = feedBase(options.baseUrl || "");
  const now = options.now || new Date();
  const rows = (events || []).filter((event) => event && event.startAt && isPublished(event));
  const head = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Pedale Bellariese//Eventi//IT",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape("Pedale Bellariese — Eventi")}`,
    `X-WR-CALDESC:${icsEscape("Uscite, gare ed eventi del club a Bellaria-Igea Marina")}`,
    `X-WR-TIMEZONE:${ICS_TIMEZONE}`,
  ].map((line) => foldIcsLine(line));
  const zone = VTIMEZONE_ROME.map((line) => foldIcsLine(line));
  const body: string[] = [];
  for (const event of rows) {
    const vevent = buildIcsEvent(event, base, now);
    if (vevent) body.push(vevent);
  }
  return [...head, ...zone, ...body, foldIcsLine("END:VCALENDAR")].join("\r\n") + "\r\n";
}

function xmlText(value: any): string {
  return escapeHtml(String(value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ""));
}

/** Feed RSS 2.0 delle news pubblicate, con link e data di pubblicazione. */
export function buildRss(
  posts: any[],
  options: { baseUrl?: string; now?: Date; title?: string; description?: string } = {},
): string {
  const base = feedBase(options.baseUrl || "");
  const now = options.now || new Date();
  const title = options.title || "Pedale Bellariese — News";
  const description = options.description || "News e appuntamenti del Pedale Bellariese";
  const channelLink = `${base}/news`;
  const selfLink = `${base}/news/rss.xml`;
  const items: string[] = [];
  for (const post of (posts || []).filter((p) => p && p.title && (p.slug || p.id) && isPublished(p))) {
    const slug = String(post.slug || post.id).trim();
    const link = `${base}/news/${encodeURIComponent(slug)}`;
    const pubDate = asDate(post.publishedAt || post.createdAt);
    const summary = String(post.excerpt || "").trim() || truncate(markdownToText(post.bodyMd), 280);
    const lines = [
      "<item>",
      `<title>${xmlText(post.title)}</title>`,
      `<link>${xmlText(link)}</link>`,
      `<guid isPermaLink="true">${xmlText(link)}</guid>`,
    ];
    if (pubDate) lines.push(`<pubDate>${pubDate.toUTCString()}</pubDate>`);
    if (summary) lines.push(`<description>${xmlText(summary)}</description>`);
    if (post.category) lines.push(`<category>${xmlText(post.category)}</category>`);
    lines.push("</item>");
    items.push(lines.join("\n"));
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "<channel>",
    `<title>${xmlText(title)}</title>`,
    `<link>${xmlText(channelLink)}</link>`,
    `<description>${xmlText(description)}</description>`,
    "<language>it-IT</language>",
    `<atom:link href="${xmlText(selfLink)}" rel="self" type="application/rss+xml" />`,
    `<lastBuildDate>${now.toUTCString()}</lastBuildDate>`,
    ...items,
    "</channel>",
    "</rss>",
    "",
  ].join("\n");
}

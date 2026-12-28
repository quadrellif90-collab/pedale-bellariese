import { describe, expect, it } from "vitest";
import {
  FEED_CACHE_CONTROL,
  ICS_TIMEZONE,
  buildEventIcs,
  buildIcs,
  buildRss,
  foldIcsLine,
  googleCalendarUrl,
  icsEscape,
} from "../src/lib/feeds";

const BASE = "https://esempio.it";
const NOW = new Date("2026-12-23T10:00:00Z");
const encoder = new TextEncoder();

/** Toglie la piegatura delle righe (CRLF + spazio) per leggere i valori. */
function unfold(ics: string): string {
  return ics.replace(/\r\n[ \t]/g, "");
}

describe("righe iCalendar", () => {
  it("fa l'escape di virgola, punto e virgola, barra e a capo", () => {
    expect(icsEscape("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
    expect(icsEscape(null)).toBe("");
  });

  it("piega le righe lunghe a 75 ottetti con la continuazione a spazio", () => {
    const line = `DESCRIPTION:${"à".repeat(80)}`;
    const folded = foldIcsLine(line);
    const lines = folded.split("\r\n");
    expect(lines.length).toBeGreaterThan(1);
    expect(lines[1].startsWith(" ")).toBe(true);
    for (const piece of lines) expect(encoder.encode(piece).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, "")).toBe(line);
  });
});

describe("calendario iCalendar degli eventi", () => {
  it("scrive un evento con orario nel fuso Europe/Rome e il link nella descrizione", () => {
    const ics = buildIcs(
      [
        {
          id: "ev1",
          slug: "uscita-domenicale",
          title: "Uscita domenicale",
          description: "Ritrovo **in piazza**, partenza alle 9.",
          locationName: "Piazza del paese",
          address: "Via Roma 1",
          startAt: "2026-06-14T07:00:00Z",
          endAt: "2026-06-14T10:00:00Z",
          status: "published",
        },
      ],
      { baseUrl: BASE, now: NOW },
    );
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("VERSION:2.0");
    expect(ics).toContain(`BEGIN:VTIMEZONE\r\nTZID:${ICS_TIMEZONE}`);
    expect(ics).toContain("X-WR-TIMEZONE:Europe/Rome");
    expect(ics).toContain("DTSTART;TZID=Europe/Rome:20260614T090000");
    expect(ics).toContain("DTEND;TZID=Europe/Rome:20260614T120000");
    expect(ics).toContain("SUMMARY:Uscita domenicale");
    expect(ics).toContain("LOCATION:Piazza del paese — Via Roma 1");
    expect(ics).toContain("UID:ev1@esempio.it");
    expect(ics).toContain("DTSTAMP:20261223T100000Z");
    expect(unfold(ics)).toContain(
      "DESCRIPTION:Ritrovo in piazza\\, partenza alle 9.\\n\\nhttps://esempio.it/eventi/uscita-domenicale",
    );
    expect(ics).toContain("URL:https://esempio.it/eventi/uscita-domenicale");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("piega tutte le righe a 75 ottetti e usa CRLF", () => {
    const ics = buildIcs(
      [
        {
          id: "ev1",
          slug: "uscita-domenicale",
          title: "Uscita domenicale con un titolo lungo per provare la piegatura delle righe",
          description: "Testo lungo ".repeat(30),
          startAt: "2026-06-14T07:00:00Z",
          status: "published",
        },
      ],
      { baseUrl: BASE, now: NOW },
    );
    expect(ics.replace(/\r\n/g, "")).not.toContain("\n");
    for (const line of ics.split("\r\n")) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    }
  });

  it("scrive gli eventi di più giorni a giornata intera con fine esclusiva", () => {
    const ics = buildIcs(
      [
        {
          id: "ev2",
          slug: "raduno",
          title: "Raduno di due giorni",
          startAt: "2026-07-10T08:00:00Z",
          endAt: "2026-07-12T16:00:00Z",
          status: "published",
        },
      ],
      { baseUrl: BASE, now: NOW },
    );
    expect(ics).toContain("DTSTART;VALUE=DATE:20260710");
    expect(ics).toContain("DTEND;VALUE=DATE:20260713");
    expect(ics).not.toContain("20260710T");
  });

  it("mette a giornata intera anche l'evento segnato allDay e senza fine", () => {
    const ics = buildIcs(
      [{ id: "ev3", slug: "festa", title: "Festa del club", startAt: "2026-08-01T18:00:00Z", allDay: true, status: "published" }],
      { baseUrl: BASE, now: NOW },
    );
    expect(ics).toContain("DTSTART;VALUE=DATE:20260801");
    expect(ics).toContain("DTEND;VALUE=DATE:20260802");
  });

  it("decide il giorno italiano: la sera tardi è già il giorno dopo", () => {
    const ics = buildIcs(
      [{ id: "ev4", slug: "notte", title: "Notte in sella", startAt: "2026-06-14T22:30:00Z", endAt: "2026-06-15T10:00:00Z", status: "published" }],
      { baseUrl: BASE, now: NOW },
    );
    expect(ics).toContain("DTSTART;TZID=Europe/Rome:20260615T003000");
    expect(ics).toContain("DTEND;TZID=Europe/Rome:20260615T120000");
    expect(ics).not.toContain("VALUE=DATE");
  });

  it("senza fine scrive solo l'inizio e fa l'escape del titolo", () => {
    const ics = buildIcs(
      [{ id: "ev5", title: "Festa; cena, premiazioni", startAt: "2026-06-14T07:00:00Z", status: "published" }],
      { baseUrl: BASE, now: NOW },
    );
    expect(ics).toContain("DTSTART;TZID=Europe/Rome:20260614T090000");
    expect(ics).not.toContain("DTEND");
    expect(ics).toContain("SUMMARY:Festa\\; cena\\, premiazioni");
  });

  it("tiene solo gli eventi pubblicati e con l'inizio", () => {
    const ics = buildIcs(
      [
        { id: "a", slug: "bozza", title: "Bozza di evento", startAt: "2026-06-14T07:00:00Z", status: "draft" },
        { id: "b", slug: "senza-data", title: "Senza data", status: "published" },
        { id: "c", slug: "pubblica", title: "Evento pubblico", startAt: "2026-06-14T07:00:00Z", status: "published" },
      ],
      { baseUrl: BASE, now: NOW },
    );
    expect(ics).toContain("SUMMARY:Evento pubblico");
    expect(ics).not.toContain("Bozza di evento");
    expect(ics).not.toContain("Senza data");
    expect((ics.match(/BEGIN:VEVENT/g) || []).length).toBe(1);
  });

  it("usa LAST-MODIFIED dall'ultima modifica del documento", () => {
    const ics = buildIcs(
      [
        {
          id: "ev6",
          slug: "modificato",
          title: "Evento modificato",
          startAt: "2026-06-14T07:00:00Z",
          status: "published",
          updatedAt: "2026-06-01T12:00:00Z",
        },
      ],
      { baseUrl: BASE, now: NOW },
    );
    expect(ics).toContain("LAST-MODIFIED:20260601T120000Z");
  });

  it("senza eventi resta un calendario valido", () => {
    const ics = buildIcs([], { baseUrl: BASE, now: NOW });
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("END:VCALENDAR");
    expect(ics).not.toContain("BEGIN:VEVENT");
  });
});

describe("calendario del singolo evento e link Google Calendar", () => {
  const EVENT = {
    id: "ev1",
    slug: "uscita-domenicale",
    title: "Uscita domenicale",
    description: "Ritrovo **in piazza**, partenza alle 9.",
    locationName: "Piazza del paese",
    address: "Via Roma 1",
    startAt: "2026-06-14T07:00:00Z",
    endAt: "2026-06-14T10:00:00Z",
    status: "published",
  };

  it("compone un file iCalendar con il solo evento richiesto", () => {
    const ics = buildEventIcs(EVENT, { baseUrl: BASE, now: NOW });
    expect(ics).not.toBeNull();
    if (!ics) return;
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect((ics.match(/BEGIN:VEVENT/g) || []).length).toBe(1);
    expect(ics).toContain("DTSTART;TZID=Europe/Rome:20260614T090000");
    expect(ics).toContain("DTEND;TZID=Europe/Rome:20260614T120000");
    expect(ics).toContain("SUMMARY:Uscita domenicale");
    expect(ics).toContain("LOCATION:Piazza del paese — Via Roma 1");
    expect(unfold(ics)).toContain(
      "DESCRIPTION:Ritrovo in piazza\\, partenza alle 9.\\n\\nhttps://esempio.it/eventi/uscita-domenicale",
    );
    expect(ics).toContain("URL:https://esempio.it/eventi/uscita-domenicale");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("restituisce null per eventi non pubblicati, senza data o senza inizio valido", () => {
    expect(buildEventIcs({ ...EVENT, status: "draft" }, { baseUrl: BASE, now: NOW })).toBeNull();
    expect(buildEventIcs({ ...EVENT, startAt: "" }, { baseUrl: BASE, now: NOW })).toBeNull();
    expect(buildEventIcs({ ...EVENT, startAt: "non-valida" }, { baseUrl: BASE, now: NOW })).toBeNull();
    expect(buildEventIcs(null, { baseUrl: BASE, now: NOW })).toBeNull();
  });

  it("genera il link Google Calendar con titolo, data/ora di Roma, luogo, descrizione e link", () => {
    const raw = googleCalendarUrl(EVENT, { baseUrl: BASE });
    expect(raw).not.toBeNull();
    if (!raw) return;
    const url = new URL(raw);
    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("text")).toBe("Uscita domenicale");
    expect(url.searchParams.get("dates")).toBe("20260614T090000/20260614T120000");
    expect(url.searchParams.get("ctz")).toBe(ICS_TIMEZONE);
    expect(url.searchParams.get("location")).toBe("Piazza del paese — Via Roma 1");
    expect(url.searchParams.get("details")).toBe("Ritrovo in piazza, partenza alle 9.\n\nhttps://esempio.it/eventi/uscita-domenicale");
  });

  it("senza fine usa un'ora di durata e salta il luogo se manca", () => {
    const raw = googleCalendarUrl(
      {
        id: "ev2",
        slug: "senza-fine",
        title: "Uscita corta",
        startAt: "2026-06-14T07:00:00Z",
        status: "published",
      },
      { baseUrl: BASE },
    );
    expect(raw).not.toBeNull();
    if (!raw) return;
    const url = new URL(raw);
    expect(url.searchParams.get("dates")).toBe("20260614T090000/20260614T100000");
    expect(url.searchParams.get("location")).toBeNull();
    expect(url.searchParams.get("details")).toBe("https://esempio.it/eventi/senza-fine");
  });

  it("gestisce giornata intera e più giorni con date di calendario e fine esclusiva", () => {
    const single = googleCalendarUrl(
      { id: "ev3", slug: "festa", title: "Festa del club", startAt: "2026-08-01T18:00:00Z", allDay: true, status: "published" },
      { baseUrl: BASE },
    );
    expect(single).not.toBeNull();
    if (single) {
      const url = new URL(single);
      expect(url.searchParams.get("dates")).toBe("20260801/20260802");
      expect(url.searchParams.get("ctz")).toBeNull();
    }
    const multi = googleCalendarUrl(
      {
        id: "ev4",
        slug: "raduno",
        title: "Raduno di due giorni",
        startAt: "2026-07-10T08:00:00Z",
        endAt: "2026-07-12T16:00:00Z",
        status: "published",
      },
      { baseUrl: BASE },
    );
    expect(multi).not.toBeNull();
    if (multi) {
      const url = new URL(multi);
      expect(url.searchParams.get("dates")).toBe("20260710/20260713");
    }
  });

  it("restituisce null per il link Google Calendar senza evento o non pubblicato", () => {
    expect(googleCalendarUrl(null, { baseUrl: BASE })).toBeNull();
    expect(googleCalendarUrl({ ...EVENT, status: "draft" }, { baseUrl: BASE })).toBeNull();
    expect(googleCalendarUrl({ ...EVENT, startAt: "" }, { baseUrl: BASE })).toBeNull();
  });
});

describe("feed RSS delle news", () => {
  it("scrive il canale e gli item con link, data e sommario", () => {
    const rss = buildRss(
      [
        {
          id: "n1",
          slug: "prima-uscita",
          title: "Prima uscita dell'anno",
          excerpt: "Si riparte insieme <dalla> spiaggia.",
          category: "Club",
          status: "published",
          publishedAt: "2026-06-01T08:30:00Z",
        },
      ],
      { baseUrl: BASE, now: NOW, title: "Pedale Bellariese — News", description: "News del club" },
    );
    expect(rss.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(rss).toContain('<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">');
    expect(rss).toContain("<title>Pedale Bellariese — News</title>");
    expect(rss).toContain("<link>https://esempio.it/news</link>");
    expect(rss).toContain("<description>News del club</description>");
    expect(rss).toContain("<language>it-IT</language>");
    expect(rss).toContain('<atom:link href="https://esempio.it/news/rss.xml" rel="self" type="application/rss+xml" />');
    expect(rss).toContain("<lastBuildDate>Wed, 23 Dec 2026 10:00:00 GMT</lastBuildDate>");
    expect(rss).toContain("<title>Prima uscita dell&#39;anno</title>");
    expect(rss).toContain("<link>https://esempio.it/news/prima-uscita</link>");
    expect(rss).toContain('<guid isPermaLink="true">https://esempio.it/news/prima-uscita</guid>');
    expect(rss).toContain("<pubDate>Mon, 01 Jun 2026 08:30:00 GMT</pubDate>");
    expect(rss).toContain("<description>Si riparte insieme &lt;dalla&gt; spiaggia.</description>");
    expect(rss).toContain("<category>Club</category>");
  });

  it("tiene solo le news pubblicate e ricava il testo dal Markdown quando manca il sommario", () => {
    const rss = buildRss(
      [
        { id: "draft", slug: "bozza", title: "Bozza di news", status: "draft", publishedAt: "2026-06-01T08:30:00Z" },
        {
          id: "live",
          slug: "senza-sommario",
          title: "Senza sommario",
          status: "published",
          bodyMd: "# Titolo\n\nTesto **forte** della news.",
          publishedAt: "2026-06-02T08:30:00Z",
        },
      ],
      { baseUrl: BASE, now: NOW },
    );
    expect(rss).toContain("<title>Senza sommario</title>");
    expect(rss).not.toContain("Bozza di news");
    expect(rss).toContain("Testo forte della news.");
  });

  it("salta le news senza titolo o identificativo e non inventa date", () => {
    const rss = buildRss(
      [
        { slug: "senza-titolo", title: "" },
        { title: "Senza identificativo", status: "published" },
        { slug: "senza-data", title: "Senza data", status: "published" },
      ],
      { baseUrl: BASE, now: NOW },
    );
    expect((rss.match(/<item>/g) || []).length).toBe(1);
    expect(rss).toContain("<title>Senza data</title>");
    expect(rss).not.toContain("Senza identificativo");
    expect(rss).not.toContain("<pubDate>");
  });

  it("senza news resta un feed valido", () => {
    const rss = buildRss([], { baseUrl: BASE, now: NOW });
    expect(rss).toContain("<channel>");
    expect(rss).toContain("</rss>");
    expect(rss).not.toContain("<item>");
  });

  it("cache pubblica e breve", () => {
    expect(FEED_CACHE_CONTROL).toBe("public, max-age=300, s-maxage=300");
  });
});

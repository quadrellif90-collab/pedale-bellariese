import { describe, expect, it } from "vitest";
import {
  markIcsDuplicates,
  parseIcsEvents,
  unescapeIcsText,
  unfoldIcsLines,
} from "../src/lib/ics-import";

const NOW = new Date("2026-12-24T10:00:00Z");

function ics(events: string[]): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Altro calendario//IT",
    ...events.flatMap((body) => ["BEGIN:VEVENT", ...body.split("\n"), "END:VEVENT"]),
    "END:VCALENDAR",
  ].join("\r\n");
}

describe("parser ICS", () => {
  it("srotola le righe piegate e toglie gli escape", () => {
    const lines = unfoldIcsLines("DESCRIPTION:Prima riga\r\n seconda parte\r\n\tterza\r\nSUMMARY:Festa");
    expect(lines).toEqual(["DESCRIPTION:Prima riga seconda parteterza", "SUMMARY:Festa"]);
    expect(unescapeIcsText("A\\, B\\; C\\nD\\\\E")).toBe("A, B; C\nD\\E");
  });

  it("estrae titolo, inizio, fine, luogo e descrizione di un evento con orario UTC", () => {
    const content = ics([
      [
        "UID:ev-1",
        "DTSTART:20270115T083000Z",
        "DTEND:20270115T103000Z",
        "SUMMARY:Sabato mattina\\, gruppo",
        "LOCATION:Parco\\, Bellaria",
        "DESCRIPTION:Ritrovo al bar\\nPortare acqua",
      ].join("\n"),
    ]);
    const events = parseIcsEvents(content, { now: NOW });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      uid: "ev-1",
      title: "Sabato mattina, gruppo",
      startAt: "2027-01-15T08:30:00.000Z",
      endAt: "2027-01-15T10:30:00.000Z",
      allDay: false,
      locationName: "Parco, Bellaria",
      description: "Ritrovo al bar\nPortare acqua",
    });
  });

  it("interpreta gli orari senza fuso come Europe/Rome (CET e CEST)", () => {
    const content = ics([
      ["DTSTART:20270110T090000", "DTEND:20270110T110000", "SUMMARY:Inverno"].join("\n"),
      ["DTSTART:20270401T080000", "DTEND:20270401T120000", "SUMMARY:Estate"].join("\n"),
    ]);
    const events = parseIcsEvents(content, { now: NOW });
    expect(events.map((e) => e.startAt)).toEqual([
      "2027-01-10T08:00:00.000Z",
      "2027-04-01T06:00:00.000Z",
    ]);
    expect(events[1].endAt).toBe("2027-04-01T10:00:00.000Z");
  });

  it("legge gli eventi a giornata intera e il DTEND esclusivo", () => {
    const content = ics([
      [
        "DTSTART;VALUE=DATE:20270601",
        "DTEND;VALUE=DATE:20270603",
        "SUMMARY:Weekend del club",
      ].join("\n"),
      ["DTSTART;VALUE=DATE:20270710", "SUMMARY:Giornata singola"].join("\n"),
    ]);
    const events = parseIcsEvents(content, { now: NOW });
    expect(events[0]).toMatchObject({
      title: "Weekend del club",
      allDay: true,
      startAt: "2027-05-31T22:00:00.000Z",
      endAt: "2027-06-01T22:00:00.000Z",
    });
    expect(events[1]).toMatchObject({ title: "Giornata singola", allDay: true, endAt: "" });
  });

  it("espande una RRULE settimanale con intervallo e data di fine", () => {
    const content = ics([
      [
        "DTSTART:20270105T080000",
        "DTEND:20270105T100000",
        "RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20270228",
        "SUMMARY:Uscita ogni due settimane",
      ].join("\n"),
    ]);
    const events = parseIcsEvents(content, { now: NOW });
    expect(events).toHaveLength(4);
    expect(events.map((e) => e.startAt)).toEqual([
      "2027-01-05T07:00:00.000Z",
      "2027-01-19T07:00:00.000Z",
      "2027-02-02T07:00:00.000Z",
      "2027-02-16T07:00:00.000Z",
    ]);
    expect(events.every((e) => e.title === "Uscita ogni due settimane")).toBe(true);
  });

  it("espande una RRULE giornaliera con COUNT e salta le occorrenze passate", () => {
    const content = ics([
      [
        "DTSTART:20261220T180000",
        "RRULE:FREQ=DAILY;COUNT=10",
        "SUMMARY:Avvento",
      ].join("\n"),
    ]);
    const events = parseIcsEvents(content, { now: NOW });
    // Dal 20 dicembre (10 giorni) restano solo le occorrenze dal 24 in poi.
    expect(events.map((e) => e.startAt.slice(0, 10))).toEqual([
      "2026-12-24",
      "2026-12-25",
      "2026-12-26",
      "2026-12-27",
      "2026-12-28",
      "2026-12-29",
    ]);
  });

  it("esclude gli eventi fuori dai prossimi 12 mesi e quelli senza inizio", () => {
    const content = ics([
      ["DTSTART:20260101T080000", "SUMMARY:Passato"].join("\n"),
      ["DTSTART:20290101T080000", "SUMMARY:Tra due anni"].join("\n"),
      ["SUMMARY:Senza data"].join("\n"),
      ["DTSTART:20270201T080000", "SUMMARY:In finestra"].join("\n"),
    ]);
    const events = parseIcsEvents(content, { now: NOW });
    expect(events.map((e) => e.title)).toEqual(["In finestra"]);
  });

  it("genera le occorrenze dei prossimi 12 mesi anche per serie iniziate anni prima", () => {
    const content = ics([
      ["DTSTART:20240101T070000", "DTEND:20240101T080000", "RRULE:FREQ=DAILY", "SUMMARY:Giro quotidiano"].join("\n"),
    ]);
    const events = parseIcsEvents(content, { now: NOW });
    expect(events.length).toBeGreaterThan(360);
    expect(events[0].startAt.slice(0, 10)).toBe("2026-12-25");
    expect(events.every((e) => Date.parse(e.startAt) >= NOW.getTime())).toBe(true);
    expect(Date.parse(events[events.length - 1].startAt)).toBeLessThanOrEqual(NOW.getTime() + 367 * 24 * 60 * 60 * 1000);
  });

  it("non esplode su contenuti vuoti o non validi", () => {
    expect(parseIcsEvents("", { now: NOW })).toEqual([]);
    expect(parseIcsEvents("testo qualunque", { now: NOW })).toEqual([]);
    expect(parseIcsEvents("BEGIN:VEVENT\nDTSTART:non-data\nSUMMARY:X\nEND:VEVENT", { now: NOW })).toEqual([]);
  });
});

describe("duplicati ICS", () => {
  const drafts = parseIcsEvents(
    ics([
      ["DTSTART:20270115T083000Z", "SUMMARY:Sabato mattina"].join("\n"),
      ["DTSTART:20270122T083000Z", "SUMMARY:Sabato mattina"].join("\n"),
    ]),
    { now: NOW },
  );

  it("segnala stesso titolo e stessa data di inizio già presenti", () => {
    const marked = markIcsDuplicates(drafts, [
      { title: "  sabato   MATTINA ", startAt: "2027-01-15T08:30:00.000Z" },
    ]);
    expect(marked.map((d) => d.duplicate)).toEqual([true, false]);
  });

  it("segnala anche le occorrenze ripetute nello stesso file", () => {
    const twice = [...drafts, { ...drafts[0], uid: "altro-uid" }];
    const marked = markIcsDuplicates(twice, []);
    expect(marked.map((d) => d.duplicate)).toEqual([false, false, true]);
  });
});

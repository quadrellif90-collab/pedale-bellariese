import { describe, expect, it } from "vitest";
import {
  MEETING_MINUTES_SIGNATURES,
  MEETING_MINUTES_TYPES,
  availableMeetingMinutesYears,
  buildMeetingMinutes,
  buildMeetingMinutesSheet,
  filterMeetingMinutesForList,
  hasMeetingMinutesFilters,
  meetingMinutesTypeLabel,
  meetingMinutesYear,
  normalizeMeetingMinutesFilters,
  normalizeMeetingMinutesType,
  sortMeetingMinutesForList,
} from "../src/lib/meeting-minutes";

const MINUTES = [
  { id: "v1", type: "assemblea", title: "Assemblea ordinaria", date: "2026-03-15", place: "Sede", createdAt: "2026-03-16T10:00:00Z" },
  { id: "v2", type: "consiglio", title: "Consiglio di aprile", date: "2026-04-10", place: "Sede", createdAt: "2026-04-11T10:00:00Z" },
  { id: "v3", type: "assemblea", title: "Assemblea di bilancio", date: "2025-12-20", place: "Sala comunale", createdAt: "2025-12-21T10:00:00Z" },
  { id: "v4", type: "consiglio", title: "Consiglio di novembre", date: "2025-11-05", place: "", createdAt: "2025-11-06T10:00:00Z" },
];

describe("verbali di assemblea e consiglio", () => {
  it("riconosce tipo, etichetta e anno del verbale", () => {
    expect(MEETING_MINUTES_TYPES.map((item) => item.value)).toEqual(["assemblea", "consiglio"]);
    expect(normalizeMeetingMinutesType("assemblea")).toBe("assemblea");
    expect(normalizeMeetingMinutesType("Assemblea dei soci")).toBe("assemblea");
    expect(normalizeMeetingMinutesType("consiglio_direttivo")).toBe("consiglio");
    expect(normalizeMeetingMinutesType("altro")).toBe("");
    expect(meetingMinutesTypeLabel("assemblea")).toBe("Assemblea dei soci");
    expect(meetingMinutesTypeLabel("consiglio")).toBe("Consiglio direttivo");
    expect(meetingMinutesTypeLabel("")).toBe("—");
    expect(meetingMinutesYear({ date: "2026-03-15" })).toBe("2026");
    expect(meetingMinutesYear({ data: "2025-12-20" })).toBe("2025");
    expect(meetingMinutesYear({ date: "non valida" })).toBe("");
  });

  it("valida e normalizza i dati del verbale", () => {
    expect(buildMeetingMinutes({})).toEqual({ ok: false, error: "Scegli il tipo di verbale (assemblea o consiglio)." });
    expect(buildMeetingMinutes({ type: "assemblea" })).toEqual({ ok: false, error: "Titolo del verbale mancante." });
    expect(buildMeetingMinutes({ type: "assemblea", title: "Assemblea" })).toEqual({
      ok: false,
      error: "Data del verbale mancante.",
    });
    expect(buildMeetingMinutes({ type: "assemblea", title: "Assemblea", date: "2026-02-31" })).toEqual({
      ok: false,
      error: "Data del verbale non valida.",
    });

    expect(
      buildMeetingMinutes({
        type: "consiglio direttivo",
        titolo: "  Consiglio di marzo  ",
        data: "15/03/2026",
        luogo: "  Sede del club ",
        partecipanti: "Mario Rossi\r\nAnna Bianchi",
        ordine_giorno: "Bilancio\nQuote",
        testo: "Prima parte.\r\n\r\nSeconda parte.",
      }),
    ).toEqual({
      ok: true,
      data: {
        type: "consiglio",
        title: "Consiglio di marzo",
        date: "2026-03-15",
        place: "Sede del club",
        participants: "Mario Rossi\nAnna Bianchi",
        agenda: "Bilancio\nQuote",
        body: "Prima parte.\n\nSeconda parte.",
      },
    });
  });

  it("filtra per tipo e anno conservando l'ordine ricevuto", () => {
    expect(normalizeMeetingMinutesFilters({ tipo: "assemblea", anno: "2026" })).toEqual({
      type: "assemblea",
      year: "2026",
    });
    expect(normalizeMeetingMinutesFilters({ type: "sconosciuto", year: "26" })).toEqual({
      type: "",
      year: "",
    });
    expect(hasMeetingMinutesFilters({ tipo: "consiglio" })).toBe(true);
    expect(hasMeetingMinutesFilters({ anno: "2026" })).toBe(true);
    expect(hasMeetingMinutesFilters({})).toBe(false);
    expect(filterMeetingMinutesForList(MINUTES, { tipo: "assemblea" }).map((row) => row.id)).toEqual(["v1", "v3"]);
    expect(filterMeetingMinutesForList(MINUTES, { anno: "2026" }).map((row) => row.id)).toEqual(["v1", "v2"]);
    expect(filterMeetingMinutesForList(MINUTES, { tipo: "assemblea", anno: "2026" }).map((row) => row.id)).toEqual([
      "v1",
    ]);
    expect(filterMeetingMinutesForList(MINUTES, {}).map((row) => row.id)).toEqual(["v1", "v2", "v3", "v4"]);
  });

  it("ordina dal più recente e calcola gli anni disponibili", () => {
    expect(sortMeetingMinutesForList(MINUTES).map((row) => row.id)).toEqual(["v2", "v1", "v3", "v4"]);
    const sameDate = [
      { id: "a", title: "Vecchio", date: "2026-03-15", createdAt: "2026-03-15T08:00:00Z" },
      { id: "b", title: "Nuovo", date: "2026-03-15", createdAt: "2026-03-16T08:00:00Z" },
      { id: "c", title: "Senza data" },
    ];
    expect(sortMeetingMinutesForList(sameDate).map((row) => row.id)).toEqual(["b", "a", "c"]);
    expect(availableMeetingMinutesYears(MINUTES, "2026", "2024")).toEqual(["2026", "2025", "2024"]);
    expect(availableMeetingMinutesYears([], "2026")).toEqual(["2026"]);
  });

  it("compone il foglio di stampa con intestazione, dati, testo e firme", () => {
    const sheet = buildMeetingMinutesSheet({
      minute: {
        id: "v1",
        type: "assemblea",
        title: "Assemblea ordinaria dei soci",
        date: "2026-12-27",
        place: "Sala comunale di Bellaria",
        participants: "Mario Rossi\nAnna Bianchi",
        agenda: "1. Approvazione bilancio\n2. Quote 2027",
        body: "Prima parte.\r\n\r\nSeconda parte.\nRiga di seguito.",
      },
      settings: { club_name: "Club Test" },
      today: "2026-12-28",
    });
    expect(sheet).toMatchObject({
      minuteId: "v1",
      clubName: "Club Test",
      clubKicker: "Verbale",
      type: "assemblea",
      typeLabel: "Assemblea dei soci",
      title: "Assemblea ordinaria dei soci",
      date: "2026-12-27",
      dateLabel: "27/12/2026",
      place: "Sala comunale di Bellaria",
      placeLabel: "Sala comunale di Bellaria",
      participants: "Mario Rossi\nAnna Bianchi",
      participantLines: ["Mario Rossi", "Anna Bianchi"],
      agenda: "1. Approvazione bilancio\n2. Quote 2027",
      agendaLines: ["1. Approvazione bilancio", "2. Quote 2027"],
      body: "Prima parte.\n\nSeconda parte.\nRiga di seguito.",
      bodyParagraphs: ["Prima parte.", "Seconda parte.\nRiga di seguito."],
      generatedOn: "2026-12-28",
    });
    expect(sheet.signatures.map((signature) => signature.label)).toEqual([...MEETING_MINUTES_SIGNATURES]);
  });

  it("gestisce verbali incompleti e valori di riserva nel foglio di stampa", () => {
    const sheet = buildMeetingMinutesSheet({ minute: { date: "non valida" }, settings: {}, today: "2026-12-28" });
    expect(sheet).toMatchObject({
      clubName: "Pedale Bellariese",
      type: "",
      typeLabel: "—",
      title: "Verbale",
      date: "",
      dateLabel: "",
      place: "",
      placeLabel: "—",
      participantLines: [],
      agendaLines: [],
      bodyParagraphs: [],
      generatedOn: "2026-12-28",
    });
    const fallbackClub = buildMeetingMinutesSheet({
      minute: { title: "Consiglio", type: "consiglio", date: "2026-01-10", body: "Testo unico" },
      clubName: "Club Fallback",
      today: "2026-01-11",
    });
    expect(fallbackClub.clubName).toBe("Club Fallback");
    expect(fallbackClub.typeLabel).toBe("Consiglio direttivo");
    expect(fallbackClub.placeLabel).toBe("—");
    expect(fallbackClub.bodyParagraphs).toEqual(["Testo unico"]);
  });
});

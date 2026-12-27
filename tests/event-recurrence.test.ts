import { describe, expect, it } from "vitest";
import {
  buildRecurringOccurrences,
  buildSeriesOccurrenceData,
  eventDateKey,
  eventWeekday,
  recurrenceLabel,
  recurrenceStepWeeks,
  shiftEventDateTime,
  shiftSeriesOccurrenceDates,
  validateEventRecurrence,
} from "../src/lib/event-recurrence";

const MONDAY_MAY_4 = "2026-05-04T07:00:00Z"; // lunedì 4 maggio 2026, 09:00 a Roma
const MONDAY_MAY_4_END = "2026-05-04T09:00:00Z"; // 11:00 a Roma

describe("eventi ricorrenti: validazione e cadenza", () => {
  it("riconosce giorno della settimana e data di calendario a Roma", () => {
    expect(eventWeekday(MONDAY_MAY_4)).toBe(1);
    expect(eventWeekday("2026-05-03T10:00:00Z")).toBe(7);
    expect(eventWeekday("non-valida")).toBe(0);
    expect(eventDateKey("2025-12-31T23:30:00Z")).toBe("2026-01-01");
    expect(eventDateKey("")).toBe("");
  });

  it("normalizza la ricorrenza settimanale e quindicinale", () => {
    expect(validateEventRecurrence({ frequency: "" })).toEqual({ ok: true, recurrence: null });
    expect(validateEventRecurrence({ frequency: "none" })).toEqual({ ok: true, recurrence: null });
    expect(
      validateEventRecurrence({
        startAt: MONDAY_MAY_4,
        frequency: "weekly",
        until: "2026-05-25",
      }),
    ).toEqual({
      ok: true,
      recurrence: { frequency: "weekly", weekday: 1, interval: 1, until: "2026-05-25" },
    });
    expect(
      validateEventRecurrence({
        startAt: MONDAY_MAY_4,
        frequency: "biweekly",
        interval: "1",
        until: "2026-06-29",
      }),
    ).toEqual({
      ok: true,
      recurrence: { frequency: "biweekly", weekday: 1, interval: 2, until: "2026-06-29" },
    });
    expect(
      validateEventRecurrence({
        startAt: MONDAY_MAY_4,
        frequency: "weekly",
        weekday: "3",
        interval: "2",
        until: "2026-06-29",
      }),
    ).toEqual({
      ok: true,
      recurrence: { frequency: "weekly", weekday: 3, interval: 2, until: "2026-06-29" },
    });
  });

  it("segnala ricorrenze incomplete o non valide", () => {
    expect(validateEventRecurrence({ frequency: "weekly", until: "2026-05-25" })).toMatchObject({ ok: false });
    expect(validateEventRecurrence({ startAt: MONDAY_MAY_4, frequency: "weekly" })).toMatchObject({ ok: false });
    expect(
      validateEventRecurrence({ startAt: MONDAY_MAY_4, frequency: "weekly", until: "2026-13-40" }),
    ).toMatchObject({ ok: false });
    expect(
      validateEventRecurrence({ startAt: MONDAY_MAY_4, frequency: "weekly", until: "2026-05-03" }),
    ).toEqual({ ok: false, error: "La data di fine della ricorrenza deve essere uguale o successiva all'inizio." });
    expect(
      validateEventRecurrence({ startAt: MONDAY_MAY_4, frequency: "weekly", weekday: "8", until: "2026-05-25" }),
    ).toEqual({ ok: false, error: "Scegli un giorno della settimana valido per la ricorrenza." });
    expect(
      validateEventRecurrence({ startAt: MONDAY_MAY_4, frequency: "weekly", interval: "0", until: "2026-05-25" }),
    ).toMatchObject({ ok: false });
    expect(
      validateEventRecurrence({ startAt: MONDAY_MAY_4, frequency: "weekly", interval: "27", until: "2026-05-25" }),
    ).toMatchObject({ ok: false });
  });

  it("calcola le settimane effettive tra due occorrenze", () => {
    expect(recurrenceStepWeeks("weekly", 1)).toBe(1);
    expect(recurrenceStepWeeks("weekly", 2)).toBe(2);
    expect(recurrenceStepWeeks("biweekly", 1)).toBe(2);
    expect(recurrenceStepWeeks("biweekly", 3)).toBe(3);
    expect(recurrenceStepWeeks("weekly", 99)).toBe(26);
    expect(recurrenceLabel({ frequency: "weekly", weekday: 1, interval: 1, until: "2026-06-29" })).toBe(
      "Ogni settimana di lunedì fino al 2026-06-29",
    );
    expect(recurrenceLabel({ frequency: "biweekly", weekday: 3, interval: 2, until: "2026-06-29" })).toBe(
      "Ogni 2 settimane di mercoledì fino al 2026-06-29",
    );
    expect(recurrenceLabel(null)).toBe("");
  });
});

describe("eventi ricorrenti: generazione delle occorrenze", () => {
  it("genera le occorrenze settimanali dopo la prima, fino alla data di fine inclusa", () => {
    const result = buildRecurringOccurrences({
      startAt: MONDAY_MAY_4,
      endAt: MONDAY_MAY_4_END,
      recurrence: { frequency: "weekly", weekday: 1, interval: 1, until: "2026-05-25" },
      existingEvents: [],
    });
    expect(result).toEqual({
      ok: true,
      skipped: 0,
      occurrences: [
        { startAt: "2026-05-11T07:00:00.000Z", endAt: "2026-05-11T09:00:00.000Z", dateKey: "2026-05-11" },
        { startAt: "2026-05-18T07:00:00.000Z", endAt: "2026-05-18T09:00:00.000Z", dateKey: "2026-05-18" },
        { startAt: "2026-05-25T07:00:00.000Z", endAt: "2026-05-25T09:00:00.000Z", dateKey: "2026-05-25" },
      ],
    });
  });

  it("salta le date già presenti nel calendario", () => {
    const result = buildRecurringOccurrences({
      startAt: MONDAY_MAY_4,
      endAt: MONDAY_MAY_4_END,
      recurrence: { frequency: "weekly", weekday: 1, interval: 1, until: "2026-05-25" },
      existingEvents: [
        { id: "altro", title: "Gara", startAt: "2026-05-18T12:00:00Z" },
        { id: "master", title: "Giro", startAt: MONDAY_MAY_4 },
      ],
    });
    if (result.ok === false) throw new Error(result.error);
    expect(result.skipped).toBe(1);
    expect(result.occurrences.map((row) => row.dateKey)).toEqual(["2026-05-11", "2026-05-25"]);
  });

  it("rispetta la cadenza quindicinale e l'intervallo in settimane", () => {
    const biweekly = buildRecurringOccurrences({
      startAt: MONDAY_MAY_4,
      endAt: MONDAY_MAY_4_END,
      recurrence: { frequency: "biweekly", weekday: 1, interval: 2, until: "2026-05-25" },
      existingEvents: [],
    });
    if (biweekly.ok === false) throw new Error(biweekly.error);
    expect(biweekly.occurrences.map((row) => row.dateKey)).toEqual(["2026-05-18"]);

    const everyTwoWeeks = buildRecurringOccurrences({
      startAt: MONDAY_MAY_4,
      endAt: MONDAY_MAY_4_END,
      recurrence: { frequency: "weekly", weekday: 1, interval: 2, until: "2026-06-01" },
      existingEvents: [],
    });
    if (everyTwoWeeks.ok === false) throw new Error(everyTwoWeeks.error);
    expect(everyTwoWeeks.occurrences.map((row) => row.dateKey)).toEqual(["2026-05-18", "2026-06-01"]);
  });

  it("allinea al giorno scelto e conserva l'ora locale anche al cambio d'ora", () => {
    const shiftedWeekday = buildRecurringOccurrences({
      startAt: "2026-05-07T07:00:00Z", // giovedì 7 maggio, 09:00 a Roma
      endAt: "2026-05-07T09:00:00Z",
      recurrence: { frequency: "weekly", weekday: 1, interval: 1, until: "2026-05-18" },
      existingEvents: [],
    });
    if (shiftedWeekday.ok === false) throw new Error(shiftedWeekday.error);
    expect(shiftedWeekday.occurrences.map((row) => row.dateKey)).toEqual(["2026-05-11", "2026-05-18"]);
    expect(shiftedWeekday.occurrences[0].startAt).toBe("2026-05-11T07:00:00.000Z");

    const dst = buildRecurringOccurrences({
      startAt: "2026-03-23T08:00:00Z", // lunedì 23 marzo, 09:00 CET
      endAt: "2026-03-23T10:00:00Z",
      recurrence: { frequency: "weekly", weekday: 1, interval: 1, until: "2026-03-30" },
      existingEvents: [],
    });
    if (dst.ok === false) throw new Error(dst.error);
    expect(dst.occurrences).toEqual([
      { startAt: "2026-03-30T07:00:00.000Z", endAt: "2026-03-30T09:00:00.000Z", dateKey: "2026-03-30" },
    ]);
  });

  it("limita le occorrenze e gestisce date di fine vicine o mancanti", () => {
    const capped = buildRecurringOccurrences({
      startAt: MONDAY_MAY_4,
      recurrence: { frequency: "weekly", weekday: 1, interval: 1, until: "2027-05-04" },
      existingEvents: [],
      maxOccurrences: 2,
    });
    if (capped.ok === false) throw new Error(capped.error);
    expect(capped.occurrences).toHaveLength(2);
    expect(capped.occurrences[0]).toMatchObject({ startAt: "2026-05-11T07:00:00.000Z", endAt: "" });

    const sameDay = buildRecurringOccurrences({
      startAt: MONDAY_MAY_4,
      recurrence: { frequency: "weekly", weekday: 1, interval: 1, until: "2026-05-04" },
      existingEvents: [],
    });
    expect(sameDay).toEqual({ ok: true, occurrences: [], skipped: 0 });

    const invalidEnd = buildRecurringOccurrences({
      startAt: MONDAY_MAY_4,
      endAt: "2026-05-03T07:00:00Z",
      recurrence: { frequency: "weekly", weekday: 1, interval: 1, until: "2026-05-25" },
      existingEvents: [],
    });
    expect(invalidEnd).toEqual({ ok: false, error: "La fine non può precedere l'inizio." });
  });
});

describe("eventi ricorrenti: dati delle occorrenze e modifica della serie", () => {
  const SOURCE = {
    id: "master",
    title: "Giro del lunedì",
    type: "uscita",
    description: "Ritrovo in piazza",
    locationName: "Piazza",
    address: "Via Roma 1",
    startAt: MONDAY_MAY_4,
    endAt: MONDAY_MAY_4_END,
    allDay: false,
    regOpensAt: "2026-05-01T06:00:00Z",
    regClosesAt: "2026-05-03T20:00:00Z",
    maxParticipants: 20,
    waitlistEnabled: true,
    feeCents: 500,
    paymentNote: "Quota in sede",
    customFields: "[{\"id\":\"taglia\",\"label\":\"Taglia\",\"type\":\"text\"}]",
    coverFileId: "file-1",
  };

  it("compone la bozza di occorrenza con gli stessi dati e gli orari traslati", () => {
    const data = buildSeriesOccurrenceData(
      SOURCE,
      { startAt: "2026-05-11T07:00:00Z", endAt: "2026-05-11T09:00:00Z", dateKey: "2026-05-11" },
      { seriesId: "serie-1", seriesMasterId: "master", slug: "giro-del-lunedi-2026-05-11" },
    );
    expect(data).toMatchObject({
      slug: "giro-del-lunedi-2026-05-11",
      title: "Giro del lunedì",
      type: "uscita",
      description: "Ritrovo in piazza",
      locationName: "Piazza",
      address: "Via Roma 1",
      startAt: "2026-05-11T07:00:00Z",
      endAt: "2026-05-11T09:00:00Z",
      allDay: false,
      regOpensAt: "2026-05-08T06:00:00.000Z",
      regClosesAt: "2026-05-10T20:00:00.000Z",
      maxParticipants: 20,
      waitlistEnabled: true,
      feeCents: 500,
      paymentNote: "Quota in sede",
      customFields: SOURCE.customFields,
      coverFileId: "file-1",
      status: "draft",
      publishedAt: null,
      seriesId: "serie-1",
      seriesMasterId: "master",
    });
  });

  it("trasla una data della stessa differenza di orologio tra due riferimenti", () => {
    expect(shiftEventDateTime("2026-05-11T07:00:00Z", MONDAY_MAY_4, "2026-05-11T08:00:00Z")).toBe(
      "2026-05-18T08:00:00.000Z",
    );
    expect(shiftEventDateTime("", MONDAY_MAY_4, "2026-05-11T08:00:00Z")).toBe("");
    expect(shiftEventDateTime("2026-05-11T07:00:00Z", "", "2026-05-11T08:00:00Z")).toBe("2026-05-11T07:00:00Z");
    expect(shiftEventDateTime("2026-05-11T07:00:00Z", MONDAY_MAY_4, "")).toBe("2026-05-11T07:00:00Z");
  });

  it("aggiorna le date delle altre occorrenze mantenendo data, nuovo orario e durata", () => {
    const sibling = {
      id: "occ-2",
      startAt: "2026-05-11T07:00:00Z",
      endAt: "2026-05-11T09:00:00Z",
      regOpensAt: "2026-05-08T06:00:00Z",
      regClosesAt: "2026-05-10T20:00:00Z",
    };
    const newMaster = {
      startAt: "2026-05-11T08:00:00Z",
      endAt: "2026-05-11T10:30:00Z",
      regOpensAt: "2026-05-08T07:00:00Z",
      regClosesAt: "2026-05-10T21:00:00Z",
    };
    expect(
      shiftSeriesOccurrenceDates(sibling, { startAt: MONDAY_MAY_4, endAt: MONDAY_MAY_4_END }, newMaster),
    ).toEqual({
      startAt: "2026-05-18T08:00:00.000Z",
      endAt: "2026-05-18T10:30:00.000Z",
      regOpensAt: "2026-05-15T07:00:00.000Z",
      regClosesAt: "2026-05-17T21:00:00.000Z",
    });
    expect(
      shiftSeriesOccurrenceDates(sibling, { startAt: MONDAY_MAY_4, endAt: MONDAY_MAY_4_END }, { startAt: "2026-05-11T08:00:00Z" }),
    ).toEqual({
      startAt: "2026-05-18T08:00:00.000Z",
      endAt: null,
      regOpensAt: null,
      regClosesAt: null,
    });
  });
});

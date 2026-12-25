import { describe, expect, it } from "vitest";
import { buildEventDuplicate, duplicateEventTitle } from "../src/lib/event-duplicate";

const EVENT = {
  id: "e1",
  slug: "giro-delle-colline",
  title: "Giro delle colline",
  type: "uscita",
  description: "Percorso collinare di 80 km",
  locationName: "Piazza del paese",
  address: "Via Roma 1",
  startAt: "2026-04-12T07:00:00.000Z",
  endAt: "2026-04-12T12:00:00.000Z",
  allDay: false,
  regOpensAt: "2026-03-01T08:00:00.000Z",
  regClosesAt: "2026-04-10T20:00:00.000Z",
  maxParticipants: 40,
  waitlistEnabled: true,
  feeCents: 1500,
  paymentNote: "Quota da versare in sede",
  customFields: '[{"id":"taglia","label":"Taglia","type":"text","required":false,"order":1}]',
  coverFileId: "media/copertina.jpg",
  status: "published",
  publishedAt: "2026-02-01T10:00:00.000Z",
};

describe("duplicazione evento", () => {
  it("compone il titolo con «(copia)»", () => {
    expect(duplicateEventTitle("Giro delle colline")).toBe("Giro delle colline (copia)");
    expect(duplicateEventTitle("  Giro delle colline  ")).toBe("Giro delle colline (copia)");
    expect(duplicateEventTitle("")).toBe("Evento (copia)");
  });

  it("crea una bozza con gli stessi dati, senza iscrizioni e con stato draft", () => {
    const duplicate = buildEventDuplicate({ event: EVENT });
    expect(duplicate.title).toBe("Giro delle colline (copia)");
    expect(duplicate.slug).toBe("giro-delle-colline-copia");
    expect(duplicate.data).toEqual({
      slug: "giro-delle-colline-copia",
      title: "Giro delle colline (copia)",
      type: "uscita",
      description: EVENT.description,
      locationName: EVENT.locationName,
      address: EVENT.address,
      startAt: EVENT.startAt,
      endAt: EVENT.endAt,
      allDay: false,
      regOpensAt: EVENT.regOpensAt,
      regClosesAt: EVENT.regClosesAt,
      maxParticipants: 40,
      waitlistEnabled: true,
      feeCents: 1500,
      paymentNote: EVENT.paymentNote,
      status: "draft",
      publishedAt: null,
      customFields: EVENT.customFields,
      coverFileId: EVENT.coverFileId,
    });
    expect(duplicate.data.id).toBeUndefined();
    expect(duplicate.data).not.toHaveProperty("event_registrations");
  });

  it("rende lo slug univoco con suffissi progressivi", () => {
    const duplicate = buildEventDuplicate({
      event: EVENT,
      existingSlugs: ["giro-delle-colline", "giro-delle-colline-copia", "giro-delle-colline-copia-2"],
    });
    expect(duplicate.slug).toBe("giro-delle-colline-copia-3");
    expect(duplicate.data.slug).toBe("giro-delle-colline-copia-3");
  });

  it("usa valori di riserva per i campi mancanti e copia lista d'attesa e quota a zero", () => {
    const duplicate = buildEventDuplicate({
      event: { title: "Raduno", waitlistEnabled: false, feeCents: 0 },
    });
    expect(duplicate.title).toBe("Raduno (copia)");
    expect(duplicate.slug).toBe("raduno-copia");
    expect(duplicate.data).toMatchObject({
      type: "evento",
      description: "",
      locationName: "",
      address: "",
      startAt: null,
      endAt: null,
      allDay: false,
      waitlistEnabled: false,
      feeCents: 0,
      paymentNote: "",
      status: "draft",
      publishedAt: null,
    });
    expect(duplicate.data.customFields).toBeUndefined();
    expect(duplicate.data.coverFileId).toBeUndefined();
    expect(JSON.stringify(duplicate.data)).not.toContain("undefined");
  });
});

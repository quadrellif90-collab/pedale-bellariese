import { describe, expect, it } from "vitest";
import {
  filterEventsForList,
  hasEventFilters,
  normalizeEventFilters,
} from "../src/lib/event-filters";

const NOW = "2026-12-25T12:00:00.000Z";

const EVENTS = [
  {
    id: "e1",
    title: "Giro delle colline",
    type: "uscita",
    locationName: "Bellaria-Igea Marina",
    description: "Percorso panoramico tra le colline",
    status: "published",
    startAt: "2027-03-15T08:00:00.000Z",
  },
  {
    id: "e2",
    title: "Gara di primavera",
    type: "gara",
    locationName: "Rimini",
    description: "Competizione su strada",
    status: "draft",
    startAt: "2026-11-10T07:30:00.000Z",
  },
  {
    id: "e3",
    title: "Riunione soci",
    type: "riunione",
    locationName: "Sede del club",
    description: "Bilancio annuale",
    status: "cancelled",
    startAt: "2027-01-20T18:00:00.000Z",
  },
  {
    id: "e4",
    title: "Festa del tesseramento",
    locationName: "Parco",
    description: "",
    status: "published",
    startAt: "2026-12-25T12:00:00.000Z",
  },
  {
    id: "e5",
    title: "Uscita senza data",
    type: "uscita",
    description: "Data da definire",
    status: "published",
  },
  {
    id: "e6",
    title: "Bozza senza stato",
    type: "evento",
    description: "",
    startAt: "2027-05-01T08:00:00.000Z",
  },
];

describe("filtri dell'elenco eventi", () => {
  it("normalizza testo, tipo, stato e periodo, scartando valori sconosciuti", () => {
    expect(
      normalizeEventFilters({ testo: "  colline ", tipo: "GARA", stato: "Published", periodo: "FUTURI" }),
    ).toEqual({ q: "colline", type: "gara", status: "published", period: "futuri" });
    expect(normalizeEventFilters({ q: "x", type: "volo", status: "archiviato", period: "tutti" })).toEqual({
      q: "x",
      type: "",
      status: "",
      period: "",
    });
    expect(hasEventFilters({ testo: "", tipo: "", stato: "", periodo: "" })).toBe(false);
    expect(hasEventFilters({ periodo: "passati" })).toBe(true);
    expect(hasEventFilters({ testo: "giro" })).toBe(true);
  });

  it("cerca il testo in titolo, luogo e descrizione senza distinguere maiuscole", () => {
    expect(filterEventsForList(EVENTS, { testo: "COLLINE" }, NOW).map((e) => e.id)).toEqual(["e1"]);
    expect(filterEventsForList(EVENTS, { testo: "rimini" }, NOW).map((e) => e.id)).toEqual(["e2"]);
    expect(filterEventsForList(EVENTS, { testo: "bilancio" }, NOW).map((e) => e.id)).toEqual(["e3"]);
    expect(filterEventsForList(EVENTS, { testo: "inesistente" }, NOW)).toEqual([]);
  });

  it("filtra per tipo e stato, con riserve evento e bozza", () => {
    expect(filterEventsForList(EVENTS, { tipo: "uscita" }, NOW).map((e) => e.id)).toEqual(["e1", "e5"]);
    expect(filterEventsForList(EVENTS, { tipo: "evento" }, NOW).map((e) => e.id)).toEqual(["e4", "e6"]);
    expect(filterEventsForList(EVENTS, { stato: "published" }, NOW).map((e) => e.id)).toEqual(["e1", "e4", "e5"]);
    expect(filterEventsForList(EVENTS, { stato: "draft" }, NOW).map((e) => e.id)).toEqual(["e2", "e6"]);
    expect(filterEventsForList(EVENTS, { stato: "cancelled" }, NOW).map((e) => e.id)).toEqual(["e3"]);
  });

  it("filtra per periodo: futuri da adesso in poi, passati prima di adesso", () => {
    expect(filterEventsForList(EVENTS, { periodo: "futuri" }, NOW).map((e) => e.id)).toEqual(["e1", "e3", "e4", "e6"]);
    expect(filterEventsForList(EVENTS, { periodo: "passati" }, NOW).map((e) => e.id)).toEqual(["e2"]);
    expect(filterEventsForList(EVENTS, { periodo: "" }, NOW)).toHaveLength(EVENTS.length);
    expect(filterEventsForList(EVENTS, { periodo: "futuri" }, NOW)).not.toContainEqual(expect.objectContaining({ id: "e5" }));
  });

  it("combina i filtri, conserva l'ordine e gestisce elenchi vuoti", () => {
    expect(filterEventsForList(EVENTS, { tipo: "uscita", periodo: "futuri" }, NOW).map((e) => e.id)).toEqual(["e1"]);
    expect(filterEventsForList(EVENTS, { stato: "published", testo: "parco" }, NOW).map((e) => e.id)).toEqual(["e4"]);
    expect(filterEventsForList(EVENTS, { tipo: "gara", stato: "published" }, NOW)).toEqual([]);
    expect(filterEventsForList(EVENTS)).toHaveLength(EVENTS.length);
    expect(filterEventsForList([], { testo: "x" }, NOW)).toEqual([]);
  });
});

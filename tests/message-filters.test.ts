import { describe, expect, it } from "vitest";
import {
  CONTACT_MESSAGE_STATUSES,
  filterContactMessages,
  hasContactMessageFilters,
  normalizeContactMessageFilters,
} from "../src/lib/message-filters";

const MESSAGES = [
  { id: "c1", createdAt: "2026-12-25T10:00:00Z", name: "Mario Rossi", email: "mario@example.it", subject: "Informazioni tesseramento", message: "Vorrei iscrivermi al club.", status: "nuovo" },
  { id: "c2", createdAt: "2026-12-24T10:00:00Z", name: "Anna Bianchi", email: "anna@example.it", subject: "Vestiario", message: "Avete maglie taglia M?", status: "letto" },
  { id: "c3", createdAt: "2026-12-23T10:00:00Z", name: "Luca Verdi", email: "luca@example.it", subject: "Sponsorizzazione", message: "Proposta per la prossima stagione.", status: "archiviato" },
  { id: "c4", createdAt: "2026-12-22T10:00:00Z", name: "Giulia Neri", email: "giulia@example.it", subject: "Grazie", message: "Complimenti per l'uscita di domenica.", status: "nuovo" },
  { id: "c5", createdAt: "2026-12-21T10:00:00Z", name: "Paolo Gialli", email: "paolo@example.it", subject: "", message: "Messaggio senza stato." },
];

describe("filtri dei messaggi dal sito", () => {
  it("normalizza testo e stato, scartando stati sconosciuti", () => {
    expect(normalizeContactMessageFilters({ testo: "  maglie ", stato: " LETTO " })).toEqual({
      q: "maglie",
      status: "letto",
    });
    expect(normalizeContactMessageFilters({ q: "x", status: "spam" })).toEqual({ q: "x", status: "" });
    expect(hasContactMessageFilters({ testo: "", stato: "" })).toBe(false);
    expect(hasContactMessageFilters({ stato: "archiviato" })).toBe(true);
    expect(hasContactMessageFilters({ testo: "sponsor" })).toBe(true);
    expect(CONTACT_MESSAGE_STATUSES.map((status) => status.value)).toEqual(["nuovo", "letto", "archiviato"]);
  });

  it("cerca il testo in nome, email, oggetto e messaggio senza distinguere maiuscole", () => {
    expect(filterContactMessages(MESSAGES, { testo: "MARIO" }).map((m) => m.id)).toEqual(["c1"]);
    expect(filterContactMessages(MESSAGES, { testo: "anna@example" }).map((m) => m.id)).toEqual(["c2"]);
    expect(filterContactMessages(MESSAGES, { testo: "tesseramento" }).map((m) => m.id)).toEqual(["c1"]);
    expect(filterContactMessages(MESSAGES, { testo: "domenica" }).map((m) => m.id)).toEqual(["c4"]);
    expect(filterContactMessages(MESSAGES, { testo: "inesistente" })).toEqual([]);
  });

  it("filtra per stato, con i messaggi senza stato considerati nuovi", () => {
    expect(filterContactMessages(MESSAGES, { stato: "nuovo" }).map((m) => m.id)).toEqual(["c1", "c4", "c5"]);
    expect(filterContactMessages(MESSAGES, { stato: "letto" }).map((m) => m.id)).toEqual(["c2"]);
    expect(filterContactMessages(MESSAGES, { stato: "archiviato" }).map((m) => m.id)).toEqual(["c3"]);
  });

  it("combina i filtri, conserva l'ordine e gestisce elenco vuoto o filtri assenti", () => {
    expect(filterContactMessages(MESSAGES, { stato: "nuovo", testo: "club" }).map((m) => m.id)).toEqual(["c1"]);
    expect(filterContactMessages(MESSAGES, { stato: "letto", testo: "sponsor" })).toEqual([]);
    expect(filterContactMessages(MESSAGES, { stato: "archiviato", testo: "PROPOSTA" }).map((m) => m.id)).toEqual(["c3"]);
    expect(filterContactMessages(MESSAGES)).toHaveLength(5);
    expect(filterContactMessages([])).toEqual([]);
  });
});

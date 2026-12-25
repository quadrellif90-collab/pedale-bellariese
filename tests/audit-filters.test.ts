import { describe, expect, it } from "vitest";
import {
  filterAuditEntries,
  hasAuditFilters,
  normalizeAuditFilters,
} from "../src/lib/audit-filters";

const ENTRIES = [
  {
    id: "a1",
    createdAt: "2026-12-25T09:30:00.000Z",
    actorName: "Filippo Quadrelli",
    action: "documento.download",
    summary: "Download certificato",
  },
  {
    id: "a2",
    createdAt: "2026-12-24T23:30:00.000Z",
    actorName: "",
    action: "email.evento",
    summary: "Apertura registrata",
  },
  {
    id: "a3",
    createdAt: "2026-12-23T08:00:00.000Z",
    actorName: "Webhook email",
    action: "tesseramento.sollecito",
    summary: "Sollecito quota",
  },
  {
    id: "a4",
    createdAt: "2026-12-25T23:30:00.000Z",
    actorName: "Filippo Quadrelli",
    action: "documento.download",
    summary: "Altro download",
  },
  {
    id: "a5",
    actorName: "Sistema",
    action: "sistema.avvio",
    summary: "Senza data",
  },
];

describe("filtri del registro attività", () => {
  it("normalizza date e testi dei filtri, scartando date non valide", () => {
    expect(
      normalizeAuditFilters({ dal: "2026-12-01", al: " 2026-12-31 ", azione: " documento ", operatore: " Filippo " }),
    ).toEqual({ from: "2026-12-01", to: "2026-12-31", action: "documento", actor: "Filippo" });
    expect(normalizeAuditFilters({ from: "2026-02-31", to: "25/12/2026", action: "x" })).toEqual({
      from: "",
      to: "",
      action: "x",
      actor: "",
    });
    expect(hasAuditFilters({ dal: "", al: "", azione: "", operatore: "" })).toBe(false);
    expect(hasAuditFilters({ dal: "2026-12-25" })).toBe(true);
    expect(hasAuditFilters({ azione: "download" })).toBe(true);
  });

  it("filtra per intervallo di date nel giorno italiano, estremi inclusi", () => {
    // a2 è del 24/12 in UTC ma del 25/12 a Roma; a4 è del 25/12 in UTC ma del 26/12 a Roma.
    expect(filterAuditEntries(ENTRIES, { from: "2026-12-25", to: "2026-12-25" }).map((entry) => entry.id)).toEqual(["a1", "a2"]);
    expect(filterAuditEntries(ENTRIES, { from: "2026-12-23", to: "2026-12-25" }).map((entry) => entry.id)).toEqual(["a1", "a2", "a3"]);
    expect(filterAuditEntries(ENTRIES, { from: "2026-12-25" }).map((entry) => entry.id)).toEqual(["a1", "a2", "a4"]);
    expect(filterAuditEntries(ENTRIES, { to: "2026-12-23" }).map((entry) => entry.id)).toEqual(["a3"]);
    expect(filterAuditEntries(ENTRIES, { from: "2026-12-26" }).map((entry) => entry.id)).toEqual(["a4"]);
    expect(filterAuditEntries(ENTRIES, { from: "2026-12-27" })).toEqual([]);
  });

  it("filtra per azione e operatore senza distinguere maiuscole e minuscole", () => {
    expect(filterAuditEntries(ENTRIES, { action: "DOWNLOAD" }).map((entry) => entry.id)).toEqual(["a1", "a4"]);
    expect(filterAuditEntries(ENTRIES, { action: "sollecito" }).map((entry) => entry.id)).toEqual(["a3"]);
    expect(filterAuditEntries(ENTRIES, { actor: "filippo" }).map((entry) => entry.id)).toEqual(["a1", "a4"]);
    expect(filterAuditEntries(ENTRIES, { actor: "webhook" }).map((entry) => entry.id)).toEqual(["a3"]);
    expect(filterAuditEntries(ENTRIES, { actor: "sistema" }).map((entry) => entry.id)).toEqual(["a2", "a5"]);
  });

  it("combina i filtri, conserva l'ordine e ignora le righe senza data solo con filtro data", () => {
    expect(filterAuditEntries(ENTRIES, { from: "2026-12-25", action: "documento" }).map((entry) => entry.id)).toEqual(["a1", "a4"]);
    expect(filterAuditEntries(ENTRIES, { from: "2026-12-25", action: "documento", actor: "filippo" }).map((entry) => entry.id)).toEqual(["a1", "a4"]);
    expect(filterAuditEntries(ENTRIES, { actor: "sistema" }).map((entry) => entry.id)).toContain("a5");
    expect(filterAuditEntries(ENTRIES, { from: "2026-12-25" }).map((entry) => entry.id)).toEqual(["a1", "a2", "a4"]);
    expect(filterAuditEntries(ENTRIES)).toHaveLength(5);
    expect(filterAuditEntries([])).toEqual([]);
  });
});

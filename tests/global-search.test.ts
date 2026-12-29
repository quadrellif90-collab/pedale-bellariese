import { describe, expect, it } from "vitest";
import {
  GLOBAL_SEARCH_LIMIT,
  buildGlobalSearchResults,
  normalizeSearchQuery,
  searchEvents,
  searchMembers,
  searchNews,
  searchOrders,
  searchPayments,
} from "../src/lib/global-search";

const MEMBERS = [
  { id: "m1", firstName: "Mario", lastName: "Rossi", fiscalCode: "RSSMRA80A01H294X", email: "mario@example.it" },
  { id: "m2", firstName: "Anna", lastName: "Bianchi", fiscalCode: "BNCNNA85A01H294Y", email: "anna@example.it" },
  { id: "m3", firstName: "Luca", lastName: "Verdi", fiscalCode: "", email: "luca@example.it" },
  { firstName: "Senza", lastName: "Identificativo", email: "nessuno@example.it" },
];

const EVENTS = [
  { id: "e1", title: "Giro delle colline", locationName: "Bellaria", address: "Via Roma 1", startAt: "2026-06-14T07:00:00Z" },
  { id: "e2", title: "Cena sociale", locationName: "Rimini", address: "", startAt: "2026-07-01T18:00:00Z" },
  { id: "e3", title: "Festa del club", locationName: "Sede", address: "", description: "Giro e cena", startAt: "2026-08-01T18:00:00Z" },
];

const ORDERS = [
  { id: "o1", orderNumber: "PB-2026-A", memberId: "m1", submittedAt: "2026-05-01T10:00:00Z", totalCents: 4500 },
  { id: "o2", orderNumber: "PB-2026-B", memberId: "m2", submittedAt: "2026-05-02T10:00:00Z", totalCents: 3000 },
  { id: "o3", orderNumber: "ORD-9", memberId: "mancante", submittedAt: "2026-05-03T10:00:00Z", totalCents: 1000 },
];

const PAYMENTS = [
  { id: "p1", reason: "Quota 2026 – rata 1", receiptNo: "R-001", paidOn: "2026-01-10", amountCents: 2500 },
  { id: "p2", targetType: "membership", receiptNo: "R-002", paidOn: "2026-01-05", amountCents: 5000 },
  { id: "p3", targetType: "clothing_order", reason: "Felpa club", receiptNo: "R-003", paidOn: "2026-02-01", amountCents: 4500 },
];

const NEWS = [
  { id: "n1", title: "Giro di primavera", bodyMd: "Testo segreto", status: "published", publishedAt: "2026-04-01T08:00:00Z" },
  { id: "n2", title: "Assemblea soci", bodyMd: "Altro testo", status: "draft", publishedAt: "2026-03-01T08:00:00Z" },
];

describe("ricerca globale: normalizzazione query", () => {
  it("normalizza maiuscole, accenti e spazi", () => {
    expect(normalizeSearchQuery("  Città   di  Rimini ")).toBe("citta di rimini");
    expect(normalizeSearchQuery("MARIO")).toBe("mario");
    expect(normalizeSearchQuery("RSSMRA80A01H294X")).toBe("rssmra80a01h294x");
    expect(normalizeSearchQuery(null)).toBe("");
    expect(normalizeSearchQuery("   ")).toBe("");
  });

  it("limita la lunghezza della query", () => {
    expect(normalizeSearchQuery("a".repeat(200))).toHaveLength(120);
  });
});

describe("ricerca globale: filtri per sezione", () => {
  it("cerca soci per nome, cognome, codice fiscale o email, senza identificativi mancanti", () => {
    expect(searchMembers(MEMBERS, "rossi mario").items.map((m) => m.id)).toEqual(["m1"]);
    expect(searchMembers(MEMBERS, "RSSMRA").items.map((m) => m.id)).toEqual(["m1"]);
    expect(searchMembers(MEMBERS, "anna@example").items.map((m) => m.id)).toEqual(["m2"]);
    expect(searchMembers(MEMBERS, "verdi").items.map((m) => m.id)).toEqual(["m3"]);
    expect(searchMembers(MEMBERS, "identificativo").items).toEqual([]);
    expect(searchMembers(MEMBERS, "").total).toBe(0);
  });

  it("ordina i soci per nome e applica il limite con conteggio totale", () => {
    const rows = [
      { id: "m2", firstName: "Zeta", lastName: "Test" },
      { id: "m1", firstName: "Alfa", lastName: "Test" },
    ];
    expect(searchMembers(rows, "test").items.map((m) => m.id)).toEqual(["m1", "m2"]);
    const limited = searchMembers(rows, "test", 1);
    expect(limited.items.map((m) => m.id)).toEqual(["m1"]);
    expect(limited.total).toBe(2);
  });

  it("cerca eventi solo per titolo o luogo", () => {
    expect(searchEvents(EVENTS, "giro").items.map((e) => e.id)).toEqual(["e1"]);
    expect(searchEvents(EVENTS, "rimini").items.map((e) => e.id)).toEqual(["e2"]);
    expect(searchEvents(EVENTS, "via roma").items.map((e) => e.id)).toEqual(["e1"]);
    expect(searchEvents(EVENTS, "cena").items.map((e) => e.id)).toEqual(["e2"]);
    const ordered = searchEvents(
      [
        { id: "a", title: "Evento vecchio", startAt: "2026-01-01T08:00:00Z" },
        { id: "b", title: "Evento nuovo", startAt: "2026-06-01T08:00:00Z" },
      ],
      "evento",
    );
    expect(ordered.items.map((e) => e.id)).toEqual(["b", "a"]);
  });

  it("cerca ordini per numero ordine o nome del socio", () => {
    expect(searchOrders(ORDERS, MEMBERS, "PB-2026-A").items.map((o) => o.id)).toEqual(["o1"]);
    expect(searchOrders(ORDERS, MEMBERS, "mario rossi").items.map((o) => o.id)).toEqual(["o1"]);
    expect(searchOrders(ORDERS, MEMBERS, "bianchi").items.map((o) => o.id)).toEqual(["o2"]);
    expect(searchOrders(ORDERS, MEMBERS, "nessuno").total).toBe(0);
    expect(searchOrders(ORDERS, MEMBERS, "").total).toBe(0);
  });

  it("cerca pagamenti per causale o numero ricevuta", () => {
    expect(searchPayments(PAYMENTS, "rata 1").items.map((p) => p.id)).toEqual(["p1"]);
    expect(searchPayments(PAYMENTS, "quota tesseramento").items.map((p) => p.id)).toEqual(["p2"]);
    expect(searchPayments(PAYMENTS, "felpa").items.map((p) => p.id)).toEqual(["p3"]);
    expect(searchPayments(PAYMENTS, "R-003").items.map((p) => p.id)).toEqual(["p3"]);
    expect(searchPayments(PAYMENTS, "mario").total).toBe(0);
    const ordered = searchPayments(
      [
        { id: "old", reason: "Quota 2025", paidOn: "2025-05-01" },
        { id: "new", reason: "Quota 2026", paidOn: "2026-05-01" },
      ],
      "quota",
    );
    expect(ordered.items.map((p) => p.id)).toEqual(["new", "old"]);
  });

  it("cerca news solo per titolo", () => {
    expect(searchNews(NEWS, "primavera").items.map((n) => n.id)).toEqual(["n1"]);
    expect(searchNews(NEWS, "assemblea").items.map((n) => n.id)).toEqual(["n2"]);
    expect(searchNews(NEWS, "segreto").total).toBe(0);
    expect(searchNews(NEWS, "").total).toBe(0);
  });
});

describe("ricerca globale: sezioni, permessi e limite", () => {
  const DATA = {
    query: "mario",
    members: MEMBERS,
    events: [{ id: "e1", title: "Mario day", locationName: "Bellaria", startAt: "2026-06-14T07:00:00Z" }],
    orders: ORDERS,
    payments: PAYMENTS,
    news: [{ id: "n1", title: "Mario in festa", status: "published", publishedAt: "2026-04-01T08:00:00Z" }],
  };

  it("mostra solo le sezioni consentite dai permessi", () => {
    const result = buildGlobalSearchResults({
      ...DATA,
      permissions: ["members.read", "clothing.manage"],
    });
    expect(result.sections.map((section) => section.key)).toEqual(["members", "orders"]);
    expect(result.total).toBe(2);
    expect(result.sections[0].total).toBe(1);
  });

  it("l'amministratore vede tutte le sezioni e le sezioni vuote sono omesse", () => {
    const result = buildGlobalSearchResults({
      query: "felpa",
      isAdmin: true,
      members: MEMBERS,
      events: EVENTS,
      orders: ORDERS,
      payments: PAYMENTS,
      news: NEWS,
    });
    expect(result.sections.map((section) => section.key)).toEqual(["payments"]);
    expect(result.total).toBe(1);
    const empty = buildGlobalSearchResults({ query: "inesistente", isAdmin: true, members: MEMBERS });
    expect(empty.sections).toEqual([]);
    expect(empty.total).toBe(0);
  });

  it("senza query o senza permessi non restituisce sezioni", () => {
    expect(buildGlobalSearchResults({ ...DATA, query: "", isAdmin: true }).sections).toEqual([]);
    expect(buildGlobalSearchResults({ ...DATA, query: "mario", permissions: [] }).sections).toEqual([]);
  });

  it("applica il limite di 10 risultati per sezione mantenendo il conteggio totale", () => {
    const many = Array.from({ length: 12 }, (_, index) => ({
      id: `m${index}`,
      firstName: "Mario",
      lastName: `Rossi ${index}`,
    }));
    const result = buildGlobalSearchResults({ query: "mario", isAdmin: true, members: many });
    expect(GLOBAL_SEARCH_LIMIT).toBe(10);
    expect(result.sections[0].items).toHaveLength(10);
    expect(result.sections[0].total).toBe(12);
    expect(result.total).toBe(12);
    const custom = buildGlobalSearchResults({ query: "mario", isAdmin: true, members: many, limit: 3 });
    expect(custom.sections[0].items).toHaveLength(3);
    expect(custom.sections[0].total).toBe(12);
  });
});

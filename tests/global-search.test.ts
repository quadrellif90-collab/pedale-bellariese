import { describe, expect, it } from "vitest";
import {
  GLOBAL_SEARCH_LIMIT,
  buildGlobalSearchResults,
  normalizeSearchQuery,
  searchCommunications,
  searchContactMessages,
  searchEvents,
  searchEventRegistrations,
  searchExpenses,
  searchMeetingMinutes,
  searchMembers,
  searchMemberships,
  searchNews,
  searchOrders,
  searchPayments,
  searchReimbursements,
  searchSuppliers,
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

const EVENT_REGISTRATIONS = [
  { id: "er1", eventId: "e1", memberId: "m1", status: "confermata", registeredAt: "2026-05-10T10:00:00Z" },
  { id: "er2", eventId: "e1", memberId: "m2", status: "lista_attesa", registeredAt: "2026-05-12T10:00:00Z" },
  { id: "er3", eventId: "e2", memberId: "m1", status: "annullata", registeredAt: "2026-05-11T10:00:00Z" },
  { id: "er4", eventId: "mancante", memberId: "mancante", status: "confermata", registeredAt: "2026-05-09T10:00:00Z" },
  { eventId: "e1", memberId: "m1", status: "confermata" },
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

const MEMBERSHIPS = [
  { id: "ms1", seasonYear: "2026", membershipTypeName: "Ordinario", cardNumber: "T-001", memberId: "m1" },
  { id: "ms2", seasonYear: "2025", membershipTypeName: "Giovani", cardNumber: "T-002", memberId: "m2" },
  { id: "ms3", seasonYear: "2026", membershipTypeName: "Federale", cardNumber: "FCI-900", memberId: "mancante" },
  { seasonYear: "2026", membershipTypeName: "Ordinario", memberId: "m1" },
];

const MEETING_MINUTES = [
  {
    id: "v1",
    type: "assemblea",
    title: "Assemblea ordinaria 2026",
    date: "2026-03-15",
    place: "Sede",
    participants: "Mario Rossi",
    agenda: "Approvazione bilancio",
    body: "Discussione quote",
    createdAt: "2026-03-16T10:00:00Z",
  },
  {
    id: "v2",
    type: "consiglio",
    title: "Consiglio di maggio",
    date: "2026-05-10",
    place: "Sede",
    participants: "Anna Bianchi",
    agenda: "Organizzazione eventi",
    body: "Calendario uscite",
    createdAt: "2026-05-11T10:00:00Z",
  },
  {
    id: "v3",
    titolo: "Verbale storico",
    tipo: "assemblea",
    data: "2025-02-01",
    ordine_giorno: "Tesseramenti",
    testo: "Resoconto finale",
  },
  { title: "Senza id", type: "assemblea" },
];

const EXPENSES = [
  {
    id: "x1",
    date: "2026-03-10",
    description: "Quota federale 2026",
    supplier: "FCI",
    documentNumber: "DOC-2026-01",
    amountCents: 12000,
    category: "quota_federale",
  },
  {
    id: "x2",
    date: "2026-02-01",
    description: "Maglie squadra",
    supplier: "Ciclismo Store",
    documentNumber: "FT-450",
    amountCents: 4500,
    category: "materiale",
  },
  {
    id: "x3",
    date: "2026-02-20",
    description: "Ristori evento",
    supplier: "Panificio Rossi",
    document_number: "SENZA-500",
    amountCents: 3000,
    category: "eventi",
  },
  { date: "2026-01-01", description: "Spesa senza id", supplier: "FCI" },
];

const SUPPLIERS = [
  {
    id: "s1",
    name: "Ciclismo Store",
    contactName: "Mario Rossi",
    taxId: "IT01234567890",
    email: "info@ciclismostore.it",
  },
  { id: "s2", name: "FCI", contact_name: "Segreteria federale", tax_id: "IT99887766554" },
  { id: "s3", ragione_sociale: "Fornitore Dismesso", referente: "Luca Bianchi", partitaIva: "CFDISM01" },
  { name: "Fornitore senza id", contactName: "Nessuno" },
];

const REIMBURSEMENTS = [
  {
    id: "rb1",
    date: "2026-03-10",
    memberId: "m1",
    memberName: "Mario Rossi",
    description: "Trasferta gara",
    amountCents: 4500,
    method: "bonifico",
    notes: "Carburante",
    status: "da_rimborsare",
  },
  {
    id: "rb2",
    date: "2026-02-01",
    memberId: "m2",
    memberName: "Lucia Bianchi",
    description: "Materiale gara",
    amountCents: 12000,
    method: "contanti",
    notes: "",
    status: "rimborsato",
    expenseId: "e1",
  },
  {
    id: "rb3",
    date: "2026-01-15",
    memberId: "m1",
    memberName: "Mario Rossi",
    description: "Quota percorso",
    amountCents: 3000,
    method: "carta",
    notes: "Rimborso approvato",
    status: "rimborsato",
  },
  { date: "2026-01-01", memberName: "Senza id", description: "Senza id" },
];

const COMMUNICATIONS = [
  {
    id: "c1",
    title: "Assemblea soci",
    subject: "Convocazione assemblea",
    bodyMd: "Ordine del giorno: approvazione bilancio",
    status: "inviata",
    createdAt: "2026-03-10T10:00:00Z",
  },
  {
    id: "c2",
    title: "Giro di primavera",
    subject: "Iscrizioni aperte",
    bodyMd: "Le iscrizioni al giro sono aperte",
    status: "programmata",
    createdAt: "2026-03-12T10:00:00Z",
  },
  {
    id: "c3",
    title: "Cena sociale",
    subject: "Menu",
    body_md: "Cena e premiazioni",
    status: "bozza",
    createdAt: "2026-03-11T10:00:00Z",
  },
  { title: "Senza id", subject: "Senza id", bodyMd: "Testo" },
];

const CONTACT_MESSAGES = [
  {
    id: "cm1",
    name: "Mario Rossi",
    email: "mario@example.it",
    subject: "Informazioni tesseramento",
    message: "Vorrei iscrivermi al club",
    status: "nuovo",
    createdAt: "2026-03-10T10:00:00Z",
  },
  {
    id: "cm2",
    name: "Anna Bianchi",
    email: "anna@example.it",
    subject: "Disdetta newsletter",
    message: "Non voglio più ricevere email",
    status: "letto",
    createdAt: "2026-03-12T10:00:00Z",
  },
  {
    id: "cm3",
    name: "Luca Verdi",
    email: "luca@example.it",
    subject: "Sponsor",
    message: "Proposta di collaborazione",
    status: "archiviato",
    createdAt: "2026-03-11T10:00:00Z",
  },
  { name: "Senza id", email: "nessuno@example.it", subject: "Senza id", message: "Testo" },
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

  it("cerca iscrizioni eventi per titolo dell'evento, nome del socio o stato", () => {
    expect(searchEventRegistrations(EVENT_REGISTRATIONS, EVENTS, MEMBERS, "giro").items.map((r) => r.id)).toEqual([
      "er2",
      "er1",
    ]);
    expect(searchEventRegistrations(EVENT_REGISTRATIONS, EVENTS, MEMBERS, "mario rossi").items.map((r) => r.id)).toEqual([
      "er3",
      "er1",
    ]);
    expect(searchEventRegistrations(EVENT_REGISTRATIONS, EVENTS, MEMBERS, "lista d'attesa").items.map((r) => r.id)).toEqual([
      "er2",
    ]);
    expect(searchEventRegistrations(EVENT_REGISTRATIONS, EVENTS, MEMBERS, "annullata").items.map((r) => r.id)).toEqual([
      "er3",
    ]);
    expect(searchEventRegistrations(EVENT_REGISTRATIONS, EVENTS, MEMBERS, "confermata").items.map((r) => r.id)).toEqual([
      "er1",
      "er4",
    ]);
    expect(searchEventRegistrations(EVENT_REGISTRATIONS, EVENTS, MEMBERS, "senza id").total).toBe(0);
    expect(searchEventRegistrations(EVENT_REGISTRATIONS, EVENTS, MEMBERS, "").total).toBe(0);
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

  it("cerca spese per descrizione, fornitore o numero documento", () => {
    expect(searchExpenses(EXPENSES, "maglie").items.map((e) => e.id)).toEqual(["x2"]);
    expect(searchExpenses(EXPENSES, "ciclismo").items.map((e) => e.id)).toEqual(["x2"]);
    expect(searchExpenses(EXPENSES, "panificio").items.map((e) => e.id)).toEqual(["x3"]);
    expect(searchExpenses(EXPENSES, "DOC-2026-01").items.map((e) => e.id)).toEqual(["x1"]);
    expect(searchExpenses(EXPENSES, "senza-500").items.map((e) => e.id)).toEqual(["x3"]);
    expect(searchExpenses(EXPENSES, "materiale").total).toBe(0);
    expect(searchExpenses(EXPENSES, "senza id").total).toBe(0);
    expect(searchExpenses(EXPENSES, "").total).toBe(0);
    const ordered = searchExpenses(
      [
        { id: "old", date: "2025-05-01", description: "Quota 2025" },
        { id: "new", date: "2026-05-01", description: "Quota 2026" },
      ],
      "quota",
    );
    expect(ordered.items.map((e) => e.id)).toEqual(["new", "old"]);
  });

  it("cerca fornitori per ragione sociale, referente o P.IVA/CF", () => {
    expect(searchSuppliers(SUPPLIERS, "ciclismo").items.map((s) => s.id)).toEqual(["s1"]);
    expect(searchSuppliers(SUPPLIERS, "mario rossi").items.map((s) => s.id)).toEqual(["s1"]);
    expect(searchSuppliers(SUPPLIERS, "segreteria").items.map((s) => s.id)).toEqual(["s2"]);
    expect(searchSuppliers(SUPPLIERS, "IT01234567890").items.map((s) => s.id)).toEqual(["s1"]);
    expect(searchSuppliers(SUPPLIERS, "CFDISM01").items.map((s) => s.id)).toEqual(["s3"]);
    expect(searchSuppliers(SUPPLIERS, "IT9988").items.map((s) => s.id)).toEqual(["s2"]);
    expect(searchSuppliers(SUPPLIERS, "info@ciclismostore").total).toBe(0);
    expect(searchSuppliers(SUPPLIERS, "senza id").total).toBe(0);
    expect(searchSuppliers(SUPPLIERS, "").total).toBe(0);
    const ordered = searchSuppliers(
      [
        { id: "b", name: "Zeta Bike" },
        { id: "a", name: "Alfa Bike" },
      ],
      "bike",
    );
    expect(ordered.items.map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("cerca rimborsi per socio, causale, note, metodo o stato", () => {
    expect(searchReimbursements(REIMBURSEMENTS, MEMBERS, "mario rossi").items.map((r) => r.id)).toEqual([
      "rb1",
      "rb3",
    ]);
    expect(searchReimbursements(REIMBURSEMENTS, MEMBERS, "trasferta").items.map((r) => r.id)).toEqual(["rb1"]);
    expect(searchReimbursements(REIMBURSEMENTS, MEMBERS, "carburante").items.map((r) => r.id)).toEqual(["rb1"]);
    expect(searchReimbursements(REIMBURSEMENTS, MEMBERS, "contanti").items.map((r) => r.id)).toEqual(["rb2"]);
    expect(searchReimbursements(REIMBURSEMENTS, MEMBERS, "da rimborsare").items.map((r) => r.id)).toEqual(["rb1"]);
    expect(searchReimbursements(REIMBURSEMENTS, MEMBERS, "rimborsato").items.map((r) => r.id)).toEqual([
      "rb2",
      "rb3",
    ]);
    expect(
      searchReimbursements(
        [{ id: "rb9", date: "2026-01-01", memberId: "m1", description: "Senza nome", amountCents: 100 }],
        MEMBERS,
        "mario",
      ).items.map((r) => r.id),
    ).toEqual(["rb9"]);
    expect(searchReimbursements(REIMBURSEMENTS, MEMBERS, "senza id").total).toBe(0);
    expect(searchReimbursements(REIMBURSEMENTS, MEMBERS, "").total).toBe(0);
  });

  it("cerca comunicazioni per titolo, oggetto o testo", () => {
    expect(searchCommunications(COMMUNICATIONS, "assemblea").items.map((c) => c.id)).toEqual(["c1"]);
    expect(searchCommunications(COMMUNICATIONS, "iscrizioni").items.map((c) => c.id)).toEqual(["c2"]);
    expect(searchCommunications(COMMUNICATIONS, "bilancio").items.map((c) => c.id)).toEqual(["c1"]);
    expect(searchCommunications(COMMUNICATIONS, "premiazioni").items.map((c) => c.id)).toEqual(["c3"]);
    expect(searchCommunications(COMMUNICATIONS, "mario").total).toBe(0);
    expect(searchCommunications(COMMUNICATIONS, "senza id").total).toBe(0);
    expect(searchCommunications(COMMUNICATIONS, "").total).toBe(0);
    const ordered = searchCommunications(
      [
        { id: "old", title: "Comunicazione vecchia", createdAt: "2025-05-01T10:00:00Z" },
        { id: "new", title: "Comunicazione nuova", createdAt: "2026-05-01T10:00:00Z" },
      ],
      "comunicazione",
    );
    expect(ordered.items.map((c) => c.id)).toEqual(["new", "old"]);
  });

  it("cerca news solo per titolo", () => {
    expect(searchNews(NEWS, "primavera").items.map((n) => n.id)).toEqual(["n1"]);
    expect(searchNews(NEWS, "assemblea").items.map((n) => n.id)).toEqual(["n2"]);
    expect(searchNews(NEWS, "segreto").total).toBe(0);
    expect(searchNews(NEWS, "").total).toBe(0);
  });

  it("cerca messaggi dal sito per nome, email, oggetto o testo del messaggio", () => {
    expect(searchContactMessages(CONTACT_MESSAGES, "mario rossi").items.map((m) => m.id)).toEqual(["cm1"]);
    expect(searchContactMessages(CONTACT_MESSAGES, "anna@example").items.map((m) => m.id)).toEqual(["cm2"]);
    expect(searchContactMessages(CONTACT_MESSAGES, "sponsor").items.map((m) => m.id)).toEqual(["cm3"]);
    expect(searchContactMessages(CONTACT_MESSAGES, "iscrivermi").items.map((m) => m.id)).toEqual(["cm1"]);
    expect(searchContactMessages(CONTACT_MESSAGES, "collaborazione").items.map((m) => m.id)).toEqual(["cm3"]);
    expect(searchContactMessages(CONTACT_MESSAGES, "newsletter").items.map((m) => m.id)).toEqual(["cm2"]);
    expect(searchContactMessages(CONTACT_MESSAGES, "senza id").total).toBe(0);
    expect(searchContactMessages(CONTACT_MESSAGES, "").total).toBe(0);
    const ordered = searchContactMessages(
      [
        { id: "old", subject: "Messaggio vecchio", createdAt: "2025-05-01T10:00:00Z" },
        { id: "new", subject: "Messaggio nuovo", createdAt: "2026-05-01T10:00:00Z" },
      ],
      "messaggio",
    );
    expect(ordered.items.map((m) => m.id)).toEqual(["new", "old"]);
  });

  it("cerca tesseramenti per stagione, tipo, numero tessera o nome del socio", () => {
    expect(searchMemberships(MEMBERSHIPS, MEMBERS, "ordinario").items.map((m) => m.id)).toEqual(["ms1"]);
    expect(searchMemberships(MEMBERSHIPS, MEMBERS, "giovani").items.map((m) => m.id)).toEqual(["ms2"]);
    expect(searchMemberships(MEMBERSHIPS, MEMBERS, "T-002").items.map((m) => m.id)).toEqual(["ms2"]);
    expect(searchMemberships(MEMBERSHIPS, MEMBERS, "FCI-900").items.map((m) => m.id)).toEqual(["ms3"]);
    expect(searchMemberships(MEMBERSHIPS, MEMBERS, "mario rossi").items.map((m) => m.id)).toEqual(["ms1"]);
    expect(searchMemberships(MEMBERSHIPS, MEMBERS, "2025").items.map((m) => m.id)).toEqual(["ms2"]);
    expect(searchMemberships(MEMBERSHIPS, MEMBERS, "senza id").total).toBe(0);
    expect(searchMemberships(MEMBERSHIPS, MEMBERS, "").total).toBe(0);
    const ordered = searchMemberships(
      [
        { id: "old", seasonYear: "2025", membershipTypeName: "Ordinario", memberId: "m1" },
        { id: "new", seasonYear: "2026", membershipTypeName: "Ordinario", memberId: "m1" },
      ],
      MEMBERS,
      "ordinario",
    );
    expect(ordered.items.map((m) => m.id)).toEqual(["new", "old"]);
  });

  it("cerca verbali per titolo, tipo, ordine del giorno o testo", () => {
    expect(searchMeetingMinutes(MEETING_MINUTES, "bilancio").items.map((m) => m.id)).toEqual(["v1"]);
    expect(searchMeetingMinutes(MEETING_MINUTES, "quote").items.map((m) => m.id)).toEqual(["v1"]);
    expect(searchMeetingMinutes(MEETING_MINUTES, "consiglio").items.map((m) => m.id)).toEqual(["v2"]);
    expect(searchMeetingMinutes(MEETING_MINUTES, "tesseramenti").items.map((m) => m.id)).toEqual(["v3"]);
    expect(searchMeetingMinutes(MEETING_MINUTES, "resoconto").items.map((m) => m.id)).toEqual(["v3"]);
    expect(searchMeetingMinutes(MEETING_MINUTES, "assemblea").items.map((m) => m.id)).toEqual(["v1", "v3"]);
    expect(searchMeetingMinutes(MEETING_MINUTES, "mario rossi").total).toBe(0);
    expect(searchMeetingMinutes(MEETING_MINUTES, "senza id").total).toBe(0);
    expect(searchMeetingMinutes(MEETING_MINUTES, "").total).toBe(0);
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

  it("mostra Spese e Fornitori solo con permesso payments.manage", () => {
    const payload = {
      query: "ciclismo",
      expenses: [{ id: "x1", date: "2026-02-01", description: "Maglie", supplier: "Ciclismo Store", amountCents: 4500 }],
      suppliers: [{ id: "s1", name: "Ciclismo Store", contactName: "Mario Rossi", taxId: "IT01234567890" }],
    };
    const allowed = buildGlobalSearchResults({ ...payload, permissions: ["payments.manage"] });
    expect(allowed.sections.map((section) => section.key)).toEqual(["expenses", "suppliers"]);
    expect(allowed.total).toBe(2);
    const denied = buildGlobalSearchResults({ ...payload, permissions: ["members.read", "events.manage"] });
    expect(denied.sections).toEqual([]);
    expect(denied.total).toBe(0);
    const admin = buildGlobalSearchResults({ ...payload, isAdmin: true });
    expect(admin.sections.map((section) => section.key)).toEqual(["expenses", "suppliers"]);
  });

  it("applica il limite di 10 risultati anche a Spese e Fornitori", () => {
    const expenses = Array.from({ length: 12 }, (_, index) => ({
      id: `x${index}`,
      date: `2026-01-${String(index + 1).padStart(2, "0")}`,
      description: "Spesa test",
      supplier: "Fornitore test",
      amountCents: 100,
    }));
    const suppliers = Array.from({ length: 12 }, (_, index) => ({
      id: `s${index}`,
      name: `Fornitore test ${index}`,
      taxId: `IT${index}`,
    }));
    const result = buildGlobalSearchResults({
      query: "test",
      permissions: ["payments.manage"],
      expenses,
      suppliers,
    });
    const expenseSection = result.sections.find((section) => section.key === "expenses");
    const supplierSection = result.sections.find((section) => section.key === "suppliers");
    expect(expenseSection?.items).toHaveLength(10);
    expect(expenseSection?.total).toBe(12);
    expect(supplierSection?.items).toHaveLength(10);
    expect(supplierSection?.total).toBe(12);
    expect(result.total).toBe(24);
  });

  it("mostra Tesseramenti e Verbali solo con i permessi previsti", () => {
    const payload = {
      query: "ordinario",
      members: MEMBERS,
      memberships: [
        { id: "ms1", seasonYear: "2026", membershipTypeName: "Ordinario", cardNumber: "T-001", memberId: "m1" },
      ],
      meetingMinutes: [
        { id: "v1", type: "assemblea", title: "Verbale ordinario", date: "2026-03-15", agenda: "Ordine", body: "Testo" },
      ],
    };
    const membershipsOnly = buildGlobalSearchResults({ ...payload, permissions: ["memberships.manage"] });
    expect(membershipsOnly.sections.map((section) => section.key)).toEqual(["memberships"]);
    expect(membershipsOnly.total).toBe(1);
    const minutesOnly = buildGlobalSearchResults({ ...payload, permissions: ["members.read"] });
    expect(minutesOnly.sections.map((section) => section.key)).toEqual(["meetingMinutes"]);
    expect(minutesOnly.total).toBe(1);
    const denied = buildGlobalSearchResults({ ...payload, permissions: ["events.manage", "content.manage"] });
    expect(denied.sections).toEqual([]);
    expect(denied.total).toBe(0);
    const admin = buildGlobalSearchResults({ ...payload, isAdmin: true });
    expect(admin.sections.map((section) => section.key)).toEqual(["memberships", "meetingMinutes"]);
    expect(admin.total).toBe(2);
  });

  it("mostra Iscrizioni eventi solo con permesso events.manage", () => {
    const payload = {
      query: "giro",
      events: EVENTS,
      members: MEMBERS,
      eventRegistrations: EVENT_REGISTRATIONS,
    };
    const allowed = buildGlobalSearchResults({ ...payload, permissions: ["events.manage"] });
    expect(allowed.sections.map((section) => section.key)).toEqual(["events", "eventRegistrations"]);
    expect(allowed.sections[1].total).toBe(2);
    expect(allowed.total).toBe(3);
    const denied = buildGlobalSearchResults({ ...payload, permissions: ["members.read", "payments.manage"] });
    expect(denied.sections).toEqual([]);
    expect(denied.total).toBe(0);
    const admin = buildGlobalSearchResults({ ...payload, isAdmin: true });
    expect(admin.sections.map((section) => section.key)).toEqual(["events", "eventRegistrations"]);
  });

  it("applica il limite di 10 risultati anche a Iscrizioni eventi", () => {
    const registrations = Array.from({ length: 12 }, (_, index) => ({
      id: `er${index}`,
      eventId: "e1",
      memberId: "m1",
      status: "lista_attesa",
      registeredAt: `2026-05-${String(index + 1).padStart(2, "0")}T10:00:00Z`,
    }));
    const result = buildGlobalSearchResults({
      query: "lista",
      permissions: ["events.manage"],
      events: [{ id: "e1", title: "Evento test" }],
      members: MEMBERS,
      eventRegistrations: registrations,
    });
    expect(result.sections.map((section) => section.key)).toEqual(["eventRegistrations"]);
    expect(result.sections[0].items).toHaveLength(10);
    expect(result.sections[0].total).toBe(12);
    expect(result.total).toBe(12);
  });

  it("mostra Rimborsi e Comunicazioni solo con i permessi previsti", () => {
    const payload = {
      query: "test",
      reimbursements: [
        {
          id: "rb1",
          date: "2026-03-10",
          memberName: "Mario Rossi",
          description: "Test rimborso",
          amountCents: 100,
          method: "bonifico",
          status: "da_rimborsare",
        },
      ],
      communications: [
        {
          id: "c1",
          title: "Test comunicazione",
          subject: "Test",
          bodyMd: "Testo",
          createdAt: "2026-03-10T10:00:00Z",
        },
      ],
    };
    const reimbursementsOnly = buildGlobalSearchResults({ ...payload, permissions: ["payments.manage"] });
    expect(reimbursementsOnly.sections.map((section) => section.key)).toEqual(["reimbursements"]);
    expect(reimbursementsOnly.total).toBe(1);
    const communicationsOnly = buildGlobalSearchResults({ ...payload, permissions: ["communications.send"] });
    expect(communicationsOnly.sections.map((section) => section.key)).toEqual(["communications"]);
    expect(communicationsOnly.total).toBe(1);
    const denied = buildGlobalSearchResults({ ...payload, permissions: ["members.read", "events.manage"] });
    expect(denied.sections).toEqual([]);
    expect(denied.total).toBe(0);
    const admin = buildGlobalSearchResults({ ...payload, isAdmin: true });
    expect(admin.sections.map((section) => section.key)).toEqual(["reimbursements", "communications"]);
    expect(admin.total).toBe(2);
  });

  it("applica il limite di 10 risultati anche a Rimborsi e Comunicazioni", () => {
    const reimbursements = Array.from({ length: 12 }, (_, index) => ({
      id: `rb${index}`,
      date: `2026-01-${String(index + 1).padStart(2, "0")}`,
      memberName: "Socio test",
      description: "Rimborso test",
      amountCents: 100,
      method: "bonifico",
      status: "da_rimborsare",
    }));
    const communications = Array.from({ length: 12 }, (_, index) => ({
      id: `c${index}`,
      title: `Comunicazione test ${index}`,
      subject: "Oggetto test",
      bodyMd: "Testo test",
      createdAt: `2026-01-${String(index + 1).padStart(2, "0")}T10:00:00Z`,
    }));
    const result = buildGlobalSearchResults({
      query: "test",
      permissions: ["payments.manage", "communications.send"],
      reimbursements,
      communications,
    });
    const reimbursementSection = result.sections.find((section) => section.key === "reimbursements");
    const communicationSection = result.sections.find((section) => section.key === "communications");
    expect(reimbursementSection?.items).toHaveLength(10);
    expect(reimbursementSection?.total).toBe(12);
    expect(communicationSection?.items).toHaveLength(10);
    expect(communicationSection?.total).toBe(12);
    expect(result.total).toBe(24);
  });

  it("mostra Messaggi dal sito solo con permesso content.manage", () => {
    const payload = {
      query: "messaggio",
      contactMessages: [
        {
          id: "cm1",
          name: "Mario Rossi",
          email: "mario@example.it",
          subject: "Messaggio di prova",
          message: "Testo del messaggio",
          status: "nuovo",
          createdAt: "2026-03-10T10:00:00Z",
        },
      ],
    };
    const allowed = buildGlobalSearchResults({ ...payload, permissions: ["content.manage"] });
    expect(allowed.sections.map((section) => section.key)).toEqual(["contactMessages"]);
    expect(allowed.sections[0].label).toBe("Messaggi dal sito");
    expect(allowed.total).toBe(1);
    const denied = buildGlobalSearchResults({ ...payload, permissions: ["members.read", "payments.manage"] });
    expect(denied.sections).toEqual([]);
    expect(denied.total).toBe(0);
    const admin = buildGlobalSearchResults({ ...payload, isAdmin: true });
    expect(admin.sections.map((section) => section.key)).toEqual(["contactMessages"]);
  });

  it("applica il limite di 10 risultati anche a Messaggi dal sito", () => {
    const contactMessages = Array.from({ length: 12 }, (_, index) => ({
      id: `cm${index}`,
      name: `Utente test ${index}`,
      email: `utente${index}@example.it`,
      subject: `Messaggio test ${index}`,
      message: "Testo del messaggio",
      status: "nuovo",
      createdAt: `2026-01-${String(index + 1).padStart(2, "0")}T10:00:00Z`,
    }));
    const result = buildGlobalSearchResults({
      query: "messaggio",
      permissions: ["content.manage"],
      contactMessages,
    });
    expect(result.sections.map((section) => section.key)).toEqual(["contactMessages"]);
    expect(result.sections[0].items).toHaveLength(10);
    expect(result.sections[0].total).toBe(12);
    expect(result.total).toBe(12);
  });

  it("applica il limite di 10 risultati anche a Tesseramenti e Verbali", () => {
    const members = [{ id: "m1", firstName: "Mario", lastName: "Rossi" }];
    const memberships = Array.from({ length: 12 }, (_, index) => ({
      id: `ms${index}`,
      seasonYear: "2026",
      membershipTypeName: "Tipo test",
      cardNumber: `T-${index}`,
      memberId: "m1",
    }));
    const meetingMinutes = Array.from({ length: 12 }, (_, index) => ({
      id: `v${index}`,
      type: "assemblea",
      title: `Verbale test ${index}`,
      date: `2026-01-${String(index + 1).padStart(2, "0")}`,
      agenda: "Ordine del giorno",
      body: "Testo",
    }));
    const result = buildGlobalSearchResults({
      query: "test",
      permissions: ["memberships.manage", "members.read"],
      members,
      memberships,
      meetingMinutes,
    });
    const membershipSection = result.sections.find((section) => section.key === "memberships");
    const minutesSection = result.sections.find((section) => section.key === "meetingMinutes");
    expect(membershipSection?.items).toHaveLength(10);
    expect(membershipSection?.total).toBe(12);
    expect(minutesSection?.items).toHaveLength(10);
    expect(minutesSection?.total).toBe(12);
    expect(result.total).toBe(24);
  });
});

import { describe, expect, it } from "vitest";
import {
  buildSeasonSummaries,
  campaignSeasonYear,
  collectSeasonYears,
  countSeason,
  eventSeasonYear,
  indexCampaigns,
  isValidSeasonYear,
  membershipSeasonYear,
  membershipTypesForSeason,
  nextSeasonYear,
  normalizeSeasonSettings,
  orderSeasonYear,
  planSeasonTypeCopies,
  seasonEvents,
  seasonMembers,
  seasonMemberships,
  seasonOrders,
  seasonStatus,
  seasonStatusLabel,
  seasonYearFromDate,
} from "../src/lib/seasons";

const MEMBERS = [
  { id: "m1", firstName: "Mario", lastName: "Rossi" },
  { id: "m2", firstName: "Anna", lastName: "Bianchi" },
  { id: "m3", firstName: "Luca", lastName: "Verdi" },
];

const MEMBERSHIPS = [
  { id: "ms1", memberId: "m1", seasonYear: 2026, feeCents: 5000, paymentStatus: "pagato" },
  { id: "ms2", memberId: "m1", seasonYear: 2026, feeCents: 1000, paymentStatus: "da_pagare" },
  { id: "ms3", memberId: "m2", seasonYear: 2026, feeCents: 3000, paymentStatus: "esente" },
  { id: "ms4", memberId: "m3", seasonYear: 2025, feeCents: 4000, paymentStatus: "pagato" },
];

const EVENTS = [
  { id: "e1", title: "Giro colline", startAt: "2026-05-10T07:00:00Z" },
  { id: "e2", title: "Cenone", startAt: "2025-12-31T23:30:00Z" },
  { id: "e3", title: "Gara 2025", startAt: "2025-06-01T08:00:00Z" },
];

const CAMPAIGNS = [
  { id: "c1", name: "Maglie 2026", season: "2026" },
  { id: "c2", name: "Inverno", opensAt: "2025-11-01T09:00:00Z" },
  { id: "c3", name: "Senza data" },
];

const ORDERS = [
  { id: "o1", campaignId: "c1", submittedAt: "2026-04-01T10:00:00Z", totalCents: 5000 },
  { id: "o2", campaignId: "c2", submittedAt: "2025-12-01T10:00:00Z", totalCents: 3000 },
  { id: "o3", campaignId: "c3", submittedAt: "2024-05-01T10:00:00Z", totalCents: 1000 },
];

const TYPES = [
  { id: "t1", name: "Ordinario", code: "ordinario", defaultFeeCents: 5000, active: true, sortOrder: 1 },
  { id: "t2", name: "Under 23", code: "under-23", defaultFeeCents: 3000, active: true, sortOrder: 2 },
  { id: "t3", name: "Sostenitore", code: "sostenitore", defaultFeeCents: 10000, active: true, sortOrder: 3, seasonYear: 2026 },
];

describe("stagioni: anno attivo e cronologia", () => {
  it("riconosce gli anni di stagione validi", () => {
    expect(isValidSeasonYear(2026)).toBe(true);
    expect(isValidSeasonYear("2027")).toBe(true);
    expect(isValidSeasonYear(1999)).toBe(false);
    expect(isValidSeasonYear(2101)).toBe(false);
    expect(isValidSeasonYear("abc")).toBe(false);
    expect(isValidSeasonYear(null)).toBe(false);
  });

  it("normalizza l'impostazione delle stagioni con anno attivo e cronologia", () => {
    expect(normalizeSeasonSettings({}, 2026)).toEqual({
      activeYear: 2026,
      seasons: [{ year: 2026, openedAt: "", openedBy: "", openedByName: "" }],
    });
    expect(normalizeSeasonSettings(null, 2026).activeYear).toBe(2026);
    expect(
      normalizeSeasonSettings(
        {
          activeYear: 2027,
          seasons: [
            { year: 2025, openedAt: "2025-01-01T00:00:00Z", openedBy: "u1", openedByName: "Segreteria" },
            { year: 2027, openedAt: "2027-01-02T00:00:00Z", openedBy: "u2" },
            { year: 2027, openedAt: "duplicato" },
            { year: "x" },
            { year: 2026 },
          ],
        },
        2026,
      ),
    ).toEqual({
      activeYear: 2027,
      seasons: [
        { year: 2027, openedAt: "2027-01-02T00:00:00Z", openedBy: "u2", openedByName: "" },
        { year: 2026, openedAt: "", openedBy: "", openedByName: "" },
        { year: 2025, openedAt: "2025-01-01T00:00:00Z", openedBy: "u1", openedByName: "Segreteria" },
      ],
    });
    expect(normalizeSeasonSettings({ activeYear: 1990 }, 2026).activeYear).toBe(2026);
    expect(
      normalizeSeasonSettings({ active_year: "2028", seasons: [{ year: 2028, opened_at: "2028-01-01", opened_by_name: "Admin" }] }, 2026),
    ).toEqual({
      activeYear: 2028,
      seasons: [{ year: 2028, openedAt: "2028-01-01", openedBy: "", openedByName: "Admin" }],
    });
  });

  it("propone l'anno successivo e calcola lo stato della stagione", () => {
    expect(nextSeasonYear(2026)).toBe(2027);
    expect(nextSeasonYear(2100)).toBe(2100);
    expect(seasonStatus(2027, 2027)).toBe("attiva");
    expect(seasonStatus(2026, 2027)).toBe("passata");
    expect(seasonStatus(2028, 2027)).toBe("futura");
    expect(seasonStatusLabel("attiva")).toBe("Attiva");
    expect(seasonStatusLabel("passata")).toBe("Passata");
    expect(seasonStatusLabel("futura")).toBe("Futura");
  });
});

describe("stagioni: assegnazione di tesseramenti, eventi e ordini", () => {
  it("legge la stagione dei tesseramenti anche in snake_case", () => {
    expect(membershipSeasonYear({ seasonYear: 2026 })).toBe(2026);
    expect(membershipSeasonYear({ season_year: "2025" })).toBe(2025);
    expect(membershipSeasonYear({ seasonYear: 1999 })).toBe(0);
    expect(membershipSeasonYear({})).toBe(0);
  });

  it("assegna gli eventi all'anno della data italiana, compreso il capodanno UTC", () => {
    expect(seasonYearFromDate("2025-12-31T23:30:00Z")).toBe(2026);
    expect(eventSeasonYear({ startAt: "2026-05-10T07:00:00Z" })).toBe(2026);
    expect(eventSeasonYear({ start_at: "2025-06-01T08:00:00Z" })).toBe(2025);
    expect(eventSeasonYear({ startAt: "non-valida" })).toBe(0);
    expect(eventSeasonYear({ startAt: "2026-05-10T07:00:00Z", seasonYear: 2027 })).toBe(2027);
  });

  it("assegna gli ordini alla stagione della campagna o in mancanza alla data dell'ordine", () => {
    const byId = indexCampaigns(CAMPAIGNS);
    expect(campaignSeasonYear({ season: "2026" })).toBe(2026);
    expect(campaignSeasonYear({ season: "Stagione 2025/2026" })).toBe(2025);
    expect(campaignSeasonYear({ opensAt: "2026-03-01T09:00:00Z" })).toBe(2026);
    expect(orderSeasonYear(ORDERS[0], byId)).toBe(2026);
    expect(orderSeasonYear(ORDERS[1], byId)).toBe(2025);
    expect(orderSeasonYear(ORDERS[2], byId)).toBe(2024);
    expect(orderSeasonYear({ submittedAt: "2025-12-31T23:30:00Z" })).toBe(2026);
    expect(orderSeasonYear({ seasonYear: 2027, submittedAt: "2026-01-01" })).toBe(2027);
    expect(orderSeasonYear({}, byId)).toBe(0);
  });
});

describe("stagioni: elenco, conteggi e filtri di archivio", () => {
  it("raccoglie gli anni da configurazione e dati, senza duplicati", () => {
    expect(
      collectSeasonYears({
        activeYear: 2027,
        history: [{ year: 2026 }, { year: 2027 }],
        memberships: MEMBERSHIPS,
        events: EVENTS,
        orders: ORDERS,
        campaigns: CAMPAIGNS,
      }),
    ).toEqual([2027, 2026, 2025, 2024]);
    expect(collectSeasonYears({ activeYear: 2026 })).toEqual([2026]);
  });

  it("conta soci distinti, tesseramenti, eventi e ordini della stagione", () => {
    expect(
      countSeason({
        year: 2026,
        memberships: MEMBERSHIPS,
        events: EVENTS,
        orders: ORDERS,
        campaigns: CAMPAIGNS,
      }),
    ).toEqual({ members: 2, memberships: 3, events: 2, orders: 1 });
    expect(
      countSeason({ year: 2025, memberships: MEMBERSHIPS, events: EVENTS, orders: ORDERS, campaigns: CAMPAIGNS }),
    ).toEqual({ members: 1, memberships: 1, events: 1, orders: 1 });
    expect(countSeason({ year: 2024, memberships: MEMBERSHIPS, events: EVENTS, orders: ORDERS, campaigns: CAMPAIGNS })).toEqual({
      members: 0,
      memberships: 0,
      events: 0,
      orders: 1,
    });
    expect(countSeason({ year: 0, memberships: MEMBERSHIPS })).toEqual({ members: 0, memberships: 0, events: 0, orders: 0 });
  });

  it("compone l'elenco delle stagioni con stato, conteggi e dati di apertura", () => {
    const summaries = buildSeasonSummaries({
      activeYear: 2027,
      history: [{ year: 2027, openedAt: "2027-01-02T10:00:00Z", openedBy: "u1", openedByName: "Segreteria" }, { year: 2026 }],
      memberships: MEMBERSHIPS,
      events: EVENTS,
      orders: ORDERS,
      campaigns: CAMPAIGNS,
    });
    expect(summaries.map((row) => row.year)).toEqual([2027, 2026, 2025, 2024]);
    expect(summaries[0]).toMatchObject({
      year: 2027,
      status: "attiva",
      members: 0,
      memberships: 0,
      events: 0,
      orders: 0,
      openedAt: "2027-01-02T10:00:00Z",
      openedByName: "Segreteria",
    });
    expect(summaries[1]).toMatchObject({
      year: 2026,
      status: "passata",
      members: 2,
      memberships: 3,
      events: 2,
      orders: 1,
    });
    expect(summaries[3]).toMatchObject({ year: 2024, status: "passata", memberships: 0, orders: 1 });
  });

  it("filtra in sola lettura tesseramenti, eventi, ordini e soci di una stagione", () => {
    expect(seasonMemberships(MEMBERSHIPS, 2026).map((row) => row.id)).toEqual(["ms1", "ms2", "ms3"]);
    expect(seasonMemberships(MEMBERSHIPS, 2025).map((row) => row.id)).toEqual(["ms4"]);
    expect(seasonEvents(EVENTS, 2026).map((row) => row.id)).toEqual(["e2", "e1"]);
    expect(seasonEvents(EVENTS, 2025).map((row) => row.id)).toEqual(["e3"]);
    expect(seasonOrders(ORDERS, CAMPAIGNS, 2026).map((row) => row.id)).toEqual(["o1"]);
    expect(seasonOrders(ORDERS, CAMPAIGNS, 2025).map((row) => row.id)).toEqual(["o2"]);
    expect(seasonOrders(ORDERS, CAMPAIGNS, 2024).map((row) => row.id)).toEqual(["o3"]);
    expect(seasonMembers(MEMBERS, MEMBERSHIPS, 2026).map((row) => row.id)).toEqual(["m1", "m2"]);
    expect(seasonMembers(MEMBERS, MEMBERSHIPS, 2025).map((row) => row.id)).toEqual(["m3"]);
    expect(seasonMemberships(MEMBERSHIPS, 0)).toEqual([]);
  });
});

describe("stagioni: tipi di tesseramento", () => {
  it("usa i tipi della stagione e ripiega sui tipi legacy senza duplicati", () => {
    const legacy = TYPES.filter((type) => !type.seasonYear);
    expect(membershipTypesForSeason(legacy, 2026).map((type) => type.id)).toEqual(["t1", "t2"]);
    expect(membershipTypesForSeason(TYPES, 2026).map((type) => type.id)).toEqual(["t1", "t2", "t3"]);
    expect(membershipTypesForSeason(TYPES, 2027).map((type) => type.id)).toEqual(["t1", "t2"]);
    const ownWithSameCode = [
      ...TYPES,
      { id: "t4", name: "Ordinario 2027", code: "ordinario", defaultFeeCents: 5500, seasonYear: 2027, sortOrder: 1 },
    ];
    expect(membershipTypesForSeason(ownWithSameCode, 2027).map((type) => type.id)).toEqual(["t4", "t2"]);
    expect(membershipTypesForSeason([], 2026)).toEqual([]);
  });

  it("pianifica la copia dei tipi dalla stagione precedente o dai legacy", () => {
    const fromLegacy = planSeasonTypeCopies({ types: TYPES.filter((type) => !type.seasonYear), fromYear: 2026, toYear: 2027 });
    expect(fromLegacy.copiedFromLegacy).toBe(true);
    expect(fromLegacy.copies.map((row) => ({ name: row.name, code: row.code, fee: row.defaultFeeCents, seasonYear: row.seasonYear, copiedFrom: row.copiedFromSeason }))).toEqual([
      { name: "Ordinario", code: "ordinario", fee: 5000, seasonYear: 2027, copiedFrom: 2026 },
      { name: "Under 23", code: "under-23", fee: 3000, seasonYear: 2027, copiedFrom: 2026 },
    ]);

    const fromOwn = planSeasonTypeCopies({ types: TYPES, fromYear: 2026, toYear: 2027 });
    expect(fromOwn.copiedFromLegacy).toBe(false);
    expect(fromOwn.copies).toHaveLength(3);
    expect(fromOwn.copies.map((row) => row.name)).toEqual(["Ordinario", "Under 23", "Sostenitore"]);

    const existing = [
      ...TYPES,
      { id: "t5", name: "Ordinario", code: "ordinario", defaultFeeCents: 9000, seasonYear: 2027 },
    ];
    const partial = planSeasonTypeCopies({ types: existing, fromYear: 2026, toYear: 2027 });
    expect(partial.copies.map((row) => row.code)).toEqual(["under-23", "sostenitore"]);
    expect(planSeasonTypeCopies({ types: TYPES, fromYear: 2027, toYear: 2027 }).copies).toEqual([]);
    expect(planSeasonTypeCopies({ types: TYPES, fromYear: 2026, toYear: 1999 }).copies).toEqual([]);
    expect(planSeasonTypeCopies({ types: [], fromYear: 2026, toYear: 2027 }).copies).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import {
  SEASON_CLOSE_CONFIRMATION,
  applySeasonClosure,
  seasonClosureSummary,
  validateSeasonCloseConfirmation,
} from "../src/lib/season-closure";
import { buildSeasonSummaries, normalizeSeasonSettings, seasonStatus, seasonStatusLabel } from "../src/lib/seasons";

const TODAY = "2026-06-01";

const MEMBERS = [
  { id: "m1", firstName: "Mario", lastName: "Rossi", status: "attivo" },
  { id: "m2", firstName: "Anna", lastName: "Bianchi", status: "attivo" },
  { id: "m3", firstName: "Luca", lastName: "Verdi", status: "in_attesa" },
  { id: "m4", firstName: "Sara", lastName: "Neri", status: "sospeso" },
];

const MEMBERSHIPS = [
  { id: "ms1", memberId: "m1", seasonYear: 2026, feeCents: 5000, paymentStatus: "pagato" },
  {
    id: "ms2",
    memberId: "m2",
    seasonYear: 2026,
    feeCents: 3000,
    paymentStatus: "da_pagare",
    installments: [
      { number: 1, amountCents: 1500, dueDate: "2026-01-15", paidOn: "2026-01-10" },
      { number: 2, amountCents: 1500, dueDate: "2026-02-15" },
    ],
  },
  { id: "ms3", memberId: "m3", seasonYear: 2026, feeCents: 3000, paymentStatus: "esente" },
  { id: "ms4", memberId: "m4", seasonYear: 2025, feeCents: 4000, paymentStatus: "pagato" },
];

const EVENTS = [
  { id: "e1", title: "Giro colline", startAt: "2026-05-10T07:00:00Z" },
  { id: "e2", title: "Gara 2025", startAt: "2025-06-01T08:00:00Z" },
  { id: "e3", title: "Evento vecchio", startAt: "2026-06-01T08:00:00Z", seasonYear: 2025 },
];

const CAMPAIGNS = [
  { id: "c1", name: "Maglie 2026", season: "2026" },
  { id: "c2", name: "Inverno", opensAt: "2025-11-01T09:00:00Z" },
];

const ORDERS = [
  { id: "o1", campaignId: "c1", submittedAt: "2026-04-01T10:00:00Z", totalCents: 4000 },
  { id: "o2", campaignId: "c2", submittedAt: "2025-12-01T10:00:00Z", totalCents: 3000 },
];

const REGISTRATIONS = [
  { id: "r1", eventId: "e1", memberId: "m1" },
  { id: "r2", eventId: "e2", memberId: "m1" },
];

const PAYMENTS = [
  { id: "p1", targetType: "membership", targetId: "ms1", amountCents: 5000, paidOn: "2026-02-01", method: "contanti" },
  { id: "p2", targetType: "membership", targetId: "ms2", amountCents: 1000, paidOn: "2026-03-01", method: "bonifico" },
  { id: "p3", targetType: "clothing_order", targetId: "o1", amountCents: 4000, paidOn: "2026-04-01", method: "pos" },
  { id: "p4", targetType: "event_registration", targetId: "r1", amountCents: 1500, paidOn: "2026-05-01", method: "contanti" },
  { id: "p5", targetType: "membership", targetId: "ms4", amountCents: 4500, paidOn: "2025-02-01", method: "contanti" },
  { id: "p6", targetType: "membership", targetId: "ms1", amountCents: 2000, paidOn: "" },
  { id: "p7", targetType: "membership", targetId: "ms1", amountCents: 3000, paidOn: "2026-06-01", seasonYear: 2027 },
];

describe("chiusura stagione: riepilogo", () => {
  it("calcola soci attivi, tesseramenti pagati/da pagare, incasso, eventi e ordini della stagione", () => {
    expect(
      seasonClosureSummary({
        year: 2026,
        members: MEMBERS,
        memberships: MEMBERSHIPS,
        payments: PAYMENTS,
        events: EVENTS,
        clothingOrders: ORDERS,
        orderCampaigns: CAMPAIGNS,
        eventRegistrations: REGISTRATIONS,
        today: TODAY,
      }),
    ).toEqual({
      membersActive: 2,
      membershipsPaid: 2,
      membershipsUnpaid: 1,
      collectedCents: 11500,
      events: 1,
      orders: 1,
    });
  });

  it("restituisce un riepilogo a zero per una stagione non valida", () => {
    const zeros = { membersActive: 0, membershipsPaid: 0, membershipsUnpaid: 0, collectedCents: 0, events: 0, orders: 0 };
    expect(seasonClosureSummary({ year: 1999, members: MEMBERS, memberships: MEMBERSHIPS })).toEqual(zeros);
    expect(seasonClosureSummary({ year: "abc", events: EVENTS })).toEqual(zeros);
    expect(seasonClosureSummary()).toEqual(zeros);
  });
});

describe("chiusura stagione: conferma digitata", () => {
  it("accetta CHIUDI senza distinzione di maiuscole e spazi", () => {
    expect(SEASON_CLOSE_CONFIRMATION).toBe("CHIUDI");
    expect(validateSeasonCloseConfirmation("CHIUDI")).toEqual({ ok: true });
    expect(validateSeasonCloseConfirmation(" chiudi ")).toEqual({ ok: true });
  });

  it("rifiuta una conferma vuota o diversa", () => {
    const empty = validateSeasonCloseConfirmation("");
    expect(empty.ok).toBe(false);
    if (empty.ok === false) expect(empty.error).toMatch(/CHIUDI/);
    const wrong = validateSeasonCloseConfirmation("SI");
    expect(wrong.ok).toBe(false);
    if (wrong.ok === false) expect(wrong.error).toMatch(/CHIUDI/);
  });
});

describe("chiusura stagione: archivio in settings/seasons", () => {
  it("salva data, autore e riepilogo immutabile nella stagione attiva", () => {
    const settings = {
      activeYear: 2026,
      seasons: [
        { year: 2026, openedAt: "2026-01-02T10:00:00Z", openedBy: "u1", openedByName: "Segreteria" },
        { year: 2025, openedAt: "2025-01-02T10:00:00Z", openedBy: "u1", openedByName: "Segreteria" },
      ],
    };
    const summary = {
      membersActive: 2,
      membershipsPaid: 2,
      membershipsUnpaid: 1,
      collectedCents: 11500,
      events: 1,
      orders: 1,
    };
    const result = applySeasonClosure({
      settings,
      year: 2026,
      summary,
      closedAt: "2026-12-28T10:00:00.000Z",
      closedBy: "u2",
      closedByName: "Presidente",
    });
    expect(result.ok).toBe(true);
    if (result.ok === false) return;
    expect(result.settings.activeYear).toBe(2026);
    const closed = result.settings.seasons.find((entry) => entry.year === 2026);
    expect(closed).toEqual({
      year: 2026,
      openedAt: "2026-01-02T10:00:00Z",
      openedBy: "u1",
      openedByName: "Segreteria",
      closedAt: "2026-12-28T10:00:00.000Z",
      closedBy: "u2",
      closedByName: "Presidente",
      closureSummary: summary,
    });
    const previous = result.settings.seasons.find((entry) => entry.year === 2025);
    expect(previous).toEqual({ year: 2025, openedAt: "2025-01-02T10:00:00Z", openedBy: "u1", openedByName: "Segreteria" });
  });

  it("rifiuta una seconda chiusura, stagioni non attive o non valide e data mancante", () => {
    const settings = {
      activeYear: 2026,
      seasons: [{ year: 2026, openedAt: "2026-01-02T10:00:00Z", openedBy: "u1", openedByName: "Segreteria" }],
    };
    const first = applySeasonClosure({
      settings,
      year: 2026,
      summary: { membersActive: 0, membershipsPaid: 0, membershipsUnpaid: 0, collectedCents: 0, events: 0, orders: 0 },
      closedAt: "2026-12-28T10:00:00.000Z",
      closedBy: "u2",
      closedByName: "Presidente",
    });
    expect(first.ok).toBe(true);
    if (first.ok) {
      const again = applySeasonClosure({
        settings: first.settings,
        year: 2026,
        closedAt: "2026-12-29T10:00:00.000Z",
      });
      expect(again.ok).toBe(false);
      if (again.ok === false) expect(again.error).toMatch(/già chiusa/);
    }
    const wrongSeason = applySeasonClosure({ settings, year: 2025, closedAt: "2026-12-28T10:00:00.000Z" });
    expect(wrongSeason.ok).toBe(false);
    if (wrongSeason.ok === false) expect(wrongSeason.error).toBe("Puoi chiudere solo la stagione attiva.");
    const invalidYear = applySeasonClosure({ settings, year: 1999, closedAt: "2026-12-28T10:00:00.000Z" });
    expect(invalidYear.ok).toBe(false);
    if (invalidYear.ok === false) expect(invalidYear.error).toBe("Stagione non valida.");
    const noDate = applySeasonClosure({ settings, year: 2026 });
    expect(noDate.ok).toBe(false);
    if (noDate.ok === false) expect(noDate.error).toBe("Data di chiusura mancante.");
  });

  it("conserva i campi di chiusura nella normalizzazione e in snake_case", () => {
    const normalized = normalizeSeasonSettings(
      {
        active_year: 2026,
        seasons: [
          {
            year: 2026,
            opened_at: "2026-01-02T10:00:00Z",
            opened_by: "u1",
            opened_by_name: "Segreteria",
            closed_at: "2026-12-28T10:00:00Z",
            closed_by: "u2",
            closed_by_name: "Presidente",
            closure_summary: {
              members_active: 2,
              memberships_paid: 2,
              memberships_unpaid: 1,
              collected_cents: 11500,
              events: 1,
              orders: 1,
            },
          },
        ],
      },
      2026,
    );
    expect(normalized.seasons[0]).toMatchObject({
      year: 2026,
      closedAt: "2026-12-28T10:00:00Z",
      closedBy: "u2",
      closedByName: "Presidente",
      closureSummary: {
        membersActive: 2,
        membershipsPaid: 2,
        membershipsUnpaid: 1,
        collectedCents: 11500,
        events: 1,
        orders: 1,
      },
    });
  });

  it("mostra la stagione chiusa nello stato e nell'archivio", () => {
    expect(seasonStatus(2026, 2026, true)).toBe("chiusa");
    expect(seasonStatus(2026, 2026)).toBe("attiva");
    expect(seasonStatusLabel("chiusa")).toBe("Chiusa");
    const closureSummary = {
      membersActive: 2,
      membershipsPaid: 2,
      membershipsUnpaid: 1,
      collectedCents: 11500,
      events: 1,
      orders: 1,
    };
    const summaries = buildSeasonSummaries({
      activeYear: 2026,
      history: [
        {
          year: 2026,
          openedAt: "2026-01-02T10:00:00Z",
          openedBy: "u1",
          openedByName: "Segreteria",
          closedAt: "2026-12-28T10:00:00Z",
          closedBy: "u2",
          closedByName: "Presidente",
          closureSummary,
        },
      ],
      memberships: MEMBERSHIPS,
      events: EVENTS,
      orders: ORDERS,
      campaigns: CAMPAIGNS,
    });
    expect(summaries[0]).toMatchObject({
      year: 2026,
      status: "chiusa",
      closedAt: "2026-12-28T10:00:00Z",
      closedBy: "u2",
      closedByName: "Presidente",
      closureSummary,
    });
  });
});

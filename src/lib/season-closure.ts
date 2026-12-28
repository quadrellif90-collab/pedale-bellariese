/**
 * Chiusura e archiviazione della stagione: funzioni pure per il riepilogo dei
 * dati di fine stagione, la conferma digitata e la scrittura della chiusura in
 * `settings/seasons` con un riepilogo immutabile. Nessun accesso a Firestore.
 */

import { buildPrimaNota } from "./accounting-export";
import { effectiveMembershipPaymentStatus } from "./membership-installments";
import {
  isValidSeasonYear,
  normalizeSeasonSettings,
  seasonEvents,
  seasonMemberships,
  seasonOrders,
  type SeasonClosureSummary,
  type SeasonSettings,
} from "./seasons";
import { todayInRome } from "./utils";

export const SEASON_CLOSE_CONFIRMATION = "CHIUDI";

export type SeasonClosureInput = {
  year?: any;
  members?: any[];
  memberships?: any[];
  payments?: any[];
  events?: any[];
  clothingOrders?: any[];
  orderCampaigns?: any[];
  eventRegistrations?: any[];
  today?: string;
};

export type ApplySeasonClosureInput = {
  settings?: SeasonSettings | any;
  year?: any;
  summary?: Partial<SeasonClosureSummary> | null;
  closedAt?: string;
  closedBy?: string;
  closedByName?: string;
};

export type ApplySeasonClosureResult = { ok: true; settings: SeasonSettings } | { ok: false; error: string };

function emptySummary(): SeasonClosureSummary {
  return { membersActive: 0, membershipsPaid: 0, membershipsUnpaid: 0, collectedCents: 0, events: 0, orders: 0 };
}

function sanitizeClosureSummary(raw: Partial<SeasonClosureSummary> | null | undefined): SeasonClosureSummary {
  const count = (value: any) => Math.max(0, Math.trunc(Number(value) || 0));
  return {
    membersActive: count(raw?.membersActive),
    membershipsPaid: count(raw?.membershipsPaid),
    membershipsUnpaid: count(raw?.membershipsUnpaid),
    collectedCents: count(raw?.collectedCents),
    events: count(raw?.events),
    orders: count(raw?.orders),
  };
}

/**
 * Riepilogo di fine stagione: soci attivi, tesseramenti pagati (inclusi gli
 * esenti) e da pagare, totale incassato dalla prima nota, eventi e ordini.
 */
export function seasonClosureSummary(input: SeasonClosureInput = {}): SeasonClosureSummary {
  if (!isValidSeasonYear(input?.year)) return emptySummary();
  const year = Math.trunc(Number(input.year));
  const today = String(input?.today || todayInRome());
  const members = input?.members || [];
  const memberships = input?.memberships || [];
  const events = input?.events || [];
  const orders = input?.clothingOrders || [];
  const campaigns = input?.orderCampaigns || [];

  const membersActive = members.filter((member) => String(member?.status || "").trim() === "attivo").length;
  const seasonMembershipRows = seasonMemberships(memberships, year);
  const membershipsPaid = seasonMembershipRows.filter((membership) =>
    ["pagato", "esente"].includes(effectiveMembershipPaymentStatus(membership, today)),
  ).length;
  const primaNota = buildPrimaNota({
    payments: input?.payments || [],
    members,
    memberships,
    clothingOrders: orders,
    orderCampaigns: campaigns,
    eventRegistrations: input?.eventRegistrations || [],
    events,
    filters: { season: String(year) },
    today,
  });
  return {
    membersActive,
    membershipsPaid,
    membershipsUnpaid: Math.max(0, seasonMembershipRows.length - membershipsPaid),
    collectedCents: primaNota.summary.totalGrossCents,
    events: seasonEvents(events, year).length,
    orders: seasonOrders(orders, campaigns, year).length,
  };
}

/** Verifica la conferma digitata per chiudere la stagione (confronto senza distinzione di maiuscole). */
export function validateSeasonCloseConfirmation(value: any): { ok: true } | { ok: false; error: string } {
  const normalized = String(value ?? "").trim().toUpperCase();
  if (normalized === SEASON_CLOSE_CONFIRMATION) return { ok: true };
  return { ok: false, error: `Scrivi ${SEASON_CLOSE_CONFIRMATION} per confermare la chiusura della stagione.` };
}

/**
 * Applica la chiusura alla stagione attiva: imposta data, autore e riepilogo
 * immutabile nella voce di `settings/seasons` e restituisce le impostazioni
 * normalizzate. Rifiuta stagioni non attive o già chiuse.
 */
export function applySeasonClosure(input: ApplySeasonClosureInput): ApplySeasonClosureResult {
  if (!isValidSeasonYear(input?.year)) return { ok: false, error: "Stagione non valida." };
  const year = Math.trunc(Number(input.year));
  const settings = normalizeSeasonSettings(input?.settings || {});
  if (settings.activeYear !== year) return { ok: false, error: "Puoi chiudere solo la stagione attiva." };
  const entry = settings.seasons.find((item) => item.year === year);
  if (entry?.closedAt) return { ok: false, error: `La stagione ${year} è già chiusa.` };
  const closedAt = String(input?.closedAt || "").trim();
  if (!closedAt) return { ok: false, error: "Data di chiusura mancante." };
  const closedBy = String(input?.closedBy || "").trim();
  const closedByName = String(input?.closedByName || "").trim();
  const closureSummary = sanitizeClosureSummary(input?.summary);
  const seasons = settings.seasons.map((item) =>
    item.year === year ? { ...item, closedAt, closedBy, closedByName, closureSummary } : item,
  );
  return { ok: true, settings: normalizeSeasonSettings({ activeYear: settings.activeYear, seasons }) };
}

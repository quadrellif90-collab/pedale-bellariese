/**
 * Rinnovo del tesseramento di un socio: funzione pura che compone i dati del
 * tesseramento della stagione successiva all'ultimo (tipo, federazione e
 * quota copiati; stato attiva, pagamento da pagare, validità dell'anno) e
 * segnala l'assenza di tesseramenti o un duplicato per la stagione scelta.
 * Nessun accesso a Firestore.
 */

import { todayInRome } from "./utils";

export type MembershipRenewalData = {
  memberId: string;
  seasonYear: number;
  membershipTypeId: string;
  membershipTypeName: string;
  federation: string;
  cardNumber: string;
  status: "attiva";
  issuedOn: string;
  validFrom: string;
  validUntil: string;
  feeCents: number;
  paymentStatus: "da_pagare";
  paidOn: string;
  paymentMethod: string;
  receiptNo: string;
  notes: string;
};

export type MembershipRenewalPlan = {
  status: "ok" | "duplicate" | "no_memberships";
  seasonYear: number;
  sourceSeasonYear: number;
  data: MembershipRenewalData | null;
  existing?: any;
};

export type MembershipRenewalInput = {
  memberId?: string;
  memberships?: any[];
  seasonYear?: number;
  today?: string;
};

function pickText(source: any, ...keys: string[]): string {
  for (const key of keys) {
    const value = source?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== "") return String(value).trim();
  }
  return "";
}

function seasonOf(membership: any): number {
  const value = Number(membership?.seasonYear);
  return Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
}

/** Tesseramento con la stagione più recente; null se il socio non ne ha. */
export function latestMembershipForRenewal(memberships: any[]): any | null {
  let latest: any = null;
  let latestSeason = 0;
  for (const membership of memberships || []) {
    if (!membership) continue;
    const season = seasonOf(membership);
    if (!latest || season > latestSeason) {
      latest = membership;
      latestSeason = season;
    }
  }
  return latest;
}

/** Compone il rinnovo del tesseramento per la stagione scelta o per quella successiva all'ultima. */
export function buildMembershipRenewal(input: MembershipRenewalInput = {}): MembershipRenewalPlan {
  const list = Array.isArray(input?.memberships) ? input.memberships.filter(Boolean) : [];
  const latest = latestMembershipForRenewal(list);
  if (!latest) {
    return { status: "no_memberships", seasonYear: 0, sourceSeasonYear: 0, data: null };
  }
  const sourceSeasonYear = seasonOf(latest);
  const requested = Number(input?.seasonYear);
  const seasonYear = Number.isInteger(requested) && requested > 0 ? requested : sourceSeasonYear + 1;
  const existing = list.find((membership) => seasonOf(membership) === seasonYear);
  if (existing) {
    return { status: "duplicate", seasonYear, sourceSeasonYear, data: null, existing };
  }
  const today = String(input?.today || todayInRome());
  const feeRaw = latest.feeCents ?? latest.fee_cents ?? 0;
  const feeCents = Math.max(0, Math.round(Number(feeRaw) || 0));
  const data: MembershipRenewalData = {
    memberId: String(input?.memberId || latest.memberId || "").trim(),
    seasonYear,
    membershipTypeId: pickText(latest, "membershipTypeId", "membership_type_id"),
    membershipTypeName: pickText(latest, "membershipTypeName", "membership_type_name") || "Ordinario",
    federation: pickText(latest, "federation"),
    cardNumber: "",
    status: "attiva",
    issuedOn: today,
    validFrom: `${seasonYear}-01-01`,
    validUntil: `${seasonYear}-12-31`,
    feeCents,
    paymentStatus: "da_pagare",
    paidOn: "",
    paymentMethod: "",
    receiptNo: "",
    notes: "",
  };
  return { status: "ok", seasonYear, sourceSeasonYear, data };
}

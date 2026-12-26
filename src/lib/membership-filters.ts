/**
 * Filtri dell'elenco tesseramenti: funzioni pure per stagione, tipo di
 * tesseramento e stato del pagamento. Le righe restano nell'ordine ricevuto.
 * Nessun accesso a Firestore.
 */

import { effectiveMembershipPaymentStatus } from "./membership-installments";

export const MEMBERSHIP_PAYMENT_STATUSES = [
  { value: "da_pagare", label: "Da pagare" },
  { value: "pagato", label: "Pagato" },
  { value: "parziale", label: "Parziale" },
  { value: "esente", label: "Esente" },
  { value: "rimborsato", label: "Rimborsato" },
] as const;

export type MembershipFilters = {
  season?: string;
  type?: string;
  payment?: string;
  stagione?: string;
  tipo?: string;
  pagamento?: string;
};

export type NormalizedMembershipFilters = {
  season: string;
  type: string;
  payment: string;
};

function cleanSeason(value: any): string {
  const raw = String(value ?? "").trim();
  return /^\d{4}$/.test(raw) ? raw : "";
}

function cleanPayment(value: any): string {
  const raw = String(value ?? "").trim().toLowerCase();
  return MEMBERSHIP_PAYMENT_STATUSES.some((status) => status.value === raw) ? raw : "";
}

/** Normalizza i filtri dei tesseramenti: stagione di quattro cifre, tipo e stato pagamento noti. */
export function normalizeMembershipFilters(input: Record<string, any> = {}): NormalizedMembershipFilters {
  return {
    season: cleanSeason(input.stagione ?? input.season),
    type: String(input.tipo ?? input.type ?? "").trim(),
    payment: cleanPayment(input.pagamento ?? input.payment),
  };
}

/** Vero se almeno un filtro dei tesseramenti è impostato. */
export function hasMembershipFilters(filters: MembershipFilters = {}): boolean {
  const normalized = normalizeMembershipFilters(filters as Record<string, any>);
  return Boolean(normalized.season || normalized.type || normalized.payment);
}

/** Applica i filtri dell'elenco tesseramenti alle righe caricate, conservandone l'ordine. */
export function filterMembershipsForList(memberships: any[], filters: MembershipFilters = {}): any[] {
  const normalized = normalizeMembershipFilters(filters as Record<string, any>);
  const typeNeedle = normalized.type.toLowerCase();
  return (memberships || []).filter((ms) => {
    if (!ms) return false;
    if (normalized.season && String(ms.seasonYear ?? "").trim() !== normalized.season) return false;
    if (typeNeedle) {
      const typeId = String(ms.membershipTypeId || "").trim().toLowerCase();
      const typeName = String(ms.membershipTypeName || "").trim().toLowerCase();
      if (typeId !== typeNeedle && typeName !== typeNeedle) return false;
    }
    if (normalized.payment) {
      const status = effectiveMembershipPaymentStatus(ms).trim().toLowerCase() || "da_pagare";
      if (status !== normalized.payment) return false;
    }
    return true;
  });
}

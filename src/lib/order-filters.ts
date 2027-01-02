/**
 * Filtri dell'elenco ordini vestiario: funzioni pure per campagna ordini e
 * stato dell'ordine (ordinato, pronto per il ritiro, consegnato, annullato).
 * Le righe restano nell'ordine ricevuto. Nessun accesso a database.
 */

import { orderStage } from "./domain";

export const ORDER_STATUS_OPTIONS = [
  { value: "bozza", label: "Bozza" },
  { value: "ordinato", label: "Ordinato" },
  { value: "pronto_ritiro", label: "Pronto per il ritiro" },
  { value: "consegnato", label: "Consegnato" },
  { value: "annullato", label: "Annullato" },
] as const;

export type OrderFilters = {
  campaign?: string;
  status?: string;
  campagna?: string;
  stato?: string;
};

export type NormalizedOrderFilters = {
  campaign: string;
  status: string;
};

function cleanStatus(value: any): string {
  const raw = String(value ?? "").trim().toLowerCase();
  return ORDER_STATUS_OPTIONS.some((status) => status.value === raw) ? raw : "";
}

/** Normalizza i filtri degli ordini: campagna senza spazi esterni e stato noto. */
export function normalizeOrderFilters(input: Record<string, any> = {}): NormalizedOrderFilters {
  return {
    campaign: String(input.campagna ?? input.campaign ?? "").trim(),
    status: cleanStatus(input.stato ?? input.status),
  };
}

/** Vero se almeno un filtro degli ordini è impostato. */
export function hasOrderFilters(filters: OrderFilters = {}): boolean {
  const normalized = normalizeOrderFilters(filters as Record<string, any>);
  return Boolean(normalized.campaign || normalized.status);
}

/** Applica i filtri dell'elenco ordini alle righe caricate, conservandone l'ordine. */
export function filterOrdersForList(orders: any[], filters: OrderFilters = {}): any[] {
  const normalized = normalizeOrderFilters(filters as Record<string, any>);
  return (orders || []).filter((order) => {
    if (!order) return false;
    if (normalized.campaign && String(order.campaignId || "").trim() !== normalized.campaign) return false;
    if (normalized.status && orderStage(order.status) !== normalized.status) return false;
    return true;
  });
}

/**
 * Filtri dell'elenco eventi del gestionale: funzioni pure per testo (titolo,
 * luogo, descrizione), tipo, stato e periodo (tutti, futuri, passati). Le righe
 * restano nell'ordine ricevuto. Nessun accesso a Firestore.
 */

import { asDate } from "./utils";

export const EVENT_TYPES = [
  { value: "uscita", label: "Uscita" },
  { value: "gara", label: "Gara" },
  { value: "evento", label: "Evento" },
  { value: "riunione", label: "Riunione" },
  { value: "altro", label: "Altro" },
] as const;

export const EVENT_STATUSES = [
  { value: "draft", label: "Bozza" },
  { value: "published", label: "Pubblicato" },
  { value: "cancelled", label: "Annullato" },
] as const;

export const EVENT_PERIODS = [
  { value: "", label: "Tutti" },
  { value: "futuri", label: "Futuri" },
  { value: "passati", label: "Passati" },
] as const;

export type EventFilters = {
  q?: string;
  type?: string;
  status?: string;
  period?: string;
  testo?: string;
  tipo?: string;
  stato?: string;
  periodo?: string;
};

export type NormalizedEventFilters = {
  q: string;
  type: string;
  status: string;
  period: string;
};

function cleanType(value: any): string {
  const raw = String(value ?? "").trim().toLowerCase();
  return EVENT_TYPES.some((type) => type.value === raw) ? raw : "";
}

function cleanStatus(value: any): string {
  const raw = String(value ?? "").trim().toLowerCase();
  return EVENT_STATUSES.some((status) => status.value === raw) ? raw : "";
}

function cleanPeriod(value: any): string {
  const raw = String(value ?? "").trim().toLowerCase();
  return raw === "futuri" || raw === "passati" ? raw : "";
}

/** Normalizza i filtri degli eventi: testo senza spazi esterni, tipo, stato e periodo noti. */
export function normalizeEventFilters(input: Record<string, any> = {}): NormalizedEventFilters {
  return {
    q: String(input.testo ?? input.q ?? "").trim(),
    type: cleanType(input.tipo ?? input.type),
    status: cleanStatus(input.stato ?? input.status),
    period: cleanPeriod(input.periodo ?? input.period),
  };
}

/** Vero se almeno un filtro degli eventi è impostato. */
export function hasEventFilters(filters: EventFilters = {}): boolean {
  const normalized = normalizeEventFilters(filters as Record<string, any>);
  return Boolean(normalized.q || normalized.type || normalized.status || normalized.period);
}

/** Applica i filtri dell'elenco eventi alle righe caricate, conservandone l'ordine. */
export function filterEventsForList(events: any[], filters: EventFilters = {}, now: any = new Date()): any[] {
  const normalized = normalizeEventFilters(filters as Record<string, any>);
  const needle = normalized.q.toLowerCase();
  const nowMs = asDate(now)?.getTime() ?? Date.now();
  return (events || []).filter((event) => {
    if (!event) return false;
    if (needle) {
      const fields = [event.title, event.locationName, event.description];
      if (!fields.some((field) => String(field ?? "").toLowerCase().includes(needle))) return false;
    }
    if (normalized.type) {
      const type = String(event.type || "evento").trim().toLowerCase() || "evento";
      if (type !== normalized.type) return false;
    }
    if (normalized.status) {
      const status = String(event.status || "draft").trim().toLowerCase() || "draft";
      if (status !== normalized.status) return false;
    }
    if (normalized.period) {
      const start = asDate(event.startAt);
      if (!start) return false;
      const isFuture = start.getTime() >= nowMs;
      if (normalized.period === "futuri" && !isFuture) return false;
      if (normalized.period === "passati" && isFuture) return false;
    }
    return true;
  });
}

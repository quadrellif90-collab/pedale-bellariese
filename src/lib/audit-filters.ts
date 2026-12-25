/**
 * Filtri del registro attività: funzioni pure per intervallo di date (dal/al,
 * giorni di calendario a Roma), azione e operatore. Le righe restano
 * nell'ordine ricevuto (dalla più recente). Nessun accesso a Firestore.
 */

import { asDate, todayInRome } from "./utils";

export type AuditFilters = {
  from?: string;
  to?: string;
  action?: string;
  actor?: string;
  dal?: string;
  al?: string;
  azione?: string;
  operatore?: string;
};

export type NormalizedAuditFilters = {
  from: string;
  to: string;
  action: string;
  actor: string;
};

function cleanDate(value: any): string {
  const raw = String(value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "";
  const dt = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toISOString().slice(0, 10) === raw ? raw : "";
}

/** Normalizza i filtri del registro: date valide YYYY-MM-DD e testi senza spazi esterni. */
export function normalizeAuditFilters(input: Record<string, any> = {}): NormalizedAuditFilters {
  return {
    from: cleanDate(input.dal ?? input.from),
    to: cleanDate(input.al ?? input.to),
    action: String(input.azione ?? input.action ?? "").trim(),
    actor: String(input.operatore ?? input.actor ?? "").trim(),
  };
}

/** Vero se almeno un filtro del registro è impostato. */
export function hasAuditFilters(filters: AuditFilters = {}): boolean {
  const normalized = normalizeAuditFilters(filters as Record<string, any>);
  return Boolean(normalized.from || normalized.to || normalized.action || normalized.actor);
}

function entryDay(entry: any): string {
  const dt = asDate(entry?.createdAt);
  if (!dt) return "";
  return todayInRome(dt);
}

/** Applica i filtri del registro alle righe caricate, conservandone l'ordine. */
export function filterAuditEntries(entries: any[], filters: AuditFilters = {}): any[] {
  const normalized = normalizeAuditFilters(filters as Record<string, any>);
  const actionNeedle = normalized.action.toLowerCase();
  const actorNeedle = normalized.actor.toLowerCase();
  return (entries || []).filter((entry) => {
    if (!entry) return false;
    if (normalized.from || normalized.to) {
      const day = entryDay(entry);
      if (!day) return false;
      if (normalized.from && day < normalized.from) return false;
      if (normalized.to && day > normalized.to) return false;
    }
    if (actionNeedle && !String(entry.action || "").toLowerCase().includes(actionNeedle)) return false;
    if (actorNeedle && !String(entry.actorName || "Sistema").toLowerCase().includes(actorNeedle)) return false;
    return true;
  });
}

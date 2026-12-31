/**
 * Rimborsi spese ai soci: normalizzazione dei campi, filtri per anno e stato,
 * totali, stato del rimborso e composizione della descrizione del movimento
 * collegato in `expenses`. Funzioni pure senza accesso a Firestore.
 */

import { EXPENSE_PAYMENT_METHODS } from "./expenses";

export const REIMBURSEMENT_STATUSES = [
  { value: "da_rimborsare", label: "Da rimborsare" },
  { value: "rimborsato", label: "Rimborsato" },
] as const;

export type ReimbursementStatus = (typeof REIMBURSEMENT_STATUSES)[number]["value"];

export type NormalizedReimbursement = {
  date: string;
  memberId: string;
  memberName: string;
  description: string;
  amountCents: number;
  method: string;
  notes: string;
  status: ReimbursementStatus;
};

export type ReimbursementFilters = {
  year?: string | number;
  status?: string;
  anno?: string | number;
  stato?: string;
};

export type NormalizedReimbursementFilters = {
  year: string;
  status: ReimbursementStatus | "";
};

export type ReimbursementSummary = {
  toPayCents: number;
  paidCents: number;
  toPayCount: number;
  paidCount: number;
  count: number;
};

function cleanText(...values: any[]): string {
  for (const value of values) {
    const text = String(value ?? "").trim().replace(/\s+/g, " ");
    if (text) return text;
  }
  return "";
}

function cleanMultiline(...values: any[]): string {
  for (const value of values) {
    const text = String(value ?? "").trim();
    if (text) return text;
  }
  return "";
}

function cleanYear(value: any): string {
  const raw = String(value ?? "").trim();
  if (!/^\d{4}$/.test(raw)) return "";
  const year = Number(raw);
  return year >= 2000 && year <= 2100 ? raw : "";
}

function cleanDate(value: any): string {
  const raw = String(value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "";
  const dt = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toISOString().slice(0, 10) === raw ? raw : "";
}

function cleanMethod(value: any): string {
  const raw = String(value ?? "").trim().toLowerCase();
  return (EXPENSE_PAYMENT_METHODS as readonly string[]).includes(raw) ? raw : "";
}

/** Normalizza lo stato del rimborso (accetta anche testo con spazi o maiuscole). */
export function normalizeReimbursementStatus(value: any): ReimbursementStatus | "" {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw) return "";
  const key = raw.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (["da_rimborsare", "da_rimborsarsi", "pending", "non_rimborsato"].includes(key)) return "da_rimborsare";
  if (["rimborsato", "rimborsata", "rimborsati", "pagato", "paid"].includes(key)) return "rimborsato";
  return "";
}

/** Etichetta leggibile dello stato del rimborso. */
export function reimbursementStatusLabel(value: any): string {
  const status = normalizeReimbursementStatus(value);
  if (!status) return "Da rimborsare";
  return REIMBURSEMENT_STATUSES.find((item) => item.value === status)?.label || "Da rimborsare";
}

/**
 * Normalizza un rimborso accettando campi camelCase o snake_case: date
 * `YYYY-MM-DD`, importo in centesimi non negativo, metodo tra quelli delle
 * spese, stato `da_rimborsare` o `rimborsato`. Un rimborso con `expenseId`
 * già collegato è considerato rimborsato.
 */
export function normalizeReimbursement(input: any = {}): NormalizedReimbursement {
  const source = input && typeof input === "object" ? input : {};
  const amountValue = Number(source.amountCents ?? source.amount_cents ?? 0);
  const amountCents = Number.isFinite(amountValue) ? Math.max(0, Math.round(amountValue)) : 0;
  const expenseId = cleanText(source.expenseId, source.expense_id);
  const status = expenseId ? "rimborsato" : normalizeReimbursementStatus(source.status ?? source.stato) || "da_rimborsare";
  return {
    date: cleanDate(source.date ?? source.data),
    memberId: cleanText(source.memberId, source.member_id),
    memberName: cleanText(source.memberName, source.member_name),
    description: cleanText(source.description, source.causale, source.reason),
    amountCents,
    method: cleanMethod(source.method ?? source.metodo) || "altro",
    notes: cleanMultiline(source.notes, source.note),
    status,
  };
}

/** Descrizione del movimento in `expenses` creato dal rimborso: «Rimborso a <socio>: <causale>». */
export function buildReimbursementExpenseDescription(memberName: any, description: any): string {
  const who = cleanText(memberName) || "socio";
  const reason = cleanText(description);
  return reason ? `Rimborso a ${who}: ${reason}` : `Rimborso a ${who}`;
}

/** Vero se il rimborso è già stato segnato come rimborsato o ha una spesa collegata. */
export function isReimbursementPaid(value: any): boolean {
  return normalizeReimbursement(value).status === "rimborsato";
}

/** Anno di un rimborso dalla data `YYYY-MM-DD`, vuoto se non valida. */
export function reimbursementYear(value: any): string {
  const day = normalizeReimbursement(value).date;
  return day ? cleanYear(day.slice(0, 4)) : "";
}

/** Anni disponibili nel filtro: anno corrente, anno selezionato e anni con rimborsi. */
export function availableReimbursementYears(
  reimbursements: any[] = [],
  currentYear: any = "",
  selectedYear: any = "",
): string[] {
  const years = new Set<string>();
  const current = cleanYear(currentYear);
  if (current) years.add(current);
  const selected = cleanYear(selectedYear);
  if (selected) years.add(selected);
  for (const reimbursement of reimbursements || []) {
    const year = reimbursementYear(reimbursement);
    if (year) years.add(year);
  }
  return [...years].sort((a, b) => Number(b) - Number(a));
}

/** Normalizza i filtri dei rimborsi: anno `AAAA` e stato noto, senza spazi esterni. */
export function normalizeReimbursementFilters(input: ReimbursementFilters = {}): NormalizedReimbursementFilters {
  return {
    year: cleanYear(input.anno ?? input.year),
    status: normalizeReimbursementStatus(input.stato ?? input.status),
  };
}

/** Vero se almeno un filtro dei rimborsi è impostato. */
export function hasReimbursementFilters(filters: ReimbursementFilters = {}): boolean {
  const normalized = normalizeReimbursementFilters(filters);
  return Boolean(normalized.year || normalized.status);
}

/** Applica i filtri per anno e stato e ordina i rimborsi dal più recente. */
export function filterReimbursementsForList(reimbursements: any[] = [], filters: ReimbursementFilters = {}): any[] {
  const normalized = normalizeReimbursementFilters(filters);
  return (reimbursements || [])
    .filter((reimbursement) => {
      if (!reimbursement) return false;
      const row = normalizeReimbursement(reimbursement);
      if (normalized.year && reimbursementYear(row) !== normalized.year) return false;
      if (normalized.status && row.status !== normalized.status) return false;
      return true;
    })
    .sort(
      (a, b) =>
        String(b.date || "").localeCompare(String(a.date || "")) ||
        String(b.createdAt || "").localeCompare(String(a.createdAt || "")) ||
        String(a.id || "").localeCompare(String(b.id || "")),
    );
}

/** Totali dei rimborsi: da rimborsare, rimborsato, numero di rimborsi e conteggi per stato. */
export function summarizeReimbursements(reimbursements: any[] = []): ReimbursementSummary {
  let toPayCents = 0;
  let paidCents = 0;
  let toPayCount = 0;
  let paidCount = 0;
  let count = 0;
  for (const reimbursement of reimbursements || []) {
    if (!reimbursement) continue;
    const row = normalizeReimbursement(reimbursement);
    count += 1;
    if (row.status === "rimborsato") {
      paidCents += row.amountCents;
      paidCount += 1;
    } else {
      toPayCents += row.amountCents;
      toPayCount += 1;
    }
  }
  return { toPayCents, paidCents, toPayCount, paidCount, count };
}

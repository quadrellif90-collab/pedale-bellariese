/**
 * Riepilogo incassi per mese e metodo: funzioni pure di aggregazione sui
 * pagamenti registrati, senza accesso a Firestore né nuove collezioni.
 * La pagina /gestione/pagamenti/riepilogo e l'export CSV/XLSX usano gli
 * stessi dati, filtrati per anno.
 */

import type { ExportColumn, ExportRow } from "./exports";
import { paymentMethodLabel } from "./payment-receipt";
import { todayInRome } from "./utils";

export const PAYMENT_SUMMARY_MONTHS = [
  "Gennaio",
  "Febbraio",
  "Marzo",
  "Aprile",
  "Maggio",
  "Giugno",
  "Luglio",
  "Agosto",
  "Settembre",
  "Ottobre",
  "Novembre",
  "Dicembre",
] as const;

export type PaymentSummaryMonth = {
  month: number;
  monthLabel: string;
  quotaCents: number;
  clothingCents: number;
  eventCents: number;
  totalCents: number;
  count: number;
  /** Larghezza della barra in percentuale (0–100), proporzionale al mese con l'incasso più alto. */
  barPercent: number;
};

export type PaymentSummaryMethod = {
  method: string;
  label: string;
  count: number;
  totalCents: number;
};

export type PaymentSummary = {
  year: string;
  totalCents: number;
  paymentCount: number;
  averageCents: number;
  months: PaymentSummaryMonth[];
  methods: PaymentSummaryMethod[];
};

export type PaymentSummaryInput = {
  payments?: any[];
  year?: string | number;
  today?: string;
};

function isYear(value: any): boolean {
  return /^\d{4}$/.test(String(value || ""));
}

/** Anni disponibili nel selettore: anno corrente, anno richiesto e anni con pagamenti. */
export function availablePaymentYears(payments: any[], currentYear = todayInRome().slice(0, 4), requestedYear = ""): string[] {
  const years = new Set<string>([String(currentYear)]);
  const requested = String(requestedYear || "");
  if (isYear(requested)) years.add(requested);
  for (const payment of payments || []) {
    const year = String(payment?.paidOn || "").slice(0, 4);
    if (isYear(year)) years.add(year);
  }
  return [...years].sort().reverse();
}

function methodKey(value: any): string {
  const raw = String(value || "").trim().toLowerCase();
  return raw || "non_indicato";
}

function summaryMethodLabel(key: string): string {
  return key === "non_indicato" ? "Non indicato" : paymentMethodLabel(key);
}

/** Compone il riepilogo dell'anno scelto: dodici mesi, totali, media e metodi di pagamento. */
export function buildPaymentSummary(input: PaymentSummaryInput = {}): PaymentSummary {
  const today = String(input?.today || todayInRome());
  const year = isYear(input?.year) ? String(input.year) : today.slice(0, 4);
  const months: PaymentSummaryMonth[] = PAYMENT_SUMMARY_MONTHS.map((monthLabel, index) => ({
    month: index + 1,
    monthLabel,
    quotaCents: 0,
    clothingCents: 0,
    eventCents: 0,
    totalCents: 0,
    count: 0,
    barPercent: 0,
  }));
  const methodTotals = new Map<string, { count: number; totalCents: number }>();

  for (const payment of input?.payments || []) {
    if (!payment) continue;
    const paidOn = String(payment.paidOn || "");
    if (paidOn.slice(0, 4) !== year) continue;
    const monthIndex = Number(paidOn.slice(5, 7)) - 1;
    if (!Number.isInteger(monthIndex) || monthIndex < 0 || monthIndex > 11) continue;
    const rawAmount = Number(payment.amountCents);
    const amountCents = Number.isFinite(rawAmount) ? Math.round(rawAmount) : 0;
    const month = months[monthIndex];
    month.totalCents += amountCents;
    month.count += 1;
    const targetType = String(payment.targetType || "");
    if (targetType === "membership") month.quotaCents += amountCents;
    else if (targetType === "clothing_order") month.clothingCents += amountCents;
    else if (targetType === "event_registration") month.eventCents += amountCents;
    const key = methodKey(payment.method);
    const entry = methodTotals.get(key) || { count: 0, totalCents: 0 };
    entry.count += 1;
    entry.totalCents += amountCents;
    methodTotals.set(key, entry);
  }

  const totalCents = months.reduce((sum, month) => sum + month.totalCents, 0);
  const paymentCount = months.reduce((sum, month) => sum + month.count, 0);
  const maxMonthCents = months.reduce((max, month) => Math.max(max, month.totalCents), 0);
  for (const month of months) {
    month.barPercent =
      maxMonthCents > 0 && month.totalCents > 0 ? Math.max(1, Math.round((month.totalCents / maxMonthCents) * 100)) : 0;
  }
  const methods: PaymentSummaryMethod[] = [...methodTotals.entries()]
    .map(([method, entry]) => ({
      method,
      label: summaryMethodLabel(method),
      count: entry.count,
      totalCents: entry.totalCents,
    }))
    .sort((a, b) => b.totalCents - a.totalCents || b.count - a.count || a.label.localeCompare(b.label, "it"));

  return {
    year,
    totalCents,
    paymentCount,
    averageCents: paymentCount > 0 ? Math.round(totalCents / paymentCount) : 0,
    months,
    methods,
  };
}

export const PAYMENT_SUMMARY_COLUMNS: ExportColumn[] = [
  { header: "Mese", key: "month", width: 14 },
  { header: "Quota", key: "quota", width: 14, money: true },
  { header: "Vestiario", key: "clothing", width: 14, money: true },
  { header: "Eventi", key: "events", width: 14, money: true },
  { header: "Totale", key: "total", width: 14, money: true },
];

/** Righe dell'export riepilogo: i dodici mesi dell'anno scelto, con gli importi in euro. */
export function buildPaymentSummaryExportRows(summary: PaymentSummary): ExportRow[] {
  return (summary?.months || []).map((month) => ({
    month: month.monthLabel,
    quota: month.quotaCents / 100,
    clothing: month.clothingCents / 100,
    events: month.eventCents / 100,
    total: month.totalCents / 100,
  }));
}

/**
 * Bilancio annuale del club: funzioni pure che aggregano per mese gli incassi
 * della prima nota e le spese registrate, calcolano saldo, totali per
 * categoria e confronto con l'anno precedente. Il periodo «Dal mese»/«Al
 * mese» limita totali, categorie, mesi e confronto. Nessun accesso a Firestore.
 */

import {
  monthInBalancePeriod,
  normalizeBalancePeriod,
  type BalancePeriod,
} from "./annual-balance-period";
import { summarizeExpenses, type ExpenseCategoryTotal } from "./expenses";
import { PAYMENT_SUMMARY_MONTHS } from "./payment-summary";
import { todayInRome } from "./utils";

export type AnnualBalanceMonth = {
  month: number;
  monthLabel: string;
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
  /** Larghezza della barra (0–100), proporzionale al mese con più movimenti (incassi + spese). */
  barPercent: number;
};

export type AnnualBalancePrevious = {
  year: string;
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
};

export type AnnualBalanceComparison = {
  incomeDeltaCents: number;
  expenseDeltaCents: number;
  balanceDeltaCents: number;
  incomeDeltaPercent: number | null;
  expenseDeltaPercent: number | null;
  balanceDeltaPercent: number | null;
};

export type AnnualBalance = {
  year: string;
  previousYear: string;
  period: BalancePeriod;
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
  months: AnnualBalanceMonth[];
  expenseCategories: ExpenseCategoryTotal[];
  previous: AnnualBalancePrevious;
  comparison: AnnualBalanceComparison;
};

export type AnnualBalanceInput = {
  year?: any;
  primaNotaRows?: any[];
  expenses?: any[];
  today?: string;
  fromMonth?: any;
  toMonth?: any;
};

function cleanYear(value: any): string {
  const raw = String(value ?? "").trim();
  if (!/^\d{4}$/.test(raw)) return "";
  const year = Number(raw);
  return year >= 2000 && year <= 2100 ? raw : "";
}

function rowAmountCents(row: any): number {
  const value = Number(row?.grossCents ?? row?.amountCents ?? row?.amount_cents ?? 0);
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

function expenseAmountCents(expense: any): number {
  const value = Number(expense?.amountCents ?? expense?.amount_cents ?? 0);
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

function monthIndex(value: any): number {
  const raw = String(value ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return -1;
  const month = Number(raw.slice(5, 7));
  return Number.isInteger(month) && month >= 1 && month <= 12 ? month - 1 : -1;
}

function expensesForYear(expenses: any[] = [], year: string): any[] {
  return (expenses || []).filter((expense) => String(expense?.date ?? "").trim().slice(0, 4) === year);
}

/** Anni disponibili nel selettore: anno corrente, anno richiesto, anni con incassi o spese. */
export function availableBalanceYears(
  primaNotaRows: any[] = [],
  expenses: any[] = [],
  currentYear: any = "",
  requestedYear: any = "",
): string[] {
  const years = new Set<string>();
  const current = cleanYear(currentYear);
  if (current) years.add(current);
  const requested = cleanYear(requestedYear);
  if (requested) years.add(requested);
  for (const row of primaNotaRows || []) {
    const year = cleanYear(String(row?.date ?? "").trim().slice(0, 4));
    if (year) years.add(year);
  }
  for (const expense of expenses || []) {
    const year = cleanYear(String(expense?.date ?? "").trim().slice(0, 4));
    if (year) years.add(year);
  }
  return [...years].sort((a, b) => Number(b) - Number(a));
}

function deltaPercent(deltaCents: number, previousCents: number): number | null {
  if (!Number.isFinite(deltaCents) || !Number.isFinite(previousCents) || previousCents === 0) return null;
  return Math.round((deltaCents / Math.abs(previousCents)) * 100);
}

/**
 * Costruisce il bilancio dell'anno scelto: incassi dalla prima nota, spese
 * registrate, saldo per mese, spese per categoria e confronto con l'anno
 * precedente, limitati ai mesi del periodo scelto (predefinito gennaio–dicembre).
 */
export function buildAnnualBalance(input: AnnualBalanceInput = {}): AnnualBalance {
  const fallbackYear = String(input?.today || todayInRome()).slice(0, 4);
  const year = cleanYear(input?.year) || cleanYear(fallbackYear) || String(new Date().getUTCFullYear());
  const previousYear = String(Number(year) - 1);
  const period = normalizeBalancePeriod(input?.fromMonth, input?.toMonth);
  const rows = input?.primaNotaRows || [];
  const expenses = input?.expenses || [];

  const allMonths: AnnualBalanceMonth[] = PAYMENT_SUMMARY_MONTHS.map((monthLabel, index) => ({
    month: index + 1,
    monthLabel,
    incomeCents: 0,
    expenseCents: 0,
    balanceCents: 0,
    barPercent: 0,
  }));
  const months = allMonths.filter((month) => monthInBalancePeriod(month.month, period.fromMonth, period.toMonth));

  let previousIncomeCents = 0;
  for (const row of rows) {
    if (!row) continue;
    const date = String(row.date ?? "").trim().slice(0, 10);
    const rowYear = date.slice(0, 4);
    const amount = rowAmountCents(row);
    if (rowYear !== previousYear && rowYear !== year) continue;
    const index = monthIndex(date);
    if (index < 0) continue;
    const monthNumber = index + 1;
    if (!monthInBalancePeriod(monthNumber, period.fromMonth, period.toMonth)) continue;
    if (rowYear === previousYear) {
      previousIncomeCents += amount;
      continue;
    }
    allMonths[index].incomeCents += amount;
  }

  const currentYearExpenses = expensesForYear(expenses, year);
  const previousYearExpenses = expensesForYear(expenses, previousYear);
  for (const expense of currentYearExpenses) {
    const index = monthIndex(expense?.date);
    if (index < 0 || !monthInBalancePeriod(index + 1, period.fromMonth, period.toMonth)) continue;
    allMonths[index].expenseCents += expenseAmountCents(expense);
  }
  const inPeriod = (expense: any): boolean => {
    const index = monthIndex(expense?.date);
    return index >= 0 && monthInBalancePeriod(index + 1, period.fromMonth, period.toMonth);
  };
  const currentExpenses = currentYearExpenses.filter(inPeriod);
  const previousExpenses = previousYearExpenses.filter(inPeriod);

  const maxActivity = months.reduce((max, month) => Math.max(max, month.incomeCents + month.expenseCents), 0);
  for (const month of months) {
    month.balanceCents = month.incomeCents - month.expenseCents;
    const activity = month.incomeCents + month.expenseCents;
    month.barPercent =
      maxActivity > 0 && activity > 0 ? Math.min(100, Math.max(1, Math.round((activity / maxActivity) * 100))) : 0;
  }

  const currentSummary = summarizeExpenses(currentExpenses);
  const previousSummary = summarizeExpenses(previousExpenses);
  const incomeCents = months.reduce((sum, month) => sum + month.incomeCents, 0);
  const expenseCents = months.reduce((sum, month) => sum + month.expenseCents, 0);
  const balanceCents = incomeCents - expenseCents;
  const previous: AnnualBalancePrevious = {
    year: previousYear,
    incomeCents: previousIncomeCents,
    expenseCents: previousSummary.totalCents,
    balanceCents: previousIncomeCents - previousSummary.totalCents,
  };
  const incomeDeltaCents = incomeCents - previous.incomeCents;
  const expenseDeltaCents = expenseCents - previous.expenseCents;
  const balanceDeltaCents = balanceCents - previous.balanceCents;
  return {
    year,
    previousYear,
    period,
    incomeCents,
    expenseCents,
    balanceCents,
    months,
    expenseCategories: currentSummary.byCategory,
    previous,
    comparison: {
      incomeDeltaCents,
      expenseDeltaCents,
      balanceDeltaCents,
      incomeDeltaPercent: deltaPercent(incomeDeltaCents, previous.incomeCents),
      expenseDeltaPercent: deltaPercent(expenseDeltaCents, previous.expenseCents),
      balanceDeltaPercent: deltaPercent(balanceDeltaCents, previous.balanceCents),
    },
  };
}

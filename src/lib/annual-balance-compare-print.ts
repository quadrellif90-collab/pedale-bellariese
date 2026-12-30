/**
 * Stampa del confronto tra due anni del bilancio: funzione pura che compone
 * titolo, riepilogo affiancato con differenze in euro e percentuale, spese per
 * categoria e variazioni mensili per il foglio A4 in bianco e nero. Nessun
 * accesso a Firestore, coperta dai test unitari.
 */

import type { AnnualBalanceYearsComparison } from "./annual-balance-compare";
import { ANNUAL_BALANCE_PRINT_NOTE } from "./annual-balance-print";
import { euro } from "./utils";

const DEFAULT_CLUB_NAME = "Pedale Bellariese";

export type AnnualBalanceComparePrintSummaryRow = {
  item: string;
  compare: string;
  selected: string;
  delta: string;
  percent: string;
  negativeCompare: boolean;
  negativeSelected: boolean;
};

export type AnnualBalanceComparePrintCategoryRow = {
  category: string;
  label: string;
  compare: string;
  selected: string;
  delta: string;
  percent: string;
};

export type AnnualBalanceComparePrintMonthRow = {
  month: string;
  compareIncome: string;
  selectedIncome: string;
  incomeDelta: string;
  compareExpense: string;
  selectedExpense: string;
  expenseDelta: string;
  compareBalance: string;
  selectedBalance: string;
  balanceDelta: string;
  negativeCompareBalance: boolean;
  negativeSelectedBalance: boolean;
};

export type AnnualBalanceComparePrint = {
  clubName: string;
  year: string;
  compareYear: string;
  title: string;
  summary: AnnualBalanceComparePrintSummaryRow[];
  categories: AnnualBalanceComparePrintCategoryRow[];
  months: AnnualBalanceComparePrintMonthRow[];
  note: string;
};

function signedEuro(cents: number): string {
  const value = Number(cents || 0);
  return `${value > 0 ? "+" : ""}${euro(value)}`;
}

function signedPercent(value: number | null): string {
  if (value === null || value === undefined) return "—";
  return `${value > 0 ? "+" : ""}${value}%`;
}

/**
 * Compone i dati del foglio di stampa del confronto tra due anni: intestazione,
 * riepilogo affiancato con differenze, categorie di spesa e variazioni mensili.
 */
export function buildAnnualBalanceComparePrint(input: {
  comparison: AnnualBalanceYearsComparison;
  clubName?: string;
}): AnnualBalanceComparePrint {
  const comparison = input.comparison;
  const clubName = String(input?.clubName ?? "").trim() || DEFAULT_CLUB_NAME;
  return {
    clubName,
    year: comparison.year,
    compareYear: comparison.compareYear,
    title: `Confronto bilancio – anni ${comparison.compareYear} e ${comparison.year}`,
    summary: (comparison.metrics || []).map((metric) => ({
      item: metric.label,
      compare: euro(metric.compareCents),
      selected: euro(metric.selectedCents),
      delta: signedEuro(metric.deltaCents),
      percent: signedPercent(metric.deltaPercent),
      negativeCompare: Number(metric.compareCents || 0) < 0,
      negativeSelected: Number(metric.selectedCents || 0) < 0,
    })),
    categories: (comparison.categories || []).map((row) => ({
      category: row.category,
      label: row.label,
      compare: euro(row.compareCents),
      selected: euro(row.selectedCents),
      delta: signedEuro(row.deltaCents),
      percent: signedPercent(row.deltaPercent),
    })),
    months: (comparison.months || []).map((month) => ({
      month: month.monthLabel,
      compareIncome: euro(month.compareIncomeCents),
      selectedIncome: euro(month.selectedIncomeCents),
      incomeDelta: signedEuro(month.incomeDeltaCents),
      compareExpense: euro(month.compareExpenseCents),
      selectedExpense: euro(month.selectedExpenseCents),
      expenseDelta: signedEuro(month.expenseDeltaCents),
      compareBalance: euro(month.compareBalanceCents),
      selectedBalance: euro(month.selectedBalanceCents),
      balanceDelta: signedEuro(month.balanceDeltaCents),
      negativeCompareBalance: Number(month.compareBalanceCents || 0) < 0,
      negativeSelectedBalance: Number(month.selectedBalanceCents || 0) < 0,
    })),
    note: ANNUAL_BALANCE_PRINT_NOTE,
  };
}

/**
 * Confronto tra due anni del bilancio del club: riusa `buildAnnualBalance` per
 * i due anni scelti e calcola differenze in euro e percentuale, totali delle
 * spese per categoria affiancati e variazioni mese per mese, limitati al
 * periodo «Dal mese»/«Al mese» scelto. Funzioni pure senza accesso a Firestore.
 */

import { buildAnnualBalance } from "./annual-balance";
import type { BalancePeriod } from "./annual-balance-period";
import type { ExpenseCategory } from "./expenses";

export type BalanceCompareYearSummary = {
  year: string;
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
};

export type BalanceCompareMetric = {
  key: "income" | "expense" | "balance";
  label: string;
  compareCents: number;
  selectedCents: number;
  deltaCents: number;
  deltaPercent: number | null;
};

export type BalanceCompareCategory = {
  category: ExpenseCategory;
  label: string;
  compareCents: number;
  selectedCents: number;
  deltaCents: number;
  deltaPercent: number | null;
};

export type BalanceCompareMonth = {
  month: number;
  monthLabel: string;
  compareIncomeCents: number;
  selectedIncomeCents: number;
  incomeDeltaCents: number;
  compareExpenseCents: number;
  selectedExpenseCents: number;
  expenseDeltaCents: number;
  compareBalanceCents: number;
  selectedBalanceCents: number;
  balanceDeltaCents: number;
};

export type AnnualBalanceYearsComparison = {
  year: string;
  compareYear: string;
  period: BalancePeriod;
  selected: BalanceCompareYearSummary;
  compare: BalanceCompareYearSummary;
  metrics: BalanceCompareMetric[];
  categories: BalanceCompareCategory[];
  months: BalanceCompareMonth[];
};

export type AnnualBalanceCompareInput = {
  year?: any;
  compareYear?: any;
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

function deltaPercent(deltaCents: number, compareCents: number): number | null {
  if (!Number.isFinite(deltaCents) || !Number.isFinite(compareCents) || compareCents === 0) return null;
  return Math.round((deltaCents / Math.abs(compareCents)) * 100);
}

function metric(
  key: BalanceCompareMetric["key"],
  label: string,
  compareCents: number,
  selectedCents: number,
): BalanceCompareMetric {
  const deltaCents = selectedCents - compareCents;
  return {
    key,
    label,
    compareCents,
    selectedCents,
    deltaCents,
    deltaPercent: deltaPercent(deltaCents, compareCents),
  };
}

/**
 * Calcola il confronto tra l'anno scelto e l'anno da confrontare (predefinito
 * l'anno precedente a quello scelto): riepilogo affiancato, differenze in euro
 * e percentuale, categorie di spesa e variazioni mese per mese, limitati al
 * periodo scelto.
 */
export function buildAnnualBalanceComparison(input: AnnualBalanceCompareInput = {}): AnnualBalanceYearsComparison {
  const selectedBalance = buildAnnualBalance({
    year: input?.year,
    primaNotaRows: input?.primaNotaRows,
    expenses: input?.expenses,
    today: input?.today,
    fromMonth: input?.fromMonth,
    toMonth: input?.toMonth,
  });
  const requestedCompare = cleanYear(input?.compareYear);
  const fallbackCompare = selectedBalance.previousYear;
  const wantedCompare =
    requestedCompare && requestedCompare !== selectedBalance.year ? requestedCompare : fallbackCompare;
  const compareBalance = buildAnnualBalance({
    year: wantedCompare,
    primaNotaRows: input?.primaNotaRows,
    expenses: input?.expenses,
    today: input?.today,
    fromMonth: input?.fromMonth,
    toMonth: input?.toMonth,
  });
  const period = selectedBalance.period;

  const selected: BalanceCompareYearSummary = {
    year: selectedBalance.year,
    incomeCents: selectedBalance.incomeCents,
    expenseCents: selectedBalance.expenseCents,
    balanceCents: selectedBalance.balanceCents,
  };
  const compare: BalanceCompareYearSummary = {
    year: compareBalance.year,
    incomeCents: compareBalance.incomeCents,
    expenseCents: compareBalance.expenseCents,
    balanceCents: compareBalance.balanceCents,
  };
  const metrics: BalanceCompareMetric[] = [
    metric("income", "Incassato", compare.incomeCents, selected.incomeCents),
    metric("expense", "Spese", compare.expenseCents, selected.expenseCents),
    metric("balance", "Saldo", compare.balanceCents, selected.balanceCents),
  ];

  const categoryTotals = new Map<ExpenseCategory, { label: string; compareCents: number; selectedCents: number }>();
  for (const row of compareBalance.expenseCategories) {
    categoryTotals.set(row.category, {
      label: row.label,
      compareCents: row.totalCents,
      selectedCents: 0,
    });
  }
  for (const row of selectedBalance.expenseCategories) {
    const existing = categoryTotals.get(row.category);
    if (existing) {
      existing.selectedCents = row.totalCents;
      existing.label = existing.label || row.label;
    } else {
      categoryTotals.set(row.category, {
        label: row.label,
        compareCents: 0,
        selectedCents: row.totalCents,
      });
    }
  }
  const categories: BalanceCompareCategory[] = [...categoryTotals.entries()]
    .map(([category, values]) => {
      const deltaCents = values.selectedCents - values.compareCents;
      return {
        category,
        label: values.label,
        compareCents: values.compareCents,
        selectedCents: values.selectedCents,
        deltaCents,
        deltaPercent: deltaPercent(deltaCents, values.compareCents),
      };
    })
    .sort(
      (a, b) =>
        Math.max(b.selectedCents, b.compareCents) - Math.max(a.selectedCents, a.compareCents) ||
        a.label.localeCompare(b.label, "it"),
    );

  const months: BalanceCompareMonth[] = selectedBalance.months.map((selectedMonth) => {
    const compareMonth = compareBalance.months.find((item) => item.month === selectedMonth.month) || {
      month: selectedMonth.month,
      monthLabel: selectedMonth.monthLabel,
      incomeCents: 0,
      expenseCents: 0,
      balanceCents: 0,
      barPercent: 0,
    };
    return {
      month: selectedMonth.month,
      monthLabel: selectedMonth.monthLabel,
      compareIncomeCents: compareMonth.incomeCents,
      selectedIncomeCents: selectedMonth.incomeCents,
      incomeDeltaCents: selectedMonth.incomeCents - compareMonth.incomeCents,
      compareExpenseCents: compareMonth.expenseCents,
      selectedExpenseCents: selectedMonth.expenseCents,
      expenseDeltaCents: selectedMonth.expenseCents - compareMonth.expenseCents,
      compareBalanceCents: compareMonth.balanceCents,
      selectedBalanceCents: selectedMonth.balanceCents,
      balanceDeltaCents: selectedMonth.balanceCents - compareMonth.balanceCents,
    };
  });

  return {
    year: selected.year,
    compareYear: compare.year,
    period,
    selected,
    compare,
    metrics,
    categories,
    months,
  };
}

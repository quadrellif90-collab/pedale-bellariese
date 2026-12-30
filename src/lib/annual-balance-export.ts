/**
 * Export del bilancio annuale: colonne, righe e sezioni per CSV/XLSX con i
 * dodici mesi (incassi, spese e saldo), le spese per categoria e il confronto
 * con l'anno precedente. Funzioni pure senza accesso a Firestore.
 */

import type { AnnualBalance } from "./annual-balance";
import type { AnnualBalanceYearsComparison } from "./annual-balance-compare";
import type { ExportColumn, ExportRow, ExportSection } from "./exports";

export const ANNUAL_BALANCE_MONTH_COLUMNS: ExportColumn[] = [
  { header: "Mese", key: "month", width: 14 },
  { header: "Incassi", key: "income", width: 14, money: true },
  { header: "Spese", key: "expense", width: 14, money: true },
  { header: "Saldo", key: "balance", width: 14, money: true },
];

export const ANNUAL_BALANCE_CATEGORY_COLUMNS: ExportColumn[] = [
  { header: "Categoria", key: "category", width: 24 },
  { header: "Movimenti", key: "count", width: 12 },
  { header: "Totale", key: "total", width: 14, money: true },
];

export function annualBalanceComparisonColumns(balance: AnnualBalance): ExportColumn[] {
  return [
    { header: "Voce", key: "item", width: 18 },
    { header: `Anno ${balance.previousYear}`, key: "previous", width: 14, money: true },
    { header: `Anno ${balance.year}`, key: "current", width: 14, money: true },
    { header: "Variazione", key: "delta", width: 14, money: true },
    { header: "Variazione %", key: "percent", width: 12 },
  ];
}

function percentText(value: number | null): string {
  if (value === null || value === undefined) return "";
  return `${value > 0 ? "+" : ""}${value}%`;
}

/** Righe dei dodici mesi: importi in euro, come nella tabella della pagina. */
export function buildAnnualBalanceMonthRows(balance: AnnualBalance): ExportRow[] {
  return (balance.months || []).map((month) => ({
    month: month.monthLabel,
    income: month.incomeCents / 100,
    expense: month.expenseCents / 100,
    balance: month.balanceCents / 100,
  }));
}

/** Righe delle spese per categoria del mese dell'anno scelto. */
export function buildAnnualBalanceCategoryRows(balance: AnnualBalance): ExportRow[] {
  return (balance.expenseCategories || []).map((row) => ({
    category: row.label,
    count: row.count,
    total: row.totalCents / 100,
  }));
}

/** Righe del confronto: anno precedente, anno scelto, variazione in euro e percentuale. */
export function buildAnnualBalanceComparisonRows(balance: AnnualBalance): ExportRow[] {
  const comparison = balance.comparison;
  return [
    {
      item: "Incassato",
      previous: balance.previous.incomeCents / 100,
      current: balance.incomeCents / 100,
      delta: comparison.incomeDeltaCents / 100,
      percent: percentText(comparison.incomeDeltaPercent),
    },
    {
      item: "Spese",
      previous: balance.previous.expenseCents / 100,
      current: balance.expenseCents / 100,
      delta: comparison.expenseDeltaCents / 100,
      percent: percentText(comparison.expenseDeltaPercent),
    },
    {
      item: "Saldo",
      previous: balance.previous.balanceCents / 100,
      current: balance.balanceCents / 100,
      delta: comparison.balanceDeltaCents / 100,
      percent: percentText(comparison.balanceDeltaPercent),
    },
  ];
}

/** Tre sezioni del file esportato: dodici mesi, spese per categoria e confronto. */
export function buildAnnualBalanceSections(balance: AnnualBalance): ExportSection[] {
  return [
    {
      title: "Incassi e spese per mese",
      columns: ANNUAL_BALANCE_MONTH_COLUMNS,
      rows: buildAnnualBalanceMonthRows(balance),
    },
    {
      title: "Spese per categoria",
      columns: ANNUAL_BALANCE_CATEGORY_COLUMNS,
      rows: buildAnnualBalanceCategoryRows(balance),
    },
    {
      title: "Confronto con l'anno precedente",
      columns: annualBalanceComparisonColumns(balance),
      rows: buildAnnualBalanceComparisonRows(balance),
    },
  ];
}

/* ------------------------- Confronto tra due anni scelti ------------------------- */

/** Colonne del riepilogo affiancato dei due anni con differenze in euro e percentuale. */
export function annualBalanceCompareSummaryColumns(comparison: AnnualBalanceYearsComparison): ExportColumn[] {
  return [
    { header: "Voce", key: "item", width: 18 },
    { header: `Anno ${comparison.compareYear}`, key: "compare", width: 14, money: true },
    { header: `Anno ${comparison.year}`, key: "selected", width: 14, money: true },
    { header: "Differenza", key: "delta", width: 14, money: true },
    { header: "Differenza %", key: "percent", width: 12 },
  ];
}

/** Colonne delle spese per categoria affiancate tra i due anni. */
export function annualBalanceCompareCategoryColumns(comparison: AnnualBalanceYearsComparison): ExportColumn[] {
  return [
    { header: "Categoria", key: "category", width: 24 },
    { header: `Anno ${comparison.compareYear}`, key: "compare", width: 14, money: true },
    { header: `Anno ${comparison.year}`, key: "selected", width: 14, money: true },
    { header: "Differenza", key: "delta", width: 14, money: true },
    { header: "Differenza %", key: "percent", width: 12 },
  ];
}

/** Colonne delle variazioni mese per mese di incassi, spese e saldo tra i due anni. */
export function annualBalanceCompareMonthColumns(comparison: AnnualBalanceYearsComparison): ExportColumn[] {
  return [
    { header: "Mese", key: "month", width: 14 },
    { header: `Incassi ${comparison.compareYear}`, key: "compareIncome", width: 14, money: true },
    { header: `Incassi ${comparison.year}`, key: "selectedIncome", width: 14, money: true },
    { header: "Variazione incassi", key: "incomeDelta", width: 14, money: true },
    { header: `Spese ${comparison.compareYear}`, key: "compareExpense", width: 14, money: true },
    { header: `Spese ${comparison.year}`, key: "selectedExpense", width: 14, money: true },
    { header: "Variazione spese", key: "expenseDelta", width: 14, money: true },
    { header: `Saldo ${comparison.compareYear}`, key: "compareBalance", width: 14, money: true },
    { header: `Saldo ${comparison.year}`, key: "selectedBalance", width: 14, money: true },
    { header: "Variazione saldo", key: "balanceDelta", width: 14, money: true },
  ];
}

/** Righe del riepilogo affiancato: Incassato, Spese e Saldo con differenze. */
export function buildAnnualBalanceCompareSummaryRows(comparison: AnnualBalanceYearsComparison): ExportRow[] {
  return (comparison.metrics || []).map((metric) => ({
    item: metric.label,
    compare: metric.compareCents / 100,
    selected: metric.selectedCents / 100,
    delta: metric.deltaCents / 100,
    percent: percentText(metric.deltaPercent),
  }));
}

/** Righe delle spese per categoria affiancate tra i due anni. */
export function buildAnnualBalanceCompareCategoryRows(comparison: AnnualBalanceYearsComparison): ExportRow[] {
  return (comparison.categories || []).map((row) => ({
    category: row.label,
    compare: row.compareCents / 100,
    selected: row.selectedCents / 100,
    delta: row.deltaCents / 100,
    percent: percentText(row.deltaPercent),
  }));
}

/** Righe delle variazioni mese per mese di incassi, spese e saldo. */
export function buildAnnualBalanceCompareMonthRows(comparison: AnnualBalanceYearsComparison): ExportRow[] {
  return (comparison.months || []).map((month) => ({
    month: month.monthLabel,
    compareIncome: month.compareIncomeCents / 100,
    selectedIncome: month.selectedIncomeCents / 100,
    incomeDelta: month.incomeDeltaCents / 100,
    compareExpense: month.compareExpenseCents / 100,
    selectedExpense: month.selectedExpenseCents / 100,
    expenseDelta: month.expenseDeltaCents / 100,
    compareBalance: month.compareBalanceCents / 100,
    selectedBalance: month.selectedBalanceCents / 100,
    balanceDelta: month.balanceDeltaCents / 100,
  }));
}

/** Tre sezioni dell'export del confronto: riepilogo, categorie e variazioni mensili. */
export function buildAnnualBalanceCompareSections(comparison: AnnualBalanceYearsComparison): ExportSection[] {
  return [
    {
      title: "Riepilogo confronto",
      columns: annualBalanceCompareSummaryColumns(comparison),
      rows: buildAnnualBalanceCompareSummaryRows(comparison),
    },
    {
      title: "Spese per categoria",
      columns: annualBalanceCompareCategoryColumns(comparison),
      rows: buildAnnualBalanceCompareCategoryRows(comparison),
    },
    {
      title: "Variazioni per mese",
      columns: annualBalanceCompareMonthColumns(comparison),
      rows: buildAnnualBalanceCompareMonthRows(comparison),
    },
  ];
}

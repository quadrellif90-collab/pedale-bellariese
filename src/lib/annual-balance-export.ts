/**
 * Export del bilancio annuale: colonne, righe e sezioni per CSV/XLSX con i
 * dodici mesi (incassi, spese e saldo), le spese per categoria e il confronto
 * con l'anno precedente. Funzioni pure senza accesso a Firestore.
 */

import type { AnnualBalance } from "./annual-balance";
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

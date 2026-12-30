/**
 * Stampa del riepilogo delle spese filtrate: funzione pura che applica gli
 * stessi filtri della pagina Spese e compone intestazione, riepilogo, totali
 * per categoria, riepilogo per fornitore e righe della tabella per il foglio
 * A4. Nessun accesso a Firestore, coperta dai test unitari.
 */

import {
  expenseCategoryLabel,
  filterExpensesForList,
  normalizeExpenseFilters,
  summarizeExpenses,
  summarizeExpensesBySupplier,
  type ExpenseFilters,
} from "./expenses";
import { euro, formatDate } from "./utils";

export const EXPENSE_PRINT_NOTE = "Documento gestionale non fiscale";
const DEFAULT_CLUB_NAME = "Pedale Bellariese";

export type ExpensePrintRow = {
  id: string;
  date: string;
  category: string;
  description: string;
  supplier: string;
  method: string;
  document: string;
  amount: string;
};

export type ExpensePrintCategoryRow = {
  category: string;
  label: string;
  count: number;
  total: string;
};

export type ExpensePrintSupplierRow = {
  supplier: string;
  count: number;
  total: string;
  percent: string;
};

export type ExpensePrint = {
  clubName: string;
  year: string;
  periodLabel: string;
  title: string;
  filterLabels: string[];
  total: string;
  movements: string;
  topCategory: string;
  topCategoryTotal: string;
  categories: ExpensePrintCategoryRow[];
  suppliers: ExpensePrintSupplierRow[];
  rows: ExpensePrintRow[];
  note: string;
};

/**
 * Compone i dati del foglio di stampa del riepilogo spese: filtri applicati,
 * totale, numero movimenti, categoria maggiore, totali per categoria e per
 * fornitore e righe delle spese filtrate.
 */
export function buildExpensePrint(
  input: { expenses?: any[]; filters?: ExpenseFilters; clubName?: string } = {},
): ExpensePrint {
  const filters = normalizeExpenseFilters(input?.filters || {});
  const filtered = filterExpensesForList(input?.expenses || [], filters);
  const summary = summarizeExpenses(filtered);
  const supplierSummary = summarizeExpensesBySupplier(filtered);
  const clubName = String(input?.clubName ?? "").trim() || DEFAULT_CLUB_NAME;
  const filterLabels: string[] = [];
  if (filters.year) filterLabels.push(`Anno ${filters.year}`);
  if (filters.category) filterLabels.push(`Categoria ${expenseCategoryLabel(filters.category)}`);
  if (filters.supplier) filterLabels.push(`Fornitore ${filters.supplier}`);
  if (filters.method) filterLabels.push(`Metodo ${filters.method}`);
  if (filters.query) filterLabels.push(`Testo «${filters.query}»`);

  return {
    clubName,
    year: filters.year,
    periodLabel: filters.year || "Tutti gli anni",
    title: `Riepilogo spese – ${filters.year || "tutti gli anni"}`,
    filterLabels,
    total: euro(summary.totalCents),
    movements: String(summary.count),
    topCategory: summary.topCategory ? summary.topCategory.label : "—",
    topCategoryTotal: summary.topCategory ? euro(summary.topCategory.totalCents) : "",
    categories: summary.byCategory.map((row) => ({
      category: row.category,
      label: row.label,
      count: row.count,
      total: euro(row.totalCents),
    })),
    suppliers: supplierSummary.map((row) => ({
      supplier: row.supplier,
      count: row.count,
      total: euro(row.totalCents),
      percent: `${row.percent}%`,
    })),
    rows: filtered.map((expense) => ({
      id: String(expense.id || ""),
      date: expense.date ? formatDate(expense.date) : "—",
      category: expenseCategoryLabel(expense.category),
      description: String(expense.description || "—"),
      supplier: String(expense.supplier || "—"),
      method: String(expense.method || "—"),
      document: String(expense.documentNumber || expense.document_number || "—"),
      amount: euro(expense.amountCents),
    })),
    note: EXPENSE_PRINT_NOTE,
  };
}

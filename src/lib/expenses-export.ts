/**
 * Export del registro spese: colonne e righe del file CSV/XLSX con le stesse
 * spese filtrate per anno, periodo (dal/al), categoria, fornitore, testo e
 * metodo della pagina /gestione/spese, ordinate dalla più recente. Funzione
 * pura senza accesso a Firestore.
 */

import type { ExportColumn, ExportRow } from "./exports";
import { expenseCategoryLabel, filterExpensesForList, type ExpenseFilters } from "./expenses";
import { formatDate } from "./utils";

export const EXPENSE_COLUMNS: ExportColumn[] = [
  { header: "Data", key: "date", width: 12 },
  { header: "Categoria", key: "category", width: 20 },
  { header: "Descrizione", key: "description", width: 36 },
  { header: "Fornitore", key: "supplier", width: 24 },
  { header: "Metodo", key: "method", width: 14 },
  { header: "Documento", key: "document", width: 16 },
  { header: "Importo", key: "amount", width: 12, money: true },
];

/** Righe dell'export spese: stessi filtri e ordinamento della pagina Spese. */
export function buildExpensesExport(expenses: any[] = [], filters: ExpenseFilters = {}): ExportRow[] {
  return filterExpensesForList(expenses, filters).map((expense) => ({
    date: expense.date ? formatDate(expense.date) : "",
    category: expenseCategoryLabel(expense.category),
    description: String(expense.description || ""),
    supplier: String(expense.supplier || ""),
    method: String(expense.method || ""),
    document: String(expense.documentNumber || expense.document_number || ""),
    amount: Number(expense.amountCents || 0) / 100,
  }));
}

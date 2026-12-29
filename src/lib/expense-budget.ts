/**
 * Budget mensile per categoria di spesa: normalizzazione degli importi salvati
 * in `settings/expense_budgets` (centesimi), calcolo dello speso del mese
 * corrente a Roma e stato del budget (residuo, percentuale, superamento).
 * Funzioni pure senza accesso a Firestore.
 */

import { EXPENSE_CATEGORIES, normalizeExpenseCategory, type ExpenseCategory } from "./expenses";
import { PAYMENT_SUMMARY_MONTHS } from "./payment-summary";
import { todayInRome } from "./utils";

export type ExpenseBudgets = Partial<Record<ExpenseCategory, number>>;

export type ExpenseBudgetComparison = {
  hasBudget: boolean;
  budgetCents: number;
  spentCents: number;
  remainingCents: number | null;
  overBudget: boolean;
  percentUsed: number;
  barPercent: number;
};

export type ExpenseBudgetRow = ExpenseBudgetComparison & {
  category: ExpenseCategory;
  label: string;
};

export type ExpenseBudgetSummary = {
  monthKey: string;
  monthLabel: string;
  rows: ExpenseBudgetRow[];
};

function cleanMonthKey(value: any): string {
  const raw = String(value ?? "").trim().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(raw)) return "";
  const month = Number(raw.slice(5, 7));
  return month >= 1 && month <= 12 ? raw : "";
}

/** Normalizza i budget: solo categorie note con importo positivo in centesimi. */
export function normalizeExpenseBudgets(raw: any = {}): ExpenseBudgets {
  const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const budgets: ExpenseBudgets = {};
  for (const category of EXPENSE_CATEGORIES) {
    const value = Number(source[category.value] ?? 0);
    if (Number.isFinite(value) && value > 0) budgets[category.value] = Math.round(value);
  }
  return budgets;
}

/** Chiave `AAAA-MM` del mese a Roma per la data indicata (o oggi). */
export function expenseBudgetMonthKey(today = todayInRome()): string {
  return cleanMonthKey(today) || todayInRome().slice(0, 7);
}

/** Etichetta leggibile del mese (`Dicembre 2026`). */
export function expenseBudgetMonthLabel(monthKey: string): string {
  const key = cleanMonthKey(monthKey);
  if (!key) return "";
  return `${PAYMENT_SUMMARY_MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
}

/** Confronta budget e speso: residuo, percentuale e barra (0–100), con superamento. */
export function compareExpenseBudget(budgetCents: any, spentCents: any): ExpenseBudgetComparison {
  const budgetValue = Number(budgetCents);
  const spentValue = Number(spentCents);
  const budget = Number.isFinite(budgetValue) ? Math.max(0, Math.round(budgetValue)) : 0;
  const spent = Number.isFinite(spentValue) ? Math.max(0, Math.round(spentValue)) : 0;
  const hasBudget = budget > 0;
  const percentUsed = hasBudget ? Math.round((spent / budget) * 100) : 0;
  const barPercent = hasBudget && spent > 0 ? Math.min(100, Math.max(1, percentUsed)) : 0;
  return {
    hasBudget,
    budgetCents: budget,
    spentCents: spent,
    remainingCents: hasBudget ? budget - spent : null,
    overBudget: hasBudget && spent > budget,
    percentUsed,
    barPercent,
  };
}

function expenseAmountCents(expense: any): number {
  const value = Number(expense?.amountCents ?? expense?.amount_cents ?? 0);
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

/**
 * Stato del budget per ogni categoria delle spese del mese corrente a Roma:
 * budget, speso, residuo, percentuale e barra di avanzamento.
 */
export function buildExpenseBudgetSummary(input: {
  budgets?: any;
  expenses?: any[];
  today?: string;
} = {}): ExpenseBudgetSummary {
  const monthKey = expenseBudgetMonthKey(input?.today || todayInRome());
  const budgets = normalizeExpenseBudgets(input?.budgets);
  const spentByCategory = new Map<ExpenseCategory, number>();
  for (const expense of input?.expenses || []) {
    if (!expense) continue;
    if (String(expense.date ?? "").trim().slice(0, 7) !== monthKey) continue;
    const category = normalizeExpenseCategory(expense.category) || "altro";
    spentByCategory.set(category, (spentByCategory.get(category) || 0) + expenseAmountCents(expense));
  }
  const rows: ExpenseBudgetRow[] = EXPENSE_CATEGORIES.map((category) => ({
    category: category.value,
    label: category.label,
    ...compareExpenseBudget(budgets[category.value] || 0, spentByCategory.get(category.value) || 0),
  }));
  return {
    monthKey,
    monthLabel: expenseBudgetMonthLabel(monthKey),
    rows,
  };
}

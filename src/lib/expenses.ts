/**
 * Registro delle spese del club: categorie, filtri per anno, categoria, testo
 * (descrizione, fornitore, documento), metodo di pagamento, fornitore e
 * intervallo di date («Dal»/«Al»), e totali per anno, per categoria e numero
 * di movimenti. Funzioni pure senza accesso a Firestore.
 */

export const EXPENSE_CATEGORIES = [
  { value: "quota_federale", label: "Quota federale" },
  { value: "materiale", label: "Materiale" },
  { value: "eventi", label: "Eventi" },
  { value: "assicurazione", label: "Assicurazione" },
  { value: "altro", label: "Altro" },
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]["value"];

export const EXPENSE_PAYMENT_METHODS = ["bonifico", "contanti", "pos", "carta", "assegno", "altro"] as const;

export type ExpenseFilters = {
  year?: string | number;
  category?: string;
  query?: string;
  method?: string;
  supplier?: string;
  from?: string;
  to?: string;
  anno?: string | number;
  categoria?: string;
  q?: string;
  metodo?: string;
  fornitore?: string;
  dal?: string;
  al?: string;
};

export type NormalizedExpenseFilters = {
  year: string;
  category: string;
  query: string;
  method: string;
  supplier: string;
  from: string;
  to: string;
};

export type ExpenseCategoryTotal = {
  category: ExpenseCategory;
  label: string;
  totalCents: number;
  count: number;
};

export type ExpenseYearTotal = {
  year: string;
  totalCents: number;
  count: number;
};

export type ExpenseSummary = {
  totalCents: number;
  count: number;
  byCategory: ExpenseCategoryTotal[];
  byYear: ExpenseYearTotal[];
  topCategory: ExpenseCategoryTotal | null;
};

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

/** Normalizza una categoria di spesa (accetta anche testo con spazi o maiuscole). */
export function normalizeExpenseCategory(value: any): ExpenseCategory | "" {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const key = raw.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  const found = EXPENSE_CATEGORIES.find((category) => category.value === key);
  return found ? found.value : "";
}

/** Etichetta leggibile della categoria di spesa. */
export function expenseCategoryLabel(value: any): string {
  const category = normalizeExpenseCategory(value);
  if (!category) return "Altro";
  return EXPENSE_CATEGORIES.find((item) => item.value === category)?.label || "Altro";
}

/** Normalizza i filtri delle spese: anno `AAAA`, categoria e metodo noti, testo, fornitore e date `YYYY-MM-DD` senza spazi esterni. */
export function normalizeExpenseFilters(input: ExpenseFilters = {}): NormalizedExpenseFilters {
  return {
    year: cleanYear(input.anno ?? input.year),
    category: normalizeExpenseCategory(input.categoria ?? input.category),
    query: String(input.q ?? input.query ?? "").trim(),
    method: cleanMethod(input.metodo ?? input.method),
    supplier: String(input.fornitore ?? input.supplier ?? "").trim(),
    from: cleanDate(input.dal ?? input.from),
    to: cleanDate(input.al ?? input.to),
  };
}

/** Vero se almeno un filtro delle spese è impostato. */
export function hasExpenseFilters(filters: ExpenseFilters = {}): boolean {
  const normalized = normalizeExpenseFilters(filters);
  return Boolean(
    normalized.year ||
      normalized.category ||
      normalized.query ||
      normalized.method ||
      normalized.supplier ||
      normalized.from ||
      normalized.to,
  );
}

function expenseDay(expense: any): string {
  const raw = String(expense?.date ?? "").trim().slice(0, 10);
  return cleanDate(raw);
}

/** Anno di una spesa dalla data `YYYY-MM-DD`, vuoto se non valida. */
export function expenseYear(expense: any): string {
  const day = expenseDay(expense);
  return day ? cleanYear(day.slice(0, 4)) : "";
}

function expenseAmountCents(expense: any): number {
  const value = Number(expense?.amountCents ?? expense?.amount_cents ?? 0);
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

/** Anni disponibili nel filtro: anno corrente, anno selezionato e anni con spese. */
export function availableExpenseYears(expenses: any[] = [], currentYear: any = "", selectedYear: any = ""): string[] {
  const years = new Set<string>();
  const current = cleanYear(currentYear);
  if (current) years.add(current);
  const selected = cleanYear(selectedYear);
  if (selected) years.add(selected);
  for (const expense of expenses || []) {
    const year = expenseYear(expense);
    if (year) years.add(year);
  }
  return [...years].sort((a, b) => Number(b) - Number(a));
}

/** Fornitori disponibili nel filtro: nomi presenti nelle spese, senza duplicati, più l'eventuale selezionato. */
export function availableExpenseSuppliers(expenses: any[] = [], selectedSupplier: any = ""): string[] {
  const byKey = new Map<string, string>();
  const add = (value: any) => {
    const name = String(value ?? "").trim();
    if (!name) return;
    const key = name.toLowerCase();
    if (!byKey.has(key)) byKey.set(key, name);
  };
  for (const expense of expenses || []) add(expense?.supplier);
  add(selectedSupplier);
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, "it"));
}

/** Applica i filtri per anno, periodo (dal/al), categoria, testo, metodo e fornitore e ordina le spese dalla più recente. */
export function filterExpensesForList(expenses: any[] = [], filters: ExpenseFilters = {}): any[] {
  const normalized = normalizeExpenseFilters(filters);
  const needle = normalized.query.toLowerCase();
  const supplierNeedle = normalized.supplier.toLowerCase();
  return (expenses || [])
    .filter((expense) => {
      if (!expense) return false;
      if (normalized.from || normalized.to) {
        const day = expenseDay(expense);
        if (!day) return false;
        if (normalized.from && day < normalized.from) return false;
        if (normalized.to && day > normalized.to) return false;
      }
      if (normalized.year && expenseYear(expense) !== normalized.year) return false;
      if (normalized.category && normalizeExpenseCategory(expense.category) !== normalized.category) return false;
      if (normalized.method && String(expense.method || "").trim().toLowerCase() !== normalized.method) return false;
      if (supplierNeedle && String(expense.supplier ?? "").trim().toLowerCase() !== supplierNeedle) return false;
      if (needle) {
        const haystack = [expense.description, expense.supplier, expense.documentNumber, expense.document_number].map(
          (value) => String(value || "").toLowerCase(),
        );
        if (!haystack.some((value) => value.includes(needle))) return false;
      }
      return true;
    })
    .sort(
      (a, b) =>
        String(b.date || "").localeCompare(String(a.date || "")) ||
        String(b.createdAt || "").localeCompare(String(a.createdAt || "")) ||
        String(a.id || "").localeCompare(String(b.id || "")),
    );
}

/** Totali delle spese: totale, movimenti, riepilogo per categoria e per anno, categoria maggiore. */
export function summarizeExpenses(expenses: any[] = []): ExpenseSummary {
  let totalCents = 0;
  let count = 0;
  const categories = new Map<ExpenseCategory, ExpenseCategoryTotal>();
  const years = new Map<string, ExpenseYearTotal>();
  for (const expense of expenses || []) {
    if (!expense) continue;
    const amount = expenseAmountCents(expense);
    const category = normalizeExpenseCategory(expense.category) || "altro";
    const label = expenseCategoryLabel(category);
    totalCents += amount;
    count += 1;
    const categoryRow = categories.get(category) || { category, label, totalCents: 0, count: 0 };
    categoryRow.totalCents += amount;
    categoryRow.count += 1;
    categories.set(category, categoryRow);
    const year = expenseYear(expense);
    if (year) {
      const yearRow = years.get(year) || { year, totalCents: 0, count: 0 };
      yearRow.totalCents += amount;
      yearRow.count += 1;
      years.set(year, yearRow);
    }
  }
  const byCategory = [...categories.values()].sort(
    (a, b) => b.totalCents - a.totalCents || b.count - a.count || a.label.localeCompare(b.label, "it"),
  );
  const byYear = [...years.values()].sort((a, b) => Number(b.year) - Number(a.year));
  return { totalCents, count, byCategory, byYear, topCategory: byCategory[0] || null };
}

export type ExpenseSupplierTotal = {
  supplier: string;
  totalCents: number;
  count: number;
  percent: number;
};

/**
 * Raggruppa le spese per fornitore (senza distinzione maiuscole/minuscole):
 * esclude i movimenti senza fornitore, ordina dal totale più alto e calcola
 * la percentuale sul totale delle spese ricevute.
 */
export function summarizeExpensesBySupplier(expenses: any[] = []): ExpenseSupplierTotal[] {
  const suppliers = new Map<string, { supplier: string; totalCents: number; count: number }>();
  let totalCents = 0;
  for (const expense of expenses || []) {
    if (!expense) continue;
    const amount = expenseAmountCents(expense);
    totalCents += amount;
    const supplier = String(expense.supplier ?? "").trim();
    if (!supplier) continue;
    const key = supplier.toLowerCase();
    const row = suppliers.get(key) || { supplier, totalCents: 0, count: 0 };
    row.totalCents += amount;
    row.count += 1;
    suppliers.set(key, row);
  }
  return [...suppliers.values()]
    .map((row) => ({
      supplier: row.supplier,
      totalCents: row.totalCents,
      count: row.count,
      percent: totalCents > 0 ? Math.round((row.totalCents / totalCents) * 100) : 0,
    }))
    .sort((a, b) => b.totalCents - a.totalCents || b.count - a.count || a.supplier.localeCompare(b.supplier, "it"));
}

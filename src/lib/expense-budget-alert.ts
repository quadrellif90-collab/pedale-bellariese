/**
 * Avviso di superamento del budget mensile per categoria di spesa: calcolo del
 * superamento rispetto a `settings/expense_budgets`, chiave di deduplica per
 * mese e categoria (`AAAA-MM:categoria`), destinatari con permesso
 * `payments.manage` e composizione di titolo, email e notifica interna.
 * Funzioni pure senza accesso a Firestore.
 */

import { compareExpenseBudget, expenseBudgetMonthLabel, normalizeExpenseBudgets } from "./expense-budget";
import { EXPENSE_CATEGORIES, normalizeExpenseCategory, type ExpenseCategory } from "./expenses";
import { resolveRolePermissions } from "./role-permissions";
import { euro, isValidEmail, normalizeEmail } from "./utils";

export const EXPENSE_BUDGET_ALERT_RULE = "expense_budget_alert";
export const EXPENSE_BUDGET_ALERT_PERMISSION = "payments.manage";

function cleanMonthKey(value: any): string {
  const raw = String(value ?? "").trim().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(raw)) return "";
  const month = Number(raw.slice(5, 7));
  return month >= 1 && month <= 12 ? raw : "";
}

function expenseAmountCents(expense: any): number {
  const value = Number(expense?.amountCents ?? expense?.amount_cents ?? 0);
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

/** Chiave di deduplica `AAAA-MM:categoria` per un mese e una categoria validi. */
export function expenseBudgetAlertDueKey(monthKey: any, category: any): string {
  const key = cleanMonthKey(monthKey);
  const normalized = normalizeExpenseCategory(category);
  if (!key || !normalized) return "";
  return `${key}:${normalized}`;
}

export type ExpenseBudgetAlertData = {
  category: ExpenseCategory;
  label: string;
  monthKey: string;
  monthLabel: string;
  dueKey: string;
  budgetCents: number;
  spentCents: number;
  overCents: number;
  percentUsed: number;
};

/**
 * Calcola se lo speso del mese per la categoria indicata supera il budget
 * mensile salvato. Restituisce null senza budget, mese/categoria non validi o
 * spesa entro il budget.
 */
export function detectExpenseBudgetAlert(input: {
  budgets?: any;
  expenses?: any[];
  monthKey?: any;
  category?: any;
} = {}): ExpenseBudgetAlertData | null {
  const monthKey = cleanMonthKey(input?.monthKey);
  const category = normalizeExpenseCategory(input?.category);
  if (!monthKey || !category) return null;
  const budgets = normalizeExpenseBudgets(input?.budgets);
  const budgetCents = Number(budgets[category] || 0);
  if (!(budgetCents > 0)) return null;
  let spentCents = 0;
  for (const expense of input?.expenses || []) {
    if (!expense) continue;
    if (String(expense.date ?? "").trim().slice(0, 7) !== monthKey) continue;
    const rowCategory = normalizeExpenseCategory(expense.category) || "altro";
    if (rowCategory !== category) continue;
    spentCents += expenseAmountCents(expense);
  }
  const comparison = compareExpenseBudget(budgetCents, spentCents);
  if (!comparison.overBudget) return null;
  const label = EXPENSE_CATEGORIES.find((item) => item.value === category)?.label || "Altro";
  return {
    category,
    label,
    monthKey,
    monthLabel: expenseBudgetMonthLabel(monthKey),
    dueKey: `${monthKey}:${category}`,
    budgetCents: comparison.budgetCents,
    spentCents: comparison.spentCents,
    overCents: comparison.spentCents - comparison.budgetCents,
    percentUsed: comparison.percentUsed,
  };
}

/* ------------------------------- Destinatari ------------------------------- */

export type ExpenseBudgetAlertRecipient = {
  userId: string;
  name: string;
  email: string;
};

export type ResolveExpenseBudgetAlertRecipientsInput = {
  userRoles?: any[];
  users?: any[];
  roleDefinitions?: any[] | null;
  rolePermissionRows?: any[] | null;
  bootstrapExpected?: boolean;
  readError?: any;
};

/**
 * Utenti con permesso `payments.manage` (l'amministratore lo ha sempre),
 * deduplicati per email. In caso di errore di lettura della configurazione
 * restituisce nessun destinatario (fail-closed); i preset valgono solo quando
 * la configurazione è assente e il bootstrap è previsto.
 */
export function resolveExpenseBudgetAlertRecipients(
  input: ResolveExpenseBudgetAlertRecipientsInput = {},
): ExpenseBudgetAlertRecipient[] {
  if (input.readError) return [];
  const usersById: Record<string, any> = {};
  for (const user of input.users || []) {
    if (user?.id) usersById[String(user.id)] = user;
  }
  const grouped = new Map<string, { userId: string; roles: Set<string>; email: string; name: string }>();
  for (const row of input.userRoles || []) {
    const userId = String(row?.userId ?? row?.user_id ?? "").trim();
    if (!userId) continue;
    let group = grouped.get(userId);
    if (!group) {
      group = { userId, roles: new Set<string>(), email: "", name: "" };
      grouped.set(userId, group);
    }
    const roleId = String(row?.roleId ?? row?.role_id ?? "").trim();
    if (roleId) group.roles.add(roleId);
    if (!group.email) group.email = normalizeEmail(row?.userEmail ?? row?.user_email);
    if (!group.name) group.name = String(row?.userName ?? row?.user_name ?? "").trim();
  }

  const recipients: ExpenseBudgetAlertRecipient[] = [];
  const byEmail = new Map<string, ExpenseBudgetAlertRecipient>();
  for (const group of grouped.values()) {
    const roles = Array.from(group.roles);
    const resolution = resolveRolePermissions({
      roles,
      roleDefinitions: input.roleDefinitions,
      rolePermissionRows: input.rolePermissionRows,
      bootstrapExpected: Boolean(input.bootstrapExpected),
    });
    if (resolution.error) continue;
    const allowed = roles.includes("admin") || resolution.permissions.includes(EXPENSE_BUDGET_ALERT_PERMISSION);
    if (!allowed) continue;
    const userDoc = usersById[group.userId];
    const email = normalizeEmail(group.email || userDoc?.email);
    if (!isValidEmail(email)) continue;
    const name = group.name || String(userDoc?.displayName ?? "").trim() || email;
    const existing = byEmail.get(email);
    if (existing) {
      if (!existing.name || existing.name === existing.email) existing.name = name;
      continue;
    }
    const recipient: ExpenseBudgetAlertRecipient = { userId: group.userId, name, email };
    byEmail.set(email, recipient);
    recipients.push(recipient);
  }
  return recipients.sort((a, b) => a.name.localeCompare(b.name, "it") || a.email.localeCompare(b.email));
}

/* ------------------------------- Composizione ------------------------------ */

export type ExpenseBudgetAlertMessage = {
  title: string;
  subject: string;
  bodyMd: string;
  category: ExpenseCategory;
  monthKey: string;
  budgetCents: number;
  spentCents: number;
  overCents: number;
};

/** Compone titolo, oggetto e testo Markdown dell'avviso di budget superato. */
export function buildExpenseBudgetAlertMessage(input: { alert?: ExpenseBudgetAlertData } | null | undefined): ExpenseBudgetAlertMessage {
  const alert = input?.alert;
  if (!alert) throw new Error("Avviso budget mancante.");
  const title = `Budget superato: ${alert.label}`;
  const subject = `Pedale Bellariese · budget superato per ${alert.label} (${alert.monthLabel})`;
  const bodyMd = `La spesa della categoria **${alert.label}** ha superato il budget mensile di **${alert.monthLabel}**.

- **Categoria:** ${alert.label}
- **Mese:** ${alert.monthLabel}
- **Budget:** ${euro(alert.budgetCents)}
- **Speso:** ${euro(alert.spentCents)}
- **Superamento:** ${euro(alert.overCents)}

[Apri Spese](/gestione/spese)`;
  return {
    title,
    subject,
    bodyMd,
    category: alert.category,
    monthKey: alert.monthKey,
    budgetCents: alert.budgetCents,
    spentCents: alert.spentCents,
    overCents: alert.overCents,
  };
}

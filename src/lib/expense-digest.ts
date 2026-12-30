/**
 * Riepilogo mensile delle spese per gli amministratori: impostazioni
 * (opzione in `settings/reminders`), mese precedente, dati del mese (totale,
 * movimenti, totali per categoria, stato dei budget mensili e fornitori
 * principali), destinatari con permesso `settings.manage` e composizione del
 * messaggio. Funzioni pure senza accesso a Firestore.
 */

import { buildExpenseBudgetSummary, type ExpenseBudgetRow } from "./expense-budget";
import { summarizeExpenses, type ExpenseCategoryTotal } from "./expenses";
import { PAYMENT_SUMMARY_MONTHS } from "./payment-summary";
import { resolveRolePermissions } from "./role-permissions";
import { euro, isValidEmail, normalizeEmail, todayInRome } from "./utils";

export const EXPENSE_DIGEST_RULE = "expense_monthly_digest";
export const EXPENSE_DIGEST_PERMISSION = "settings.manage";
export const EXPENSE_DIGEST_TOP_SUPPLIERS = 5;

export type ExpenseDigestSettings = { enabled: boolean };

export const DEFAULT_EXPENSE_DIGEST_SETTINGS: ExpenseDigestSettings = { enabled: false };

function truthyFlag(value: any): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  const raw = String(value ?? "").trim().toLowerCase();
  return raw === "true" || raw === "on" || raw === "1" || raw === "yes" || raw === "si" || raw === "sì";
}

/** Normalizza l'opzione «Riepilogo mensile spese» (predefinito spento). */
export function normalizeExpenseDigestSettings(raw: any = {}): ExpenseDigestSettings {
  const source = raw && typeof raw === "object" ? raw : {};
  const value = source.expense_monthly_digest ?? source.enabled ?? false;
  return { enabled: truthyFlag(value) };
}

function cleanYmd(value: any): string {
  const raw = String(value ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "";
  const [y, m, d] = raw.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "";
  return raw;
}

function cleanMonthKey(value: any): string {
  const raw = String(value ?? "").trim();
  if (!/^\d{4}-\d{2}$/.test(raw)) return "";
  const month = Number(raw.slice(5, 7));
  return month >= 1 && month <= 12 ? raw : "";
}

/** Vero se il riepilogo è dovuto oggi: opzione attiva e primo giorno del mese. */
export function expenseDigestDue(settings: ExpenseDigestSettings, today = todayInRome()): boolean {
  if (!settings || settings.enabled !== true) return false;
  const day = cleanYmd(today);
  return Boolean(day) && day.slice(8, 10) === "01";
}

/** Chiave `AAAA-MM` del mese precedente a una data `YYYY-MM-DD`. */
export function previousMonthKey(ymd: string): string {
  const day = cleanYmd(ymd);
  if (!day) return "";
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  if (month === 1) return `${year - 1}-12`;
  return `${year}-${String(month - 1).padStart(2, "0")}`;
}

/** Etichetta leggibile del mese (`Novembre 2026`). */
export function expenseDigestMonthLabel(monthKey: string): string {
  const key = cleanMonthKey(monthKey);
  if (!key) return "";
  const year = key.slice(0, 4);
  const month = Number(key.slice(5, 7));
  return `${PAYMENT_SUMMARY_MONTHS[month - 1]} ${year}`;
}

export type ExpenseDigestSupplier = {
  supplier: string;
  totalCents: number;
  count: number;
};

export type ExpenseDigestData = {
  monthKey: string;
  monthLabel: string;
  totalCents: number;
  count: number;
  byCategory: ExpenseCategoryTotal[];
  budgets: ExpenseBudgetRow[];
  suppliers: ExpenseDigestSupplier[];
  supplierCount: number;
};

export type BuildExpenseDigestInput = {
  expenses?: any[];
  budgets?: any;
  month?: string;
  today?: string;
};

function expenseAmountCents(expense: any): number {
  const value = Number(expense?.amountCents ?? expense?.amount_cents ?? 0);
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

/**
 * Raccoglie le spese del mese richiesto (`AAAA-MM`) o del mese precedente a
 * oggi: totale, numero movimenti, totali per categoria e fornitori principali.
 */
export function buildExpenseDigest(input: BuildExpenseDigestInput = {}): ExpenseDigestData {
  const today = cleanYmd(input?.today) || todayInRome();
  const monthKey = cleanMonthKey(input?.month) || previousMonthKey(today);
  const monthExpenses = (input?.expenses || []).filter(
    (expense) => expense && String(expense.date ?? "").trim().slice(0, 7) === monthKey,
  );
  const summary = summarizeExpenses(monthExpenses);
  const budgetSummary = buildExpenseBudgetSummary({
    budgets: input?.budgets,
    expenses: input?.expenses || [],
    today: monthKey ? `${monthKey}-01` : today,
  });
  const budgets = budgetSummary.rows.filter((row) => row.hasBudget);
  const suppliersByKey = new Map<string, ExpenseDigestSupplier>();
  for (const expense of monthExpenses) {
    const supplier = String(expense.supplier ?? "").trim();
    if (!supplier) continue;
    const key = supplier.toLowerCase();
    const row = suppliersByKey.get(key) || { supplier, totalCents: 0, count: 0 };
    row.totalCents += expenseAmountCents(expense);
    row.count += 1;
    suppliersByKey.set(key, row);
  }
  const allSuppliers = [...suppliersByKey.values()].sort(
    (a, b) => b.totalCents - a.totalCents || b.count - a.count || a.supplier.localeCompare(b.supplier, "it"),
  );
  return {
    monthKey,
    monthLabel: expenseDigestMonthLabel(monthKey),
    totalCents: summary.totalCents,
    count: summary.count,
    byCategory: summary.byCategory,
    budgets,
    suppliers: allSuppliers.slice(0, EXPENSE_DIGEST_TOP_SUPPLIERS),
    supplierCount: allSuppliers.length,
  };
}

/* ------------------------------- Destinatari ------------------------------- */

export type ExpenseDigestRecipient = {
  userId: string;
  name: string;
  email: string;
};

export type ResolveExpenseDigestRecipientsInput = {
  userRoles?: any[];
  users?: any[];
  roleDefinitions?: any[] | null;
  rolePermissionRows?: any[] | null;
  bootstrapExpected?: boolean;
  readError?: any;
};

/**
 * Utenti con permesso `settings.manage` (l'amministratore lo ha sempre),
 * deduplicati per email. In caso di errore di lettura della configurazione
 * restituisce nessun destinatario (fail-closed); i preset valgono solo quando
 * la configurazione è assente e il bootstrap è previsto.
 */
export function resolveExpenseDigestRecipients(input: ResolveExpenseDigestRecipientsInput = {}): ExpenseDigestRecipient[] {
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

  const recipients: ExpenseDigestRecipient[] = [];
  const byEmail = new Map<string, ExpenseDigestRecipient>();
  for (const group of grouped.values()) {
    const roles = Array.from(group.roles);
    const resolution = resolveRolePermissions({
      roles,
      roleDefinitions: input.roleDefinitions,
      rolePermissionRows: input.rolePermissionRows,
      bootstrapExpected: Boolean(input.bootstrapExpected),
    });
    if (resolution.error) continue;
    const allowed = roles.includes("admin") || resolution.permissions.includes(EXPENSE_DIGEST_PERMISSION);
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
    const recipient: ExpenseDigestRecipient = { userId: group.userId, name, email };
    byEmail.set(email, recipient);
    recipients.push(recipient);
  }
  return recipients.sort((a, b) => a.name.localeCompare(b.name, "it") || a.email.localeCompare(b.email));
}

/* ------------------------------- Composizione ------------------------------- */

export type ExpenseDigestMessage = {
  title: string;
  subject: string;
  bodyMd: string;
  totalCents: number;
  count: number;
};

function movementsLabel(count: number): string {
  return `${count} ${count === 1 ? "movimento" : "movimenti"}`;
}

/** Compone titolo, oggetto e testo Markdown del riepilogo mensile delle spese. */
export function buildExpenseDigestMessage(input: { data: ExpenseDigestData }): ExpenseDigestMessage {
  const data = input.data;
  const title = "Riepilogo mensile spese";
  const subject = `Pedale Bellariese · riepilogo spese ${data.monthLabel}`;
  const budgetRows = data.budgets || [];
  if (data.count === 0 && !budgetRows.length) {
    return {
      title,
      subject,
      bodyMd: `Nessuna spesa registrata nel mese di ${data.monthLabel}.\n\n[Apri Spese](/gestione/spese)`,
      totalCents: 0,
      count: 0,
    };
  }
  const parts: string[] = [];
  if (data.count === 0) {
    parts.push(`Nessuna spesa registrata nel mese di ${data.monthLabel}.`);
  } else {
    parts.push(`Ecco il riepilogo delle spese di **${data.monthLabel}**.`);
    parts.push(`- **Totale spese:** ${euro(data.totalCents)}\n- **Movimenti:** ${movementsLabel(data.count)}`);
  }
  if (data.byCategory.length) {
    const lines = data.byCategory.map(
      (row) => `- **${row.label}** — ${euro(row.totalCents)} (${movementsLabel(row.count)})`,
    );
    parts.push(`## Spese per categoria\n\n${lines.join("\n")}`);
  }
  if (budgetRows.length) {
    const lines = budgetRows.map((row) => {
      const remaining = row.remainingCents ?? 0;
      const over = row.overBudget ? ` · **Budget superato di ${euro(Math.abs(remaining))}**` : "";
      return `- **${row.label}** — Budget ${euro(row.budgetCents)} · Speso ${euro(row.spentCents)} · Residuo ${euro(remaining)}${over}`;
    });
    parts.push(`## Budget mensile per categoria\n\n${lines.join("\n")}`);
  }
  if (data.suppliers.length) {
    const lines = data.suppliers.map(
      (row) => `- **${row.supplier}** — ${euro(row.totalCents)} (${movementsLabel(row.count)})`,
    );
    if (data.supplierCount > data.suppliers.length) {
      lines.push(`- …e altri ${data.supplierCount - data.suppliers.length} fornitori`);
    }
    parts.push(`## Fornitori principali\n\n${lines.join("\n")}`);
  }
  parts.push("[Apri Spese](/gestione/spese)");
  return { title, subject, bodyMd: parts.join("\n\n"), totalCents: data.totalCents, count: data.count };
}

import "server-only";
import { COLLECTIONS, createDoc, getSetting, listAllDocs, listDocs, where } from "@/lib/firebase/firestore";
import { logAudit } from "./audit";
import {
  EXPENSE_BUDGET_ALERT_RULE,
  buildExpenseBudgetAlertMessage,
  detectExpenseBudgetAlert,
  expenseBudgetAlertDueKey,
  resolveExpenseBudgetAlertRecipients,
} from "./expense-budget-alert";
import { queueBulkMessage } from "./notifications";
import { DEFAULT_BOOTSTRAP_ADMIN_EMAIL } from "./project-defaults";
import { euro, getErrorMessage } from "./utils";

export type ExpenseBudgetAlertResult = {
  alerted: boolean;
  reason: "sent" | "not_over" | "already_sent" | "no_recipients" | "error";
  dueKey?: string;
  messageId?: string;
  queued?: number;
  recipients?: number;
  error?: string;
};

function roleBootstrapExpected(): boolean {
  return Boolean(String(process.env.BOOTSTRAP_ADMIN_EMAIL || DEFAULT_BOOTSTRAP_ADMIN_EMAIL || "").trim());
}

/**
 * Dopo il salvataggio di una spesa controlla lo speso del mese della sua
 * categoria rispetto a `settings/expense_budgets`: se il budget è superato e
 * non è già stato segnalato per mese e categoria (`reminder_dispatches`,
 * `ruleKey: expense_budget_alert`, `dueKey: AAAA-MM:categoria`), accoda via
 * coda notifiche una notifica in-app e un'email agli utenti con permesso
 * `payments.manage` e scrive l'audit `spesa.budget-superato`.
 */
export async function notifyExpenseBudgetOverrun(input: {
  expenseId?: string;
  date?: string;
  category?: string;
  actorUserId?: string;
  actorName?: string;
}): Promise<ExpenseBudgetAlertResult> {
  const monthKey = String(input?.date ?? "").trim().slice(0, 7);
  const dueKey = expenseBudgetAlertDueKey(monthKey, input?.category);
  if (!dueKey) return { alerted: false, reason: "not_over" };
  try {
    const [budgets, expenses] = await Promise.all([
      getSetting<any>("expense_budgets", {}),
      listAllDocs(COLLECTIONS.expenses, [], null, 5000),
    ]);
    const alert = detectExpenseBudgetAlert({
      budgets,
      expenses,
      monthKey,
      category: input?.category,
    });
    if (!alert) return { alerted: false, reason: "not_over", dueKey };

    const dispatches = await listDocs(
      COLLECTIONS.reminderDispatches,
      [where("ruleKey", "==", EXPENSE_BUDGET_ALERT_RULE), where("dueKey", "==", alert.dueKey)],
      null,
      5,
    );
    if (dispatches.length) return { alerted: false, reason: "already_sent", dueKey: alert.dueKey };

    const [roleDefinitions, rolePermissionRows, userRoles, users] = await Promise.all([
      listAllDocs(COLLECTIONS.roles, [], null, 500),
      listAllDocs(COLLECTIONS.rolePermissions, [], null, 2000),
      listAllDocs(COLLECTIONS.userRoles, [], null, 500),
      listAllDocs(COLLECTIONS.users, [], null, 500),
    ]);
    const recipients = resolveExpenseBudgetAlertRecipients({
      userRoles,
      users,
      roleDefinitions,
      rolePermissionRows,
      bootstrapExpected: roleBootstrapExpected(),
    });
    if (!recipients.length) return { alerted: false, reason: "no_recipients", dueKey: alert.dueKey };

    const message = buildExpenseBudgetAlertMessage({ alert });
    const res = await queueBulkMessage({
      title: message.title,
      subject: message.subject,
      bodyMd: message.bodyMd,
      category: "servizio",
      channels: ["inapp", "email"],
      recipients: recipients.map((recipient) => ({
        type: "user" as const,
        id: recipient.userId,
        name: recipient.name,
        email: recipient.email,
        userId: recipient.userId,
      })),
      audience: { kind: "expense_budget_alert", category: alert.category, monthKey: alert.monthKey },
      createdBy: input?.actorUserId || "sistema",
      processNow: false,
    });

    await createDoc(COLLECTIONS.reminderDispatches, {
      ruleKey: EXPENSE_BUDGET_ALERT_RULE,
      entityType: "expense_budget",
      entityId: alert.dueKey,
      dueKey: alert.dueKey,
      sentAt: new Date().toISOString(),
    });

    await logAudit({
      actorUserId: input?.actorUserId || "",
      actorName: String(input?.actorName || "").trim() || "Sistema",
      action: "spesa.budget-superato",
      entityType: "expense_budget",
      entityId: alert.dueKey,
      summary: `Budget superato per ${alert.label} ${alert.monthLabel}: speso ${euro(alert.spentCents)} su ${euro(alert.budgetCents)} (superamento ${euro(alert.overCents)})`,
      metadata: {
        expenseId: String(input?.expenseId || ""),
        category: alert.category,
        monthKey: alert.monthKey,
        dueKey: alert.dueKey,
        budgetCents: alert.budgetCents,
        spentCents: alert.spentCents,
        overCents: alert.overCents,
        recipients: recipients.length,
        queued: res.queued,
        messageId: res.messageId,
      },
    });

    return {
      alerted: true,
      reason: "sent",
      dueKey: alert.dueKey,
      messageId: res.messageId,
      queued: res.queued,
      recipients: recipients.length,
    };
  } catch (error) {
    const reason = getErrorMessage(error);
    console.warn("[spese] avviso budget:", reason);
    return { alerted: false, reason: "error", dueKey, error: reason };
  }
}

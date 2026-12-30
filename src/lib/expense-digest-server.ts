import "server-only";
import { COLLECTIONS, createDoc, getSetting, listAllDocs, listDocs, where } from "@/lib/firebase/firestore";
import { logAudit } from "./audit";
import {
  EXPENSE_DIGEST_RULE,
  buildExpenseDigest,
  buildExpenseDigestMessage,
  expenseDigestDue,
  normalizeExpenseDigestSettings,
  previousMonthKey,
  resolveExpenseDigestRecipients,
  type ExpenseDigestData,
  type ExpenseDigestRecipient,
  type ExpenseDigestSettings,
} from "./expense-digest";
import { queueBulkMessage } from "./notifications";
import { DEFAULT_BOOTSTRAP_ADMIN_EMAIL } from "./project-defaults";
import { euro, getErrorMessage, todayInRome } from "./utils";

export type ExpenseDigestRunReason = "off" | "not_due" | "already_sent" | "no_recipients" | "sent" | "error";

export type ExpenseDigestRunResult = {
  ran: boolean;
  reason: ExpenseDigestRunReason;
  monthKey: string;
  sent: number;
  messageIds: string[];
  recipients: number;
  count: number;
  totalCents: number;
  error?: string;
};

export type ExpenseDigestSnapshot = {
  settings: ExpenseDigestSettings;
  data: ExpenseDigestData;
  recipients: ExpenseDigestRecipient[];
  today: string;
  monthKey: string;
};

export type ExpenseDigestPreview = ExpenseDigestSnapshot & {
  title: string;
  subject: string;
  bodyMd: string;
};

function roleBootstrapExpected(): boolean {
  return Boolean(String(process.env.BOOTSTRAP_ADMIN_EMAIL || DEFAULT_BOOTSTRAP_ADMIN_EMAIL || "").trim());
}

/** Carica impostazioni, spese del mese precedente e destinatari per anteprima o invio. */
export async function loadExpenseDigestSnapshot(
  now = new Date(),
  settingsOverride?: ExpenseDigestSettings,
): Promise<ExpenseDigestSnapshot> {
  const today = todayInRome(now);
  const settings = settingsOverride || normalizeExpenseDigestSettings(await getSetting<any>("reminders", {}));
  const monthKey = previousMonthKey(today);
  const [expenses, budgets, roleDefinitions, rolePermissionRows, userRoles, users] = await Promise.all([
    listAllDocs(COLLECTIONS.expenses, [], null, 5000),
    getSetting<any>("expense_budgets", {}),
    listAllDocs(COLLECTIONS.roles, [], null, 500),
    listAllDocs(COLLECTIONS.rolePermissions, [], null, 2000),
    listAllDocs(COLLECTIONS.userRoles, [], null, 500),
    listAllDocs(COLLECTIONS.users, [], null, 500),
  ]);
  const data = buildExpenseDigest({ expenses, budgets, month: monthKey, today });
  const recipients = resolveExpenseDigestRecipients({
    userRoles,
    users,
    roleDefinitions,
    rolePermissionRows,
    bootstrapExpected: roleBootstrapExpected(),
  });
  return { settings, data, recipients, today, monthKey };
}

/** Anteprima completa del riepilogo mensile spese, senza inviare nulla. */
export async function loadExpenseDigestPreview(now = new Date()): Promise<ExpenseDigestPreview> {
  const snapshot = await loadExpenseDigestSnapshot(now);
  const message = buildExpenseDigestMessage({ data: snapshot.data });
  return { ...snapshot, title: message.title, subject: message.subject, bodyMd: message.bodyMd };
}

export function expenseDigestErrorResult(error: string, monthKey = ""): ExpenseDigestRunResult {
  return {
    ran: false,
    reason: "error",
    monthKey,
    sent: 0,
    messageIds: [],
    recipients: 0,
    count: 0,
    totalCents: 0,
    error,
  };
}

/**
 * Esegue il riepilogo mensile delle spese se dovuto: controlla opzione attiva
 * e primo giorno del mese, deduplica il mese riepilogato in
 * `reminder_dispatches`, accoda un'email agli utenti con permesso
 * `settings.manage` e registra l'invio nel registro attività. La consegna
 * prosegue con la coda notifiche nel ciclo cron.
 */
export async function runExpenseDigest(now = new Date()): Promise<ExpenseDigestRunResult> {
  const today = todayInRome(now);
  const settings = normalizeExpenseDigestSettings(await getSetting<any>("reminders", {}));
  const monthKey = previousMonthKey(today);
  if (!expenseDigestDue(settings, today)) {
    return {
      ran: false,
      reason: settings.enabled ? "not_due" : "off",
      monthKey,
      sent: 0,
      messageIds: [],
      recipients: 0,
      count: 0,
      totalCents: 0,
    };
  }

  const dispatches = await listDocs(COLLECTIONS.reminderDispatches, [where("ruleKey", "==", EXPENSE_DIGEST_RULE)], null, 50);
  if (dispatches.some((row) => row.entityId === monthKey || row.dueKey === monthKey)) {
    return {
      ran: false,
      reason: "already_sent",
      monthKey,
      sent: 0,
      messageIds: [],
      recipients: 0,
      count: 0,
      totalCents: 0,
    };
  }

  const snapshot = await loadExpenseDigestSnapshot(now, settings);
  const data = snapshot.data;
  const recipients = snapshot.recipients;
  if (!recipients.length) {
    return {
      ran: false,
      reason: "no_recipients",
      monthKey,
      sent: 0,
      messageIds: [],
      recipients: 0,
      count: data.count,
      totalCents: data.totalCents,
    };
  }

  const message = buildExpenseDigestMessage({ data });
  const res = await queueBulkMessage({
    title: message.title,
    subject: message.subject,
    bodyMd: message.bodyMd,
    category: "servizio",
    channels: ["email"],
    recipients: recipients.map((recipient) => ({
      type: "user" as const,
      id: recipient.userId,
      name: recipient.name,
      email: recipient.email,
      userId: recipient.userId,
    })),
    audience: { kind: "expense_digest", monthKey },
    createdBy: "sistema",
    processNow: false,
  });

  await createDoc(COLLECTIONS.reminderDispatches, {
    ruleKey: EXPENSE_DIGEST_RULE,
    entityType: "month",
    entityId: monthKey,
    dueKey: monthKey,
    sentAt: new Date().toISOString(),
  });

  await logAudit({
    actorName: "Sistema",
    action: "spesa.digest-mensile",
    entityType: "message",
    entityId: res.messageId || monthKey,
    summary: `Riepilogo mensile spese ${data.monthLabel} inviato a ${recipients.length} amministratori (${data.count} movimenti, ${euro(data.totalCents)})`,
    metadata: {
      monthKey,
      recipients: recipients.length,
      count: data.count,
      totalCents: data.totalCents,
      messages: 1,
    },
  });

  return {
    ran: true,
    reason: "sent",
    monthKey,
    sent: res.queued,
    messageIds: [res.messageId],
    recipients: recipients.length,
    count: data.count,
    totalCents: data.totalCents,
  };
}

/** Traduce l'esito del riepilogo spese in una voce breve per il riepilogo del ciclo cron. */
export function expenseDigestOutcomeLabel(result: ExpenseDigestRunResult): string {
  if (result.ran) return `inviato a ${result.recipients} amministratori (${result.sent} consegne in coda)`;
  switch (result.reason) {
    case "off":
      return "disattivato";
    case "not_due":
      return "non dovuto";
    case "already_sent":
      return "già inviato questo mese";
    case "no_recipients":
      return "nessun destinatario con permesso impostazioni";
    default:
      return result.error ? `errore (${getErrorMessage(result.error)})` : "errore";
  }
}

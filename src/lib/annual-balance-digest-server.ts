import "server-only";
import { COLLECTIONS, createDoc, getSetting, listAllDocs, listDocs, where } from "@/lib/firebase/firestore";
import { logAudit } from "./audit";
import {
  ANNUAL_BALANCE_DIGEST_RULE,
  annualBalanceDigestDue,
  buildAnnualBalanceDigest,
  buildAnnualBalanceDigestMessage,
  normalizeAnnualBalanceDigestSettings,
  previousYearKey,
  resolveAnnualBalanceDigestRecipients,
  type AnnualBalanceDigestSettings,
} from "./annual-balance-digest";
import type { AnnualBalance } from "./annual-balance";
import type { ExpenseDigestRecipient } from "./expense-digest";
import { queueBulkMessage } from "./notifications";
import { loadPrimaNota } from "./prima-nota-server";
import { DEFAULT_BOOTSTRAP_ADMIN_EMAIL } from "./project-defaults";
import { euro, getErrorMessage, todayInRome } from "./utils";

export type AnnualBalanceDigestRunReason = "off" | "not_due" | "already_sent" | "no_recipients" | "sent" | "error";

export type AnnualBalanceDigestRunResult = {
  ran: boolean;
  reason: AnnualBalanceDigestRunReason;
  year: string;
  sent: number;
  messageIds: string[];
  recipients: number;
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
  error?: string;
};

export type AnnualBalanceDigestSnapshot = {
  settings: AnnualBalanceDigestSettings;
  balance: AnnualBalance;
  recipients: ExpenseDigestRecipient[];
  today: string;
  year: string;
};

function roleBootstrapExpected(): boolean {
  return Boolean(String(process.env.BOOTSTRAP_ADMIN_EMAIL || DEFAULT_BOOTSTRAP_ADMIN_EMAIL || "").trim());
}

/** Carica impostazioni, prima nota, spese e destinatari per il bilancio annuale. */
export async function loadAnnualBalanceDigestSnapshot(
  now = new Date(),
  settingsOverride?: AnnualBalanceDigestSettings,
): Promise<AnnualBalanceDigestSnapshot> {
  const today = todayInRome(now);
  const settings = settingsOverride || normalizeAnnualBalanceDigestSettings(await getSetting<any>("reminders", {}));
  const year = previousYearKey(today);
  const [primaNotaResult, expenses, roleDefinitions, rolePermissionRows, userRoles, users] = await Promise.all([
    loadPrimaNota({}),
    listAllDocs(COLLECTIONS.expenses, [], null, 5000),
    listAllDocs(COLLECTIONS.roles, [], null, 500),
    listAllDocs(COLLECTIONS.rolePermissions, [], null, 2000),
    listAllDocs(COLLECTIONS.userRoles, [], null, 500),
    listAllDocs(COLLECTIONS.users, [], null, 500),
  ]);
  const balance = buildAnnualBalanceDigest({
    year,
    primaNotaRows: primaNotaResult?.primaNota?.rows || [],
    expenses,
    today,
  });
  const recipients = resolveAnnualBalanceDigestRecipients({
    userRoles,
    users,
    roleDefinitions,
    rolePermissionRows,
    bootstrapExpected: roleBootstrapExpected(),
  });
  return { settings, balance, recipients, today, year: balance.year };
}

export function annualBalanceDigestErrorResult(error: string, year = ""): AnnualBalanceDigestRunResult {
  return {
    ran: false,
    reason: "error",
    year,
    sent: 0,
    messageIds: [],
    recipients: 0,
    incomeCents: 0,
    expenseCents: 0,
    balanceCents: 0,
    error,
  };
}

/**
 * Esegue l'invio del bilancio annuale se dovuto: controlla opzione attiva e
 * primo gennaio, deduplica l'anno riepilogato in `reminder_dispatches`,
 * accoda un'email agli utenti con permesso `settings.manage` e registra
 * l'invio nel registro attività. La consegna prosegue con la coda notifiche
 * nel ciclo cron.
 */
export async function runAnnualBalanceDigest(now = new Date()): Promise<AnnualBalanceDigestRunResult> {
  const today = todayInRome(now);
  const settings = normalizeAnnualBalanceDigestSettings(await getSetting<any>("reminders", {}));
  const year = previousYearKey(today);
  if (!annualBalanceDigestDue(settings, today)) {
    return {
      ran: false,
      reason: settings.enabled ? "not_due" : "off",
      year,
      sent: 0,
      messageIds: [],
      recipients: 0,
      incomeCents: 0,
      expenseCents: 0,
      balanceCents: 0,
    };
  }

  const dispatches = await listDocs(
    COLLECTIONS.reminderDispatches,
    [where("ruleKey", "==", ANNUAL_BALANCE_DIGEST_RULE)],
    null,
    50,
  );
  if (dispatches.some((row) => row.entityId === year || row.dueKey === year)) {
    return {
      ran: false,
      reason: "already_sent",
      year,
      sent: 0,
      messageIds: [],
      recipients: 0,
      incomeCents: 0,
      expenseCents: 0,
      balanceCents: 0,
    };
  }

  const snapshot = await loadAnnualBalanceDigestSnapshot(now, settings);
  const balance = snapshot.balance;
  const recipients = snapshot.recipients;
  if (!recipients.length) {
    return {
      ran: false,
      reason: "no_recipients",
      year: balance.year,
      sent: 0,
      messageIds: [],
      recipients: 0,
      incomeCents: balance.incomeCents,
      expenseCents: balance.expenseCents,
      balanceCents: balance.balanceCents,
    };
  }

  const message = buildAnnualBalanceDigestMessage({ balance });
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
    audience: { kind: "annual_balance_digest", year: balance.year },
    createdBy: "sistema",
    processNow: false,
  });

  await createDoc(COLLECTIONS.reminderDispatches, {
    ruleKey: ANNUAL_BALANCE_DIGEST_RULE,
    entityType: "year",
    entityId: balance.year,
    dueKey: balance.year,
    sentAt: new Date().toISOString(),
  });

  await logAudit({
    actorName: "Sistema",
    action: "spesa.bilancio-annuale",
    entityType: "message",
    entityId: res.messageId || balance.year,
    summary: `Bilancio annuale ${balance.year} inviato a ${recipients.length} amministratori (incassi ${euro(balance.incomeCents)}, spese ${euro(balance.expenseCents)}, saldo ${euro(balance.balanceCents)})`,
    metadata: {
      year: balance.year,
      recipients: recipients.length,
      incomeCents: balance.incomeCents,
      expenseCents: balance.expenseCents,
      balanceCents: balance.balanceCents,
      messages: 1,
    },
  });

  return {
    ran: true,
    reason: "sent",
    year: balance.year,
    sent: res.queued,
    messageIds: [res.messageId],
    recipients: recipients.length,
    incomeCents: balance.incomeCents,
    expenseCents: balance.expenseCents,
    balanceCents: balance.balanceCents,
  };
}

/** Traduce l'esito del bilancio annuale in una voce breve per il riepilogo del ciclo cron. */
export function annualBalanceDigestOutcomeLabel(result: AnnualBalanceDigestRunResult): string {
  if (result.ran) return `inviato a ${result.recipients} amministratori (${result.sent} consegne in coda)`;
  switch (result.reason) {
    case "off":
      return "disattivato";
    case "not_due":
      return "non dovuto";
    case "already_sent":
      return "già inviato per questo anno";
    case "no_recipients":
      return "nessun destinatario con permesso impostazioni";
    default:
      return result.error ? `errore (${getErrorMessage(result.error)})` : "errore";
  }
}

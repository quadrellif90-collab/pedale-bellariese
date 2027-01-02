import "server-only";
import { annualBalanceDigestErrorResult, runAnnualBalanceDigest, type AnnualBalanceDigestRunResult } from "./annual-balance-digest-server";
import { runScheduledBackupIfDue, type ScheduledBackupOutcome } from "./backup-server";
import { emptyEventReminderResult, runEventReminders, type EventReminderRunResult } from "./event-reminders-server";
import { expenseDigestErrorResult, runExpenseDigest, type ExpenseDigestRunResult } from "./expense-digest-server";
import { cleanupStaleImportFiles } from "./import";
import { processQueue, releaseScheduledMessages } from "./notifications";
import { purgeExpiredRateLimits } from "./rate-limit";
import { runReminders } from "./reminders";
import { runStaffDigest, staffDigestErrorResult, type StaffDigestRunResult } from "./staff-digest-server";
import { snapshotClosedCampaigns } from "./order-flow-server";
import { getErrorMessage } from "./utils";
import { cronCycleErrors } from "./cron-cycle-result";

export type CronCycleResult = {
  /** Falso se un sotto-job (backup, digest, snapshot) è fallito: niente verde falso. */
  ok: boolean;
  errors: string[];
  released: number;
  reminders: Awaited<ReturnType<typeof runReminders>>;
  eventReminders: EventReminderRunResult;
  staffDigest: StaffDigestRunResult;
  expenseDigest: ExpenseDigestRunResult;
  annualBalanceDigest: AnnualBalanceDigestRunResult;
  processed: Awaited<ReturnType<typeof processQueue>>;
  importCleanup: { batches: number; files: number };
  rateLimitPurge: number;
  backup: ScheduledBackupOutcome;
  orderSnapshots: Awaited<ReturnType<typeof snapshotClosedCampaigns>>;
  at: string;
};

/**
 * Un ciclo completo del gestionale: messaggi programmati, promemoria, digest
 * settimanale staff, riepilogo mensile spese, bilancio annuale, coda di invio,
 * pulizia dei file import e dei contatori scaduti, backup pianificato. Lo usano sia
 * `/api/cron/run` (Cloud Scheduler, GitHub Actions o cron esterno) sia il
 * pulsante «Esegui ciclo ora» in Impostazioni → Sistema.
 */
export async function runCronCycle(): Promise<CronCycleResult> {
  const released = await releaseScheduledMessages();
  const reminders = await runReminders();
  const eventReminders = await runEventReminders().catch((error) => {
    console.warn("[cron] promemoria eventi:", getErrorMessage(error));
    return emptyEventReminderResult(getErrorMessage(error));
  });
  const staffDigest = await runStaffDigest().catch((error) => {
    console.warn("[cron] digest staff:", getErrorMessage(error));
    return staffDigestErrorResult(getErrorMessage(error));
  });
  const expenseDigest = await runExpenseDigest().catch((error) => {
    console.warn("[cron] riepilogo spese:", getErrorMessage(error));
    return expenseDigestErrorResult(getErrorMessage(error));
  });
  const annualBalanceDigest = await runAnnualBalanceDigest().catch((error) => {
    console.warn("[cron] bilancio annuale:", getErrorMessage(error));
    return annualBalanceDigestErrorResult(getErrorMessage(error));
  });
  const processed = await processQueue(60);
  const importCleanup = await cleanupStaleImportFiles(7).catch((error) => {
    console.warn("[cron] pulizia import:", getErrorMessage(error));
    return { batches: 0, files: 0 };
  });
  const rateLimitPurge = await purgeExpiredRateLimits().catch(() => 0);
  const orderSnapshots = await snapshotClosedCampaigns().catch((error) => {
    console.warn("[cron] snapshot vestiario:", getErrorMessage(error));
    return { checked: 0, created: 0, errors: [getErrorMessage(error)] };
  });
  const backup = await runScheduledBackupIfDue().catch((error) => {
    console.warn("[cron] backup:", getErrorMessage(error));
    return { ran: false, ok: false, message: getErrorMessage(error) };
  });
  const errors = cronCycleErrors({ backup, eventReminders, staffDigest, expenseDigest, annualBalanceDigest, orderSnapshots });
  return { ok: errors.length === 0, errors, released, reminders, eventReminders, staffDigest, expenseDigest, annualBalanceDigest, processed, importCleanup, rateLimitPurge, backup, orderSnapshots, at: new Date().toISOString() };
}

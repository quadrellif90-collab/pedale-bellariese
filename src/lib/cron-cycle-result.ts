/**
 * Esito complessivo di un ciclo cron: un sotto-job fallito (backup
 * pianificato, digest, promemoria eventi, snapshot ordini) rende il ciclo
 * non riuscito, così GitHub Actions e «Esegui ciclo ora» non mostrano verde
 * quando una parte è andata male. Funzione pura, testabile senza server.
 */

export type CronCycleErrorSource = {
  backup?: { ok: boolean; message: string } | null;
  eventReminders?: { error?: string } | null;
  staffDigest?: { error?: string } | null;
  expenseDigest?: { error?: string } | null;
  annualBalanceDigest?: { error?: string } | null;
  orderSnapshots?: { errors?: string[] } | null;
};

/** Elenco leggibile degli errori del ciclo; vuoto se tutto è riuscito. */
export function cronCycleErrors(cycle: CronCycleErrorSource): string[] {
  const errors: string[] = [];
  if (cycle.backup && !cycle.backup.ok) errors.push(`backup pianificato: ${cycle.backup.message}`);
  if (cycle.eventReminders?.error) errors.push(`promemoria eventi: ${cycle.eventReminders.error}`);
  if (cycle.staffDigest?.error) errors.push(`digest staff: ${cycle.staffDigest.error}`);
  if (cycle.expenseDigest?.error) errors.push(`riepilogo spese: ${cycle.expenseDigest.error}`);
  if (cycle.annualBalanceDigest?.error) errors.push(`bilancio annuale: ${cycle.annualBalanceDigest.error}`);
  for (const error of cycle.orderSnapshots?.errors || []) {
    if (error) errors.push(`snapshot vestiario: ${error}`);
  }
  return errors;
}

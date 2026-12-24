/**
 * Regole pure per la presa in carico delle consegne in coda (`message_deliveries`).
 * Le consegne passano da `in_coda` a `in_corso` (claim atomico) prima dell'invio,
 * così due processi concorrenti (cron e «Esegui ciclo ora») non inviano la stessa
 * consegna due volte. Un processo caduto lascia la riga in `in_corso`: dopo questa
 * soglia torna in coda.
 */
export const DELIVERY_CLAIM_TTL_MS = 15 * 60 * 1000;

/** Vero se la data di presa in carico manca o è più vecchia della soglia. */
export function isStaleClaim(claimedAt: unknown, now = Date.now()): boolean {
  const time = typeof claimedAt === "string" ? Date.parse(claimedAt) : NaN;
  if (!Number.isFinite(time)) return true;
  return now - time > DELIVERY_CLAIM_TTL_MS;
}

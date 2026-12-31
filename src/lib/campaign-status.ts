/**
 * Stato delle comunicazioni programmate: funzioni pure per capire se un
 * messaggio è programmato e annullabile, se è già annullato e se è pronto per
 * il rilascio alla data prevista. Nessun accesso a Firestore.
 */

function cleanStatus(value: any): string {
  return String(value ?? "").trim().toLowerCase();
}

/** Vero se la comunicazione è in stato programmata. */
export function isScheduledMessage(message: any): boolean {
  return cleanStatus(message?.status) === "programmata";
}

/** Vero se la comunicazione è stata annullata. */
export function isCancelledMessage(message: any): boolean {
  return cleanStatus(message?.status) === "annullata";
}

/** Vero se la comunicazione è in stato programmata e può essere annullata. */
export function canCancelScheduledMessage(message: any): boolean {
  return isScheduledMessage(message);
}

/**
 * Vero se la comunicazione programmata non è annullata ed è già arrivata alla
 * data di invio (`scheduledAt`): il rilascio programmato la ignora se falsa.
 */
export function isScheduledMessageDue(message: any, now: number | string | Date = Date.now()): boolean {
  if (!isScheduledMessage(message) || isCancelledMessage(message)) return false;
  const rawScheduled = message?.scheduledAt;
  if (!rawScheduled) return false;
  const scheduledMs = new Date(rawScheduled).getTime();
  if (!Number.isFinite(scheduledMs)) return false;
  const nowMs = now instanceof Date ? now.getTime() : typeof now === "number" ? now : new Date(now).getTime();
  return Number.isFinite(nowMs) && scheduledMs <= nowMs;
}

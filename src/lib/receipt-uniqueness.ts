/**
 * Unicità dei numeri ricevuta: normalizza il numero in una chiave stabile,
 * calcola l'id deterministico del documento di vincolo (`receipt_claims`) e
 * assegna il numero dentro una transazione applicativa con controllo dei
 * pagamenti esistenti, creazione del vincolo persistente e retry in caso di
 * collisione. Nessun accesso a Firestore, coperto dai test unitari.
 */

import { createHash } from "node:crypto";
import {
  nextReceiptNumber,
  normalizeReceiptNumbering,
  parseReceiptSequence,
  receiptNumberBase,
} from "./receipt-numbering";

export const DEFAULT_RECEIPT_RETRY_ATTEMPTS = 5;
const MAX_CANDIDATE_SKIPS = 100;

export class ReceiptDuplicateError extends Error {
  readonly receiptNo: string;
  constructor(receiptNo: string) {
    super(`Numero ricevuta ${receiptNo} già utilizzato.`);
    this.name = "ReceiptDuplicateError";
    this.receiptNo = receiptNo;
  }
}

export class ReceiptClaimCollisionError extends Error {
  constructor(message = "Conflitto nel numero ricevuta.") {
    super(message);
    this.name = "ReceiptClaimCollisionError";
  }
}

/** Chiave normalizzata del numero ricevuta: spazi esterni rimossi, resto invariato. */
export function normalizeReceiptNumberKey(value: any): string {
  return String(value ?? "").trim();
}

/** Id deterministico del documento di vincolo per un numero ricevuta. */
export function receiptClaimDocumentId(receiptNo: any): string {
  const key = normalizeReceiptNumberKey(receiptNo);
  if (!key) return "";
  const hash = createHash("sha256").update(key, "utf8").digest("hex");
  return `rcpt_${hash}`;
}

/** Vero per un conflitto di scrittura del vincolo o per una transazione annullata da Firestore. */
export function isReceiptClaimConflict(error: any): boolean {
  if (!error) return false;
  if (error instanceof ReceiptDuplicateError) return false;
  if (error instanceof ReceiptClaimCollisionError) return true;
  if (error?.name === "ReceiptClaimCollisionError") return true;
  const code = String(error?.code ?? error?.status ?? "").trim().toLowerCase();
  if (code === "6" || code === "already-exists" || code === "already_exists") return true;
  if (code === "10" || code === "aborted") return true;
  const details = String(error?.details || error?.message || "");
  return /ALREADY_EXISTS|already exists/i.test(details);
}

export type ReceiptClaimData = {
  receiptNo: string;
  paymentId: string;
  year: string;
  assigned: boolean;
  source: "auto" | "manual";
  createdAt: string;
};

export type ReceiptAssignmentStore = {
  getReceiptSettings(): Promise<any>;
  getReceiptCounter(): Promise<any>;
  listReceiptNumbers(base: string): Promise<string[]>;
  findPaymentsByReceiptNo(receiptNo: string): Promise<Array<{ id?: string; receiptNo?: string }>>;
  getReceiptClaim(claimId: string): Promise<any | null>;
  createReceiptClaim(claimId: string, data: ReceiptClaimData): Promise<void> | void;
  setReceiptCounter(value: Record<string, any>): Promise<void> | void;
};

export type ReceiptAssignmentInput = {
  year: string;
  receiptNo?: any;
  paymentId?: string;
  nowIso?: string;
};

export type ReceiptAssignmentResult = {
  receiptNo: string;
  assigned: boolean;
  claimId: string;
  paymentId: string;
  source: "auto" | "manual";
};

/**
 * Un singolo tentativo di assegnazione: legge impostazioni, contatore, numeri
 * esistenti e vincolo, poi crea il vincolo persistente e aggiorna il contatore.
 * Tutte le letture precedono le scritture, come richiesto da Firestore.
 */
export async function executeReceiptAssignment(
  store: ReceiptAssignmentStore,
  input: ReceiptAssignmentInput,
): Promise<ReceiptAssignmentResult> {
  const year = String(input?.year ?? "").trim();
  if (!/^\d{4}$/.test(year)) throw new Error("Anno della ricevuta non valido.");
  const paymentId = String(input?.paymentId ?? "").trim();
  const nowIso = String(input?.nowIso ?? "").trim() || new Date().toISOString();
  const settings = normalizeReceiptNumbering(await store.getReceiptSettings());
  const counterValue = (await store.getReceiptCounter()) || {};
  const byYear: Record<string, number> =
    counterValue.byYear && typeof counterValue.byYear === "object" ? { ...counterValue.byYear } : {};
  const currentLast = settings.yearlyReset
    ? Number(byYear[year] || 0)
    : Number(counterValue.globalLast || 0);
  const nextCounter: Record<string, any> = {
    byYear,
    globalLast: Number(counterValue.globalLast || 0),
    updatedAt: nowIso,
  };

  const provided = normalizeReceiptNumberKey(input?.receiptNo);
  if (provided) {
    const claimId = receiptClaimDocumentId(provided);
    if (!claimId) throw new Error("Numero ricevuta non valido.");
    const claim = await store.getReceiptClaim(claimId);
    const claimOwner = String(claim?.paymentId ?? "").trim();
    const claimOwnedByPayment = Boolean(claim && paymentId && claimOwner === paymentId);
    if (claim && !claimOwnedByPayment) throw new ReceiptDuplicateError(provided);
    const existingPayments = await store.findPaymentsByReceiptNo(provided);
    const duplicatePayment = existingPayments.some((row) => String(row?.id ?? "").trim() !== paymentId);
    if (duplicatePayment) throw new ReceiptDuplicateError(provided);
    const sequence = parseReceiptSequence(provided, settings, year);
    let counterChanged = false;
    if (sequence && sequence > currentLast) {
      if (settings.yearlyReset) byYear[year] = sequence;
      else nextCounter.globalLast = sequence;
      counterChanged = true;
    }
    if (!claimOwnedByPayment) {
      store.createReceiptClaim(claimId, {
        receiptNo: provided,
        paymentId,
        year,
        assigned: false,
        source: "manual",
        createdAt: nowIso,
      });
    }
    if (counterChanged) store.setReceiptCounter(nextCounter);
    return { receiptNo: provided, assigned: false, claimId, paymentId, source: "manual" };
  }

  const base = receiptNumberBase(settings, year);
  const existingNumbers = await store.listReceiptNumbers(base);
  const lastNumbers: any[] = [...existingNumbers, currentLast];
  for (let step = 0; step < MAX_CANDIDATE_SKIPS; step += 1) {
    const next = nextReceiptNumber({
      ...settings,
      year,
      lastNumbers,
    });
    if (next.ok === false) throw new Error(next.error);
    const claimId = receiptClaimDocumentId(next.receiptNo);
    if (!claimId) throw new Error("Numero ricevuta non valido.");
    const claim = await store.getReceiptClaim(claimId);
    const claimOwner = String(claim?.paymentId ?? "").trim();
    const claimOwnedByPayment = Boolean(claim && paymentId && claimOwner === paymentId);
    if (claim && !claimOwnedByPayment) {
      lastNumbers.push(next.number);
      continue;
    }
    if (settings.yearlyReset) byYear[year] = next.number;
    else nextCounter.globalLast = next.number;
    if (!claimOwnedByPayment) {
      store.createReceiptClaim(claimId, {
        receiptNo: next.receiptNo,
        paymentId,
        year,
        assigned: true,
        source: "auto",
        createdAt: nowIso,
      });
    }
    store.setReceiptCounter(nextCounter);
    return {
      receiptNo: next.receiptNo,
      assigned: true,
      claimId,
      paymentId,
      source: "auto",
    };
  }
  throw new Error("Impossibile assegnare un numero ricevuta univoco: troppe collisioni consecutive.");
}

/**
 * Esegue un tentativo di transazione e lo ripete, con un numero limitato di
 * tentativi, quando il vincolo viene creato in concorrenza o Firestore annulla
 * la transazione. Un numero manuale già usato termina subito con errore.
 */
export async function runWithReceiptRetry<T>(
  attempt: () => Promise<T>,
  options: { maxAttempts?: number } = {},
): Promise<T> {
  const requested = Math.trunc(Number(options?.maxAttempts ?? DEFAULT_RECEIPT_RETRY_ATTEMPTS));
  const maxAttempts = Number.isFinite(requested) && requested > 0 ? Math.min(20, requested) : DEFAULT_RECEIPT_RETRY_ATTEMPTS;
  for (let attemptNumber = 1; attemptNumber <= maxAttempts; attemptNumber += 1) {
    try {
      return await attempt();
    } catch (error) {
      if (!isReceiptClaimConflict(error)) throw error;
    }
  }
  throw new ReceiptClaimCollisionError(
    `Numero ricevuta non assegnato dopo ${maxAttempts} tentativi per collisione.`,
  );
}

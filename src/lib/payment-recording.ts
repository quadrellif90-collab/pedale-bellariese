import "server-only";
import type { Transaction } from "firebase-admin/firestore";
import { col, docRef, FieldValue, runTransaction, COLLECTIONS } from "@/lib/firebase/firestore";
import {
  executeAdminPaymentTransaction,
  type AdminPaymentInput,
  type AdminPaymentResult,
  type AdminPaymentStore,
  type PaymentTargetType,
} from "@/lib/payment-balance";
import {
  nextReceiptNumber,
  normalizeReceiptNumbering,
  parseReceiptSequence,
  receiptNumberBase,
} from "@/lib/receipt-numbering";
import { parseDateFlexible, todayInRome } from "@/lib/utils";

/**
 * Assegna il numero ricevuta dentro una transazione Firestore: usa il numero
 * indicato (allineando il contatore se più alto) oppure calcola il prossimo
 * progressivo dell'anno da `settings/receipts` e `settings/receipt_counter`.
 */
export async function assignReceiptNumberInTransaction(
  tx: Transaction,
  data: Record<string, any>,
): Promise<{ receiptNo: string; assigned: boolean }> {
  const paidOn = parseDateFlexible(data.paidOn) || todayInRome();
  const year = paidOn.slice(0, 4) || todayInRome().slice(0, 4);
  const provided = String(data.receiptNo || "").trim();
  const configRef = docRef("settings", "receipts");
  const counterRef = docRef("settings", "receipt_counter");
  const configSnap = await tx.get(configRef);
  const rawConfig = configSnap.exists ? configSnap.data()?.value || {} : {};
  const settings = normalizeReceiptNumbering(rawConfig);
  const counterSnap = await tx.get(counterRef);
  const counterValue = counterSnap.exists ? counterSnap.data()?.value || {} : {};
  const byYear: Record<string, number> =
    counterValue.byYear && typeof counterValue.byYear === "object" ? { ...counterValue.byYear } : {};
  const currentLast = settings.yearlyReset
    ? Number(byYear[year] || 0)
    : Number(counterValue.globalLast || 0);
  let receiptNo = provided;
  let assigned = false;
  let nextCounter: Record<string, any> | null = null;
  if (provided) {
    receiptNo = provided;
    const sequence = parseReceiptSequence(provided, settings, year);
    if (sequence && sequence > currentLast) {
      if (settings.yearlyReset) byYear[year] = sequence;
      const globalLast = settings.yearlyReset ? Number(counterValue.globalLast || 0) : sequence;
      nextCounter = { byYear, globalLast, updatedAt: new Date().toISOString() };
    }
  } else {
    const base = receiptNumberBase(settings, year);
    const existingNumbers: string[] = [];
    const snapshot = await tx.get(
      col(COLLECTIONS.payments)
        .where("receiptNo", ">=", base)
        .where("receiptNo", "<", `${base}\uf8ff`)
        .orderBy("receiptNo", "desc")
        .limit(100),
    );
    for (const doc of snapshot.docs) {
      const number = String(doc.data()?.receiptNo || "").trim();
      if (number) existingNumbers.push(number);
    }
    const next = nextReceiptNumber({
      ...settings,
      year,
      lastNumbers: [...existingNumbers, currentLast],
    });
    if (next.ok === false) throw new Error(next.error);
    receiptNo = next.receiptNo;
    assigned = true;
    if (settings.yearlyReset) byYear[year] = next.number;
    const globalLast = settings.yearlyReset ? Number(counterValue.globalLast || 0) : next.number;
    nextCounter = { byYear, globalLast, updatedAt: new Date().toISOString() };
  }
  if (nextCounter) tx.set(counterRef, { value: nextCounter });
  return { receiptNo, assigned };
}

/**
 * Crea il pagamento in una transazione: se manca il numero ricevuta assegna il
 * prossimo progressivo dell'anno, aggiornando `settings/receipt_counter`.
 */
export async function createPaymentWithReceiptNumber(
  data: Record<string, any>,
  opts: { id?: string } = {},
): Promise<{ id: string; receiptNo: string; assigned: boolean }> {
  const paymentRef = opts.id ? docRef(COLLECTIONS.payments, opts.id) : docRef(COLLECTIONS.payments);
  let receiptNo = "";
  let assigned = false;
  await runTransaction(async (tx) => {
    const result = await assignReceiptNumberInTransaction(tx, data);
    receiptNo = result.receiptNo;
    assigned = result.assigned;
    tx.set(paymentRef, {
      ...data,
      receiptNo,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  return { id: paymentRef.id, receiptNo, assigned };
}

function paymentTargetPath(targetType: PaymentTargetType): string {
  if (targetType === "membership") return COLLECTIONS.memberships;
  if (targetType === "clothing_order") return COLLECTIONS.clothingOrders;
  return COLLECTIONS.eventRegistrations;
}

function createTransactionPaymentStore(tx: Transaction): AdminPaymentStore {
  return {
    async getPayment(id: string) {
      const snap = await tx.get(docRef(COLLECTIONS.payments, id));
      return snap.exists ? { id: snap.id, ...snap.data() } : null;
    },
    async getTarget(targetType: PaymentTargetType, targetId: string) {
      const snap = await tx.get(docRef(paymentTargetPath(targetType), targetId));
      return snap.exists ? { id: snap.id, ...snap.data() } : null;
    },
    async getEvent(eventId: string) {
      const snap = await tx.get(docRef(COLLECTIONS.events, eventId));
      return snap.exists ? { id: snap.id, ...snap.data() } : null;
    },
    async listPaymentsForTarget(targetId: string) {
      const snap = await tx.get(col(COLLECTIONS.payments).where("targetId", "==", targetId).limit(500));
      return snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    },
    async assignReceipt(data: Record<string, any>) {
      return assignReceiptNumberInTransaction(tx, data);
    },
    setPayment(id: string, data: Record<string, any>) {
      const ref = id ? docRef(COLLECTIONS.payments, id) : docRef(COLLECTIONS.payments);
      tx.set(ref, {
        ...data,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    },
    updateTarget(targetType: PaymentTargetType, targetId: string, patch: Record<string, any>) {
      tx.update(docRef(paymentTargetPath(targetType), targetId), {
        ...patch,
        updatedAt: FieldValue.serverTimestamp(),
      });
    },
    newPaymentId() {
      return docRef(COLLECTIONS.payments).id;
    },
  };
}

/**
 * Registra in un'unica transazione Firestore il pagamento e l'aggiornamento
 * dello stato di tesseramento, ordine o iscrizione, calcolando il residuo dai
 * dati persistiti. Con una chiave di richiesta valida il documento pagamento
 * ha id deterministico e le richieste duplicate non registrano due volte.
 */
export async function recordAdminPaymentWithReceiptNumber(input: AdminPaymentInput): Promise<AdminPaymentResult> {
  let result: AdminPaymentResult | null = null;
  await runTransaction(async (tx) => {
    result = await executeAdminPaymentTransaction(createTransactionPaymentStore(tx), input);
  });
  if (!result) throw new Error("Pagamento non registrato.");
  return result;
}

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
  executeReceiptAssignment,
  runWithReceiptRetry,
  type ReceiptAssignmentStore,
} from "@/lib/receipt-uniqueness";
import { parseDateFlexible, todayInRome } from "@/lib/utils";

function createReceiptAssignmentStore(tx: Transaction): ReceiptAssignmentStore {
  return {
    async getReceiptSettings() {
      const snap = await tx.get(docRef("settings", "receipts"));
      return snap.exists ? snap.data()?.value || {} : {};
    },
    async getReceiptCounter() {
      const snap = await tx.get(docRef("settings", "receipt_counter"));
      return snap.exists ? snap.data()?.value || {} : {};
    },
    async listReceiptNumbers(base: string) {
      const snapshot = await tx.get(
        col(COLLECTIONS.payments)
          .where("receiptNo", ">=", base)
          .where("receiptNo", "<", `${base}\uf8ff`)
          .orderBy("receiptNo", "desc")
          .limit(100),
      );
      const numbers: string[] = [];
      for (const doc of snapshot.docs) {
        const number = String(doc.data()?.receiptNo || "").trim();
        if (number) numbers.push(number);
      }
      return numbers;
    },
    async findPaymentsByReceiptNo(receiptNo: string) {
      const snapshot = await tx.get(
        col(COLLECTIONS.payments).where("receiptNo", "==", receiptNo).limit(10),
      );
      return snapshot.docs.map((doc) => ({ id: doc.id, receiptNo: String(doc.data()?.receiptNo || "") }));
    },
    async getReceiptClaim(claimId: string) {
      const snap = await tx.get(docRef(COLLECTIONS.receiptClaims, claimId));
      return snap.exists ? { id: snap.id, ...snap.data() } : null;
    },
    createReceiptClaim(claimId: string, data) {
      tx.create(docRef(COLLECTIONS.receiptClaims, claimId), data);
    },
    setReceiptCounter(value: Record<string, any>) {
      tx.set(docRef("settings", "receipt_counter"), { value });
    },
  };
}

/**
 * Assegna il numero ricevuta dentro una transazione Firestore: usa il numero
 * indicato (allineando il contatore se più alto) oppure calcola il prossimo
 * progressivo dell'anno da `settings/receipts`, `settings/receipt_counter`, dai
 * pagamenti esistenti e dal vincolo persistente in `receipt_claims`.
 */
export async function assignReceiptNumberInTransaction(
  tx: Transaction,
  data: Record<string, any>,
  opts: { paymentId?: string } = {},
): Promise<{ receiptNo: string; assigned: boolean }> {
  const paidOn = parseDateFlexible(data.paidOn) || todayInRome();
  const year = paidOn.slice(0, 4) || todayInRome().slice(0, 4);
  const result = await executeReceiptAssignment(createReceiptAssignmentStore(tx), {
    year,
    receiptNo: data.receiptNo,
    paymentId: opts.paymentId,
  });
  return { receiptNo: result.receiptNo, assigned: result.assigned };
}

async function runReceiptTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return runWithReceiptRetry(() => runTransaction(fn));
}

/**
 * Crea il pagamento in una transazione: se manca il numero ricevuta assegna il
 * prossimo progressivo dell'anno, aggiornando `settings/receipt_counter` e
 * creando il vincolo univoco del numero. In caso di collisione la transazione
 * viene ripetuta con un nuovo numero; un numero manuale già usato viene rifiutato.
 */
export async function createPaymentWithReceiptNumber(
  data: Record<string, any>,
  opts: { id?: string } = {},
): Promise<{ id: string; receiptNo: string; assigned: boolean }> {
  const paymentRef = opts.id ? docRef(COLLECTIONS.payments, opts.id) : docRef(COLLECTIONS.payments);
  const result = await runReceiptTransaction(async (tx) => {
    const receipt = await assignReceiptNumberInTransaction(tx, data, { paymentId: paymentRef.id });
    tx.set(paymentRef, {
      ...data,
      receiptNo: receipt.receiptNo,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return receipt;
  });
  return { id: paymentRef.id, receiptNo: result.receiptNo, assigned: result.assigned };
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
    async assignReceipt(data: Record<string, any>, paymentId?: string) {
      return assignReceiptNumberInTransaction(tx, data, { paymentId });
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
  return runReceiptTransaction((tx) => executeAdminPaymentTransaction(createTransactionPaymentStore(tx), input));
}

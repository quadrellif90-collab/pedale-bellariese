import "server-only";
import type { Transaction } from "firebase-admin/firestore";
import { col, docRef, FieldValue, runTransaction, COLLECTIONS } from "@/lib/firebase/firestore";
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

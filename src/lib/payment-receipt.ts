/**
 * Ricevuta di pagamento: funzione pura che compone i dati del foglio A4
 * (intestazione del club, numero e data della ricevuta, righe Socio, Codice
 * fiscale, Causale, Importo, Metodo e Riferimento, firma e nota). Nessun
 * accesso a Firestore, coperta dai test unitari.
 */

import { paymentReasonLabel } from "./exports";
import { euro, formatDate, fullName } from "./utils";

export type PaymentReceiptRow = { label: string; value: string };

export type PaymentReceiptData = {
  paymentId: string;
  clubName: string;
  receiptNumber: string;
  dateLabel: string;
  memberName: string;
  fiscalCode: string;
  reason: string;
  amountLabel: string;
  methodLabel: string;
  reference: string;
  rows: PaymentReceiptRow[];
  signatureLabel: string;
  documentNote: string;
};

export type PaymentReceiptInput = {
  payment?: any;
  member?: any;
  clubName?: string;
};

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  bonifico: "Bonifico",
  contanti: "Contanti",
  pos: "POS",
  carta: "Carta",
  stripe: "Stripe",
  altro: "Altro",
};

/** Etichetta leggibile del metodo di pagamento; "—" se manca. */
export function paymentMethodLabel(value: any): string {
  const raw = String(value || "").trim();
  if (!raw) return "—";
  return PAYMENT_METHOD_LABELS[raw.toLowerCase()] || raw;
}

function textOrDash(value: any): string {
  const text = String(value ?? "").trim();
  return text || "—";
}

/** Vero se il pagamento appartiene al socio indicato (stesso memberId). */
export function paymentBelongsToMember(payment: any, memberId: any): boolean {
  const owner = String(memberId ?? "").trim();
  const payer = String(payment?.memberId ?? payment?.member_id ?? "").trim();
  return Boolean(owner && payer && owner === payer);
}

/** Compone i dati della ricevuta di pagamento a partire da pagamento, socio e nome del club. */
export function buildPaymentReceipt(input: PaymentReceiptInput = {}): PaymentReceiptData {
  const payment = input?.payment || {};
  const member = input?.member || null;
  const clubName = String(input?.clubName || "Pedale Bellariese").trim() || "Pedale Bellariese";
  const paymentId = String(payment.id || "");
  const receiptNumber = textOrDash(payment.receiptNo);
  const dateLabel = payment.paidOn ? formatDate(payment.paidOn) : "—";
  const memberName = member ? fullName(member) : "Socio non trovato";
  const fiscalCode = member ? textOrDash(member.fiscalCode) : "—";
  const reason = paymentReasonLabel(payment);
  const amountLabel = euro(payment.amountCents);
  const methodLabel = paymentMethodLabel(payment.method);
  const reference = textOrDash(payment.reference);
  const rows: PaymentReceiptRow[] = [
    { label: "Socio", value: memberName },
    { label: "Codice fiscale", value: fiscalCode },
    { label: "Causale", value: reason },
    { label: "Importo", value: amountLabel },
    { label: "Metodo", value: methodLabel },
    { label: "Riferimento", value: reference },
  ];
  return {
    paymentId,
    clubName,
    receiptNumber,
    dateLabel,
    memberName,
    fiscalCode,
    reason,
    amountLabel,
    methodLabel,
    reference,
    rows,
    signatureLabel: "Firma di chi incassa",
    documentNote: "Documento non fiscale",
  };
}

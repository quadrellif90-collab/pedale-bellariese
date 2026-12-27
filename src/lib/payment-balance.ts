/**
 * Pagamento del dovuto residuo: funzioni pure che calcolano il saldo
 * autorevole di tesseramenti, ordini vestiario e iscrizioni evento dai dati
 * persistiti (totali, stato pagamento e pagamenti già registrati), applicano le
 * regole su importo, residuo, saldo già completo e pagamenti parziali e
 * pianificano il commit atomico con idempotenza per richiesta. Nessun accesso
 * a Firestore, coperta dai test unitari.
 */

import { summarizeMembershipInstallments } from "./membership-installments";
import { euro } from "./utils";

export const PAYMENT_TARGET_TYPES = ["membership", "clothing_order", "event_registration"] as const;
export type PaymentTargetType = (typeof PAYMENT_TARGET_TYPES)[number];

export type PaymentBalanceErrorCode =
  | "invalid_type"
  | "target_missing"
  | "event_missing"
  | "member_missing"
  | "exempt"
  | "already_settled"
  | "installment_plan"
  | "no_total"
  | "invalid_amount"
  | "amount_exceeds_remaining";

export type TargetPaymentEvaluationOk = {
  ok: true;
  targetType: PaymentTargetType;
  targetId: string;
  memberId: string;
  totalCents: number;
  paidBeforeCents: number;
  amountCents: number;
  paidAfterCents: number;
  remainingBeforeCents: number;
  remainingAfterCents: number;
  paymentStatusAfter: "parziale" | "pagato";
};

export type TargetPaymentEvaluationError = {
  ok: false;
  code: PaymentBalanceErrorCode;
  error: string;
  remainingCents?: number;
};

export type TargetPaymentEvaluation = TargetPaymentEvaluationOk | TargetPaymentEvaluationError;

export type TargetPaymentInput = {
  targetType?: any;
  targetId?: string;
  target?: any;
  event?: any;
  payments?: any[];
  amountCents?: any;
  memberId?: any;
};

export function normalizePaymentTargetType(value: any): PaymentTargetType | "" {
  const raw = String(value ?? "").trim();
  return (PAYMENT_TARGET_TYPES as readonly string[]).includes(raw) ? (raw as PaymentTargetType) : "";
}

function cleanStatus(value: any): string {
  return String(value ?? "").trim().toLowerCase();
}

function targetStatus(target: any): string {
  return cleanStatus(target?.paymentStatus ?? target?.payment_status);
}

function totalCents(value: any): number {
  const amount = Math.round(Number(value ?? 0) || 0);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function paymentTargetType(payment: any): string {
  return String(payment?.targetType ?? payment?.target_type ?? "").trim();
}

function paymentTargetId(payment: any): string {
  return String(payment?.targetId ?? payment?.target_id ?? "").trim();
}

function paymentAmountCents(payment: any): number {
  const amount = Math.round(Number(payment?.amountCents ?? payment?.amount_cents ?? 0) || 0);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

/** Pagamenti registrati collegati a un preciso tipo e documento. */
export function targetPayments(payments: any[] = [], targetType: any, targetId: string): any[] {
  const type = normalizePaymentTargetType(targetType);
  const id = String(targetId ?? "").trim();
  if (!type || !id) return [];
  return (payments || []).filter((payment) => {
    if (!payment) return false;
    return paymentTargetType(payment) === type && paymentTargetId(payment) === id;
  });
}

/** Totale già incassato per un tipo e documento, in centesimi. */
export function sumTargetPayments(payments: any[] = [], targetType: any, targetId: string): number {
  return targetPayments(payments, targetType, targetId).reduce((sum, payment) => sum + paymentAmountCents(payment), 0);
}

function alreadySettledMessage(type: PaymentTargetType): string {
  if (type === "membership") return "Questa quota risulta già saldata.";
  if (type === "clothing_order") return "Questo ordine risulta già saldato.";
  return "Questa iscrizione risulta già saldata.";
}

function exemptMessage(type: PaymentTargetType): string {
  if (type === "membership") return "Questo tesseramento è esente dal pagamento.";
  if (type === "clothing_order") return "Questo ordine non richiede pagamento.";
  return "Questa iscrizione non richiede pagamento.";
}

function noTotalMessage(type: PaymentTargetType): string {
  if (type === "membership") return "La quota non ha un importo da pagare.";
  if (type === "clothing_order") return "L'ordine non ha un importo da pagare.";
  return "L'evento non ha una quota da pagare.";
}

function targetTotalCents(type: PaymentTargetType, target: any, event?: any): number {
  if (type === "membership") return totalCents(target?.feeCents ?? target?.fee_cents);
  if (type === "clothing_order") return totalCents(target?.totalCents ?? target?.total_cents);
  return totalCents(event?.feeCents ?? event?.fee_cents);
}

function failed(code: PaymentBalanceErrorCode, error: string, remainingCents?: number): TargetPaymentEvaluationError {
  return remainingCents === undefined ? { ok: false, code, error } : { ok: false, code, error, remainingCents };
}

/**
 * Valuta il pagamento di un importo sul residuo autorevole del documento:
 * rifiuta importi nulli/negativi o superiori al residuo, saldi già completi,
 * esenti e tesseramenti con piano rate; accetta pagamenti parziali e saldo esatto.
 */
export function evaluateTargetPayment(input: TargetPaymentInput = {}): TargetPaymentEvaluation {
  const targetType = normalizePaymentTargetType(input?.targetType);
  if (!targetType) return failed("invalid_type", "Tipo di pagamento non supportato.");
  const targetId = String(input?.targetId ?? input?.target?.id ?? "").trim();
  if (!targetId) return failed("target_missing", "Pagamento non trovato.");
  const target = input?.target;
  if (!target) {
    return failed(
      "target_missing",
      targetType === "membership"
        ? "Tesseramento non trovato."
        : targetType === "clothing_order"
          ? "Ordine non trovato."
          : "Iscrizione non trovata.",
    );
  }
  const memberId = String(target.memberId ?? target.member_id ?? input?.memberId ?? "").trim();
  if (!memberId) return failed("member_missing", "Socio del pagamento mancante.");

  const status = targetStatus(target);
  if (status === "esente") return failed("exempt", exemptMessage(targetType));
  if (status === "pagato") return failed("already_settled", alreadySettledMessage(targetType));

  if (targetType === "membership") {
    const plan = summarizeMembershipInstallments(target);
    if (plan.hasPlan) {
      if (plan.remainingCents <= 0) return failed("already_settled", alreadySettledMessage(targetType));
      return failed("installment_plan", "Questo tesseramento è diviso in rate: incassa le rate dalla scheda socio.");
    }
  }
  if (targetType === "event_registration" && !input?.event) {
    return failed("event_missing", "Evento dell'iscrizione non trovato.");
  }

  const total = targetTotalCents(targetType, target, input?.event);
  if (total <= 0) return failed("no_total", noTotalMessage(targetType));
  const paidBeforeCents = sumTargetPayments(input?.payments || [], targetType, targetId);
  const remainingBeforeCents = Math.max(0, total - paidBeforeCents);
  if (remainingBeforeCents <= 0) return failed("already_settled", alreadySettledMessage(targetType));

  const amountRaw = input?.amountCents;
  const amountCents = amountRaw === null || amountRaw === undefined || amountRaw === "" ? NaN : Number(amountRaw);
  if (!Number.isFinite(amountCents) || !Number.isInteger(amountCents) || amountCents <= 0) {
    return failed("invalid_amount", "Inserisci un importo valido.");
  }
  if (amountCents > remainingBeforeCents) {
    return failed(
      "amount_exceeds_remaining",
      `L'importo supera il residuo da incassare (${euro(remainingBeforeCents)}).`,
      remainingBeforeCents,
    );
  }

  const remainingAfterCents = remainingBeforeCents - amountCents;
  return {
    ok: true,
    targetType,
    targetId,
    memberId,
    totalCents: total,
    paidBeforeCents,
    amountCents,
    paidAfterCents: paidBeforeCents + amountCents,
    remainingBeforeCents,
    remainingAfterCents,
    paymentStatusAfter: remainingAfterCents > 0 ? "parziale" : "pagato",
  };
}

/** Residuo corrente per un documento, utile per i valori predefiniti dei moduli. */
export function remainingCentsForTarget(input: {
  targetType?: any;
  target?: any;
  event?: any;
  payments?: any[];
} = {}): number {
  const targetType = normalizePaymentTargetType(input?.targetType);
  const target = input?.target;
  if (!targetType || !target) return 0;
  const status = targetStatus(target);
  if (status === "pagato" || status === "esente") return 0;
  if (targetType === "membership") {
    const plan = summarizeMembershipInstallments(target);
    if (plan.hasPlan) return Math.max(0, plan.remainingCents);
  }
  const targetId = String(target.id ?? "").trim();
  if (!targetId) return 0;
  if (targetType === "event_registration" && !input?.event) return 0;
  const total = targetTotalCents(targetType, target, input?.event);
  if (total <= 0) return 0;
  return Math.max(0, total - sumTargetPayments(input?.payments || [], targetType, targetId));
}

/** Aggiornamento del documento di destinazione dopo un pagamento (parziale o a saldo). */
export function buildTargetPaymentPatch(
  evaluation: TargetPaymentEvaluationOk,
  meta: { paidOn?: string; method?: string; receiptNo?: string } = {},
): Record<string, any> {
  if (evaluation.paymentStatusAfter === "parziale") return { paymentStatus: "parziale" };
  if (evaluation.targetType === "membership") {
    return {
      paymentStatus: "pagato",
      paidOn: String(meta.paidOn ?? "").trim(),
      paymentMethod: String(meta.method ?? "").trim(),
      receiptNo: String(meta.receiptNo ?? "").trim(),
    };
  }
  return { paymentStatus: "pagato" };
}

export function normalizePaymentRequestId(value: any): string {
  const raw = String(value ?? "").trim();
  return /^[A-Za-z0-9_-]{4,80}$/.test(raw) ? raw : "";
}

export function adminPaymentDocumentId(requestId: any): string {
  const id = normalizePaymentRequestId(requestId);
  return id ? `admin_${id}` : "";
}

export type AdminPaymentStore = {
  getPayment(id: string): Promise<any | null>;
  getTarget(targetType: PaymentTargetType, targetId: string): Promise<any | null>;
  getEvent(eventId: string): Promise<any | null>;
  listPaymentsForTarget(targetId: string): Promise<any[]>;
  assignReceipt(data: Record<string, any>, paymentId?: string): Promise<{ receiptNo: string; assigned: boolean }>;
  setPayment(id: string, data: Record<string, any>): void;
  updateTarget(targetType: PaymentTargetType, targetId: string, patch: Record<string, any>): void;
  newPaymentId(): string;
};

export type AdminPaymentInput = {
  targetType?: any;
  targetId?: string;
  amountCents?: any;
  memberId?: any;
  idempotencyKey?: any;
  paidOn?: string;
  method?: string;
  reference?: string;
  receiptNo?: string;
  notes?: string;
  recordedBy?: string;
};

export type AdminPaymentResult = {
  ok: true;
  duplicate: boolean;
  paymentId: string;
  receiptNo: string;
  assigned: boolean;
  targetType: PaymentTargetType;
  targetId: string;
  memberId: string;
  amountCents: number;
  evaluation: TargetPaymentEvaluationOk | null;
};

/** Esegue lettura, controllo del residuo, numerazione ricevuta, pagamento e aggiornamento destinazione. */
export async function executeAdminPaymentTransaction(
  store: AdminPaymentStore,
  input: AdminPaymentInput,
): Promise<AdminPaymentResult> {
  const targetType = normalizePaymentTargetType(input?.targetType);
  if (!targetType) throw new Error("Tipo di pagamento non supportato.");
  const targetId = String(input?.targetId ?? "").trim();
  if (!targetId) throw new Error("Pagamento mancante.");

  const requestId = normalizePaymentRequestId(input?.idempotencyKey);
  const paymentId = adminPaymentDocumentId(requestId) || store.newPaymentId();
  if (requestId) {
    const existing = await store.getPayment(paymentId);
    if (existing) {
      const existingType = normalizePaymentTargetType(existing.targetType ?? existing.target_type);
      const existingTarget = String(existing.targetId ?? existing.target_id ?? "").trim();
      if (existingType !== targetType || existingTarget !== targetId) {
        throw new Error("Identificativo richiesta pagamento già utilizzato.");
      }
      return {
        ok: true,
        duplicate: true,
        paymentId,
        receiptNo: String(existing.receiptNo || ""),
        assigned: false,
        targetType,
        targetId,
        memberId: String(existing.memberId || "").trim(),
        amountCents: Math.max(0, Math.round(Number(existing.amountCents || 0) || 0)),
        evaluation: null,
      };
    }
  }

  const target = await store.getTarget(targetType, targetId);
  if (!target) {
    throw new Error(
      targetType === "membership"
        ? "Tesseramento non trovato."
        : targetType === "clothing_order"
          ? "Ordine non trovato."
          : "Iscrizione non trovata.",
    );
  }
  let event: any = null;
  if (targetType === "event_registration") {
    const eventId = String(target.eventId ?? target.event_id ?? "").trim();
    if (!eventId) throw new Error("Evento dell'iscrizione mancante.");
    event = await store.getEvent(eventId);
    if (!event) throw new Error("Evento dell'iscrizione non trovato.");
  }

  const payments = await store.listPaymentsForTarget(targetId);
  const evaluation = evaluateTargetPayment({
    targetType,
    targetId,
    target,
    event,
    payments,
    amountCents: input?.amountCents,
    memberId: input?.memberId,
  });
  if (evaluation.ok === false) throw new Error(evaluation.error);

  const paidOn = String(input?.paidOn ?? "").trim();
  const method = String(input?.method ?? "").trim();
  const paymentData: Record<string, any> = {
    memberId: evaluation.memberId,
    targetType,
    targetId,
    amountCents: evaluation.amountCents,
    method,
    paidOn,
    reference: String(input?.reference ?? "").trim(),
    receiptNo: String(input?.receiptNo ?? "").trim(),
    notes: String(input?.notes ?? "").trim(),
    recordedBy: String(input?.recordedBy ?? "").trim(),
  };
  const receipt = await store.assignReceipt(paymentData, paymentId);
  const patch = buildTargetPaymentPatch(evaluation, {
    paidOn,
    method,
    receiptNo: receipt.receiptNo,
  });
  store.setPayment(paymentId, { ...paymentData, receiptNo: receipt.receiptNo });
  store.updateTarget(targetType, targetId, patch);

  return {
    ok: true,
    duplicate: false,
    paymentId,
    receiptNo: receipt.receiptNo,
    assigned: receipt.assigned,
    targetType,
    targetId,
    memberId: evaluation.memberId,
    amountCents: evaluation.amountCents,
    evaluation,
  };
}

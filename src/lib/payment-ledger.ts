/**
 * Regole pure di incasso per tesseramenti, ordini e iscrizioni evento:
 * calcolano il dovuto e il residuo dai dati persistiti, validano importi e
 * stato, gestiscono richieste idempotenti e compongono l'aggiornamento della
 * posizione. Nessun accesso a Firestore.
 */
import {
  installmentPaymentReason,
  membershipInstallments,
  summarizeMembershipInstallments,
} from "./membership-installments";

export const PAYMENT_TARGET_TYPES = ["membership", "clothing_order", "event_registration"] as const;
export type PaymentTargetType = (typeof PAYMENT_TARGET_TYPES)[number];

export type PaymentRecord = {
  id?: string;
  amountCents?: unknown;
  targetType?: unknown;
  target_type?: unknown;
  targetId?: unknown;
  target_id?: unknown;
  memberId?: unknown;
  member_id?: unknown;
  idempotencyKey?: unknown;
};

export type PaymentTargetState = {
  id?: string;
  memberId?: unknown;
  paymentStatus?: unknown;
  dueCents?: unknown;
  feeCents?: unknown;
  totalCents?: unknown;
  installments?: unknown;
  seasonYear?: unknown;
};

export type ManualPaymentPlanOk = {
  ok: true;
  idempotent: boolean;
  existingPaymentId: string;
  targetType: PaymentTargetType;
  amountCents: number;
  dueCents: number;
  paidBeforeCents: number;
  remainingBeforeCents: number;
  remainingAfterCents: number;
  nextStatus: "parziale" | "pagato";
};

export type ManualPaymentPlanError = {
  ok: false;
  code: "invalid" | "already_settled" | "overpay" | "installment_plan" | "idempotency_conflict";
  error: string;
  existingPaymentId?: string;
};

export type ManualPaymentPlan = ManualPaymentPlanOk | ManualPaymentPlanError;

export type ManualPaymentInput = {
  targetType: unknown;
  targetId?: unknown;
  memberId?: unknown;
  amountCents?: unknown;
  target?: PaymentTargetState | null;
  existingPayments?: PaymentRecord[];
  idempotencyKey?: unknown;
};

export function isPaymentTargetType(value: unknown): value is PaymentTargetType {
  return (PAYMENT_TARGET_TYPES as readonly string[]).includes(String(value ?? "").trim());
}

function cleanText(value: unknown): string {
  return String(value ?? "").trim();
}

function paymentTargetType(payment: PaymentRecord): string {
  return cleanText(payment?.targetType ?? payment?.target_type);
}

function paymentTargetId(payment: PaymentRecord): string {
  return cleanText(payment?.targetId ?? payment?.target_id);
}

function paymentMemberId(payment: PaymentRecord): string {
  return cleanText(payment?.memberId ?? payment?.member_id);
}

function paymentAmount(payment: PaymentRecord): number {
  const amount = Math.round(Number(payment?.amountCents ?? 0));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

export function formatCentsForMessage(cents: number): string {
  return (Math.max(0, Math.round(Number(cents) || 0)) / 100).toFixed(2).replace(".", ",");
}

/** Somma i pagamenti già registrati per una specifica posizione (target). */
export function sumPaymentsForTarget(
  payments: PaymentRecord[] | undefined,
  targetType: string,
  targetId: string,
): number {
  const type = cleanText(targetType);
  const id = cleanText(targetId);
  if (!type || !id) return 0;
  let total = 0;
  for (const payment of payments || []) {
    if (paymentTargetType(payment) !== type || paymentTargetId(payment) !== id) continue;
    total += paymentAmount(payment);
  }
  return total;
}

function dueCentsOf(target: PaymentTargetState): number {
  const raw = target?.dueCents ?? target?.feeCents ?? target?.totalCents ?? 0;
  const due = Math.round(Number(raw) || 0);
  return Number.isFinite(due) && due > 0 ? due : 0;
}

/**
 * Pianifica un incasso manuale (pagamento unico o acconto) su una posizione:
 * - importo zero/negativo non valido;
 * - posizione già saldata (stato pagato/esente o residuo zero) rifiutata;
 * - importo superiore al residuo rifiutato;
 * - richiesta con stessa chiave di idempotenza restituita come già registrata;
 * - saldo esatto -> pagato, altrimenti parziale.
 */
export function planManualPayment(input: ManualPaymentInput): ManualPaymentPlan {
  if (!isPaymentTargetType(input?.targetType)) {
    return { ok: false, code: "invalid", error: "Tipo di pagamento non riconosciuto." };
  }
  const targetType = cleanText(input.targetType) as PaymentTargetType;
  const targetId = cleanText(input.targetId ?? input.target?.id);
  if (!targetId) return { ok: false, code: "invalid", error: "Posizione da pagare mancante." };
  const memberId = cleanText(input.memberId);
  const amount = Math.round(Number(input.amountCents));
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, code: "invalid", error: "Inserisci un importo valido." };
  }
  const target = input.target;
  if (!target) return { ok: false, code: "invalid", error: "Posizione da pagare non trovata." };
  const targetMember = cleanText(target.memberId);
  if (memberId && targetMember && memberId !== targetMember) {
    return { ok: false, code: "invalid", error: "Il pagamento non appartiene al socio indicato." };
  }
  const existing = input.existingPayments || [];
  const idempotencyKey = cleanText(input.idempotencyKey);
  if (idempotencyKey) {
    const duplicate = existing.find(
      (payment) =>
        cleanText(payment?.idempotencyKey) === idempotencyKey &&
        paymentTargetType(payment) === targetType &&
        paymentTargetId(payment) === targetId,
    );
    if (duplicate) {
      const duplicateMember = paymentMemberId(duplicate);
      if (memberId && duplicateMember && duplicateMember !== memberId) {
        return {
          ok: false,
          code: "idempotency_conflict",
          error: "Richiesta di pagamento duplicata con dati diversi.",
          existingPaymentId: cleanText(duplicate.id),
        };
      }
      const payAmount = paymentAmount(duplicate) || amount;
      const due = dueCentsOf(target);
      const paidBefore = sumPaymentsForTarget(existing.filter((p) => p !== duplicate), targetType, targetId);
      const remainingBefore = Math.max(0, due - paidBefore);
      return {
        ok: true,
        idempotent: true,
        existingPaymentId: cleanText(duplicate.id),
        targetType,
        amountCents: payAmount,
        dueCents: due,
        paidBeforeCents: paidBefore,
        remainingBeforeCents: remainingBefore,
        remainingAfterCents: Math.max(0, remainingBefore - payAmount),
        nextStatus: Math.max(0, remainingBefore - payAmount) === 0 ? "pagato" : "parziale",
      };
    }
  }
  if (targetType === "membership") {
    const planRows = membershipInstallments(target);
    if (planRows.length > 0) {
      const summary = summarizeMembershipInstallments(target);
      if (summary.remainingCents > 0) {
        return {
          ok: false,
          code: "installment_plan",
          error: "Questo tesseramento è diviso in rate: incassa le rate dalla scheda socio.",
        };
      }
      return { ok: false, code: "already_settled", error: "La posizione risulta già saldata." };
    }
  }
  const status = cleanText(target.paymentStatus).toLowerCase() || "da_pagare";
  if (status === "pagato" || status === "esente") {
    return { ok: false, code: "already_settled", error: "La posizione risulta già saldata." };
  }
  const dueCents = dueCentsOf(target);
  const paidBefore = sumPaymentsForTarget(existing, targetType, targetId);
  const remainingBefore = Math.max(0, dueCents - paidBefore);
  if (remainingBefore <= 0) {
    return { ok: false, code: "already_settled", error: "La posizione risulta già saldata." };
  }
  if (amount > remainingBefore) {
    return {
      ok: false,
      code: "overpay",
      error: `L'importo supera il saldo residuo di ${formatCentsForMessage(remainingBefore)} €.`,
    };
  }
  const remainingAfter = remainingBefore - amount;
  return {
    ok: true,
    idempotent: false,
    existingPaymentId: "",
    targetType,
    amountCents: amount,
    dueCents,
    paidBeforeCents: paidBefore,
    remainingBeforeCents: remainingBefore,
    remainingAfterCents: remainingAfter,
    nextStatus: remainingAfter === 0 ? "pagato" : "parziale",
  };
}

/** Patch da applicare alla posizione dopo un incasso manuale andato a buon fine. */
export function manualPaymentTargetPatch(input: {
  targetType: PaymentTargetType;
  plan: ManualPaymentPlanOk;
  paidOn: string;
  method: string;
  receiptNo: string;
}): Record<string, any> {
  if (input.targetType === "membership") {
    const patch: Record<string, any> = { paymentStatus: input.plan.nextStatus };
    if (input.plan.nextStatus === "pagato") {
      patch.paidOn = input.paidOn;
      patch.paymentMethod = input.method;
      patch.receiptNo = input.receiptNo;
    }
    return patch;
  }
  return { paymentStatus: input.plan.nextStatus };
}

export type InstallmentPaymentPlanOk = {
  ok: true;
  installmentNumber: number;
  amountCents: number;
  reason: string;
};

export type InstallmentPaymentPlanError = {
  ok: false;
  code: "invalid" | "already_paid";
  error: string;
};

export type InstallmentPaymentPlan = InstallmentPaymentPlanOk | InstallmentPaymentPlanError;

/** Valida l'incasso di una rata: la rata è fissa dal piano salvato, non dal client. */
export function planInstallmentPayment(input: {
  membership?: PaymentTargetState | null;
  installmentNumber?: unknown;
  memberId?: unknown;
}): InstallmentPaymentPlan {
  const membership = input.membership;
  if (!membership) return { ok: false, code: "invalid", error: "Tesseramento non trovato." };
  const membershipMember = cleanText(membership.memberId);
  const memberId = cleanText(input.memberId);
  if (membershipMember && memberId && membershipMember !== memberId) {
    return { ok: false, code: "invalid", error: "Il tesseramento non appartiene al socio indicato." };
  }
  const number = Math.trunc(Number(input.installmentNumber) || 0);
  if (!Number.isFinite(number) || number < 1) {
    return { ok: false, code: "invalid", error: "Rata non valida." };
  }
  const rows = membershipInstallments(membership);
  const target = rows.find((row) => row.number === number);
  if (!target) return { ok: false, code: "invalid", error: "Rata non trovata nel piano rate." };
  if (target.paidOn || target.paymentId) {
    return { ok: false, code: "already_paid", error: `La rata ${number} risulta già pagata.` };
  }
  if (target.amountCents <= 0) {
    return { ok: false, code: "invalid", error: "Importo della rata non valido." };
  }
  return {
    ok: true,
    installmentNumber: number,
    amountCents: target.amountCents,
    reason: installmentPaymentReason(membership.seasonYear, number),
  };
}

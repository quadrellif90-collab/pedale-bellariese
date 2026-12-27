import { NextRequest, NextResponse } from "next/server";
import { COLLECTIONS, FieldValue, docRef, runTransaction } from "@/lib/firebase/firestore";
import { logAudit } from "@/lib/audit";
import { assignReceiptNumberInTransaction } from "@/lib/payment-recording";
import { runWithReceiptRetry } from "@/lib/receipt-uniqueness";
import {
  markInstallmentPaid,
  membershipInstallments,
  summarizeMembershipInstallments,
} from "@/lib/membership-installments";
import {
  STRIPE_PAYMENT_METHOD,
  parseStripeSessionPayment,
  stripePaymentId,
  stripeWebhookOutcome,
  verifyStripeWebhookSignature,
  type StripeTargetType,
  type StripeWebhookOutcome,
} from "@/lib/stripe";
import { getErrorMessage, todayInRome } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type PaidSession = {
  sessionId: string;
  targetType: StripeTargetType;
  targetId: string;
  memberId: string;
  amountCents: number;
  currency: string;
  reason: string;
  installmentNumber?: number;
};

async function recordPaidSession(event: any, parsed: PaidSession) {
  const paymentId = stripePaymentId(parsed.sessionId);
  const paidOn = todayInRome();
  const result = await runWithReceiptRetry(() => runTransaction(async (tx) => {
    const paymentRef = docRef(COLLECTIONS.payments, paymentId);
    const paymentSnap = await tx.get(paymentRef);
    if (paymentSnap.exists) {
      const existing = (paymentSnap.data() || {}) as Record<string, any>;
      return { recorded: false, paymentId, receiptNo: String(existing.receiptNo || ""), assigned: false };
    }
    const targetRef =
      parsed.targetType === "membership"
        ? docRef(COLLECTIONS.memberships, parsed.targetId)
        : docRef(COLLECTIONS.clothingOrders, parsed.targetId);
    const targetSnap = await tx.get(targetRef);
    const targetData = targetSnap.exists ? ((targetSnap.data() || {}) as Record<string, any>) : null;
    const paymentData: Record<string, any> = {
      memberId: parsed.memberId,
      targetType: parsed.targetType,
      targetId: parsed.targetId,
      amountCents: parsed.amountCents,
      method: STRIPE_PAYMENT_METHOD,
      paidOn,
      reference: parsed.sessionId,
      reason: parsed.reason,
      ...(parsed.installmentNumber ? { installmentNumber: parsed.installmentNumber } : {}),
      notes: "Pagamento online con Stripe",
      recordedBy: "stripe",
      stripeSessionId: parsed.sessionId,
      stripeEventId: String(event?.id || ""),
    };
    const receipt = await assignReceiptNumberInTransaction(tx, paymentData, { paymentId });
    const timestamp = FieldValue.serverTimestamp();
    if (targetData) {
      if (parsed.targetType === "membership") {
        const rows = membershipInstallments(targetData);
        const planRow = parsed.installmentNumber
          ? rows.find((row) => row.number === parsed.installmentNumber)
          : null;
        if (planRow) {
          if (!(planRow.paidOn || planRow.paymentId)) {
            const updated = markInstallmentPaid(rows, parsed.installmentNumber, {
              paidOn,
              paymentId,
              method: STRIPE_PAYMENT_METHOD,
              receiptNo: receipt.receiptNo,
            });
            const summary = summarizeMembershipInstallments({ ...targetData, installments: updated }, paidOn);
            const patch: Record<string, any> = {
              installments: updated,
              paymentStatus: summary.paymentStatus,
              updatedAt: timestamp,
            };
            if (summary.paymentStatus === "pagato") {
              patch.paidOn = paidOn;
              patch.paymentMethod = STRIPE_PAYMENT_METHOD;
              patch.receiptNo = receipt.receiptNo || String(targetData.receiptNo || "");
            }
            tx.update(targetRef, patch);
          }
        } else {
          const rawStatus = String(targetData.paymentStatus || "").trim().toLowerCase();
          if (rawStatus !== "pagato" && rawStatus !== "esente") {
            tx.update(targetRef, {
              paymentStatus: "pagato",
              paidOn,
              paymentMethod: STRIPE_PAYMENT_METHOD,
              receiptNo: receipt.receiptNo,
              updatedAt: timestamp,
            });
          }
        }
      } else {
        const rawStatus = String(targetData.paymentStatus || "").trim().toLowerCase();
        if (rawStatus !== "pagato" && rawStatus !== "esente") {
          tx.update(targetRef, { paymentStatus: "pagato", updatedAt: timestamp });
        }
      }
    }
    tx.set(paymentRef, {
      ...paymentData,
      receiptNo: receipt.receiptNo,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    return { recorded: true, paymentId, receiptNo: receipt.receiptNo, assigned: receipt.assigned };
  }));

  if (result.recorded) {
    await logAudit({
      actorName: "Stripe",
      action: "pagamento.stripe",
      entityType: "payment",
      entityId: paymentId,
      summary: `Pagamento online €${(parsed.amountCents / 100).toFixed(2)} per ${parsed.targetType} ${parsed.targetId} (${parsed.reason})`,
      metadata: {
        sessionId: parsed.sessionId,
        eventId: String(event?.id || ""),
        receiptNo: result.receiptNo,
        targetType: parsed.targetType,
        targetId: parsed.targetId,
      },
    });
    if (result.assigned) {
      await logAudit({
        actorName: "Stripe",
        action: "pagamento.ricevuta-numero",
        entityType: "payment",
        entityId: paymentId,
        summary: `Numero ricevuta ${result.receiptNo} assegnato automaticamente (€${(parsed.amountCents / 100).toFixed(2)})`,
      });
    }
  }
  return result;
}

async function logClosedSession(outcome: StripeWebhookOutcome) {
  const session = outcome.session || {};
  const metadata = session.metadata && typeof session.metadata === "object" ? session.metadata : {};
  const targetType = String(metadata.targetType || "");
  const targetId = String(metadata.targetId || "");
  const expired = outcome.kind === "expired";
  await logAudit({
    actorName: "Stripe",
    action: expired ? "pagamento.stripe-scaduto" : "pagamento.stripe-fallito",
    entityType: targetType || "payment",
    entityId: targetId || String(session.id || ""),
    summary: expired
      ? `Sessione Stripe scaduta senza pagamento${metadata.reason ? ` (${String(metadata.reason)})` : ""}`
      : `Pagamento Stripe non riuscito${metadata.reason ? ` (${String(metadata.reason)})` : ""}`,
    metadata: { sessionId: String(session.id || ""), eventId: outcome.eventId, eventType: outcome.eventType },
  });
}

/**
 * Webhook Stripe: verifica la firma, registra una sola volta il pagamento in
 * `payments` (id deterministico `stripe_<sessione>`), aggiorna il tesseramento
 * o l'ordine e scrive la voce di audit. Le risposte 2xx evitano i retry Stripe;
 * gli errori temporanei rispondono 500 così Stripe riprova in sicurezza.
 */
export async function POST(req: NextRequest) {
  try {
    const secret = String(process.env.STRIPE_WEBHOOK_SECRET || "").trim();
    if (!secret) {
      return NextResponse.json({ ok: false, error: "STRIPE_WEBHOOK_SECRET mancante." }, { status: 503 });
    }
    const payload = await req.text();
    const verified = verifyStripeWebhookSignature(payload, req.headers.get("stripe-signature") || "", secret);
    if (!verified.ok) {
      return NextResponse.json({ ok: false, error: verified.error || "Firma Stripe non valida." }, { status: 400 });
    }
    let event: any;
    try {
      event = JSON.parse(payload);
    } catch {
      return NextResponse.json({ ok: false, error: "Payload Stripe non valido." }, { status: 400 });
    }
    const outcome = stripeWebhookOutcome(event);
    if (outcome.kind === "ignored") {
      return NextResponse.json({ received: true, ignored: true, reason: outcome.reason });
    }
    if (outcome.kind === "failed" || outcome.kind === "expired") {
      await logClosedSession(outcome);
      return NextResponse.json({ received: true, ignored: true, outcome: outcome.kind });
    }
    const parsed = parseStripeSessionPayment(outcome.session);
    if (!parsed.ok) {
      console.warn("[stripe webhook] sessione ignorata:", parsed.error || "Dati non validi");
      return NextResponse.json({ received: true, ignored: true, reason: parsed.error || "invalid_session" });
    }
    const result = await recordPaidSession(event, parsed as PaidSession);
    return NextResponse.json({
      received: true,
      recorded: result.recorded,
      duplicate: !result.recorded,
      paymentId: result.paymentId,
      receiptNo: result.receiptNo,
    });
  } catch (error) {
    console.error("[stripe webhook]", error);
    return NextResponse.json({ ok: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

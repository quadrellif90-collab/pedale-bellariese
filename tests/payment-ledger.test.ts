import { describe, expect, it } from "vitest";
import {
  formatCentsForMessage,
  isPaymentTargetType,
  manualPaymentTargetPatch,
  planInstallmentPayment,
  planManualPayment,
  sumPaymentsForTarget,
} from "../src/lib/payment-ledger";
import { buildInstallmentPlan } from "../src/lib/membership-installments";

const MEMBERSHIP_TARGET = { id: "ms1", memberId: "m1", paymentStatus: "da_pagare", feeCents: 10000 };
const ORDER_TARGET = { id: "o1", memberId: "m1", paymentStatus: "da_pagare", totalCents: 4500 };
const EVENT_TARGET = { id: "r1", memberId: "m1", paymentStatus: "da_pagare", dueCents: 1500 };

describe("piano di incasso manuale", () => {
  it("accetta un pagamento parziale valido", () => {
    const plan = planManualPayment({
      targetType: "membership",
      targetId: "ms1",
      memberId: "m1",
      amountCents: 4000,
      target: MEMBERSHIP_TARGET,
      existingPayments: [],
    });
    expect(plan).toMatchObject({
      ok: true,
      idempotent: false,
      amountCents: 4000,
      dueCents: 10000,
      paidBeforeCents: 0,
      remainingBeforeCents: 10000,
      remainingAfterCents: 6000,
      nextStatus: "parziale",
    });
  });

  it("accetta il saldo esatto e lo segna pagato", () => {
    const plan = planManualPayment({
      targetType: "clothing_order",
      targetId: "o1",
      memberId: "m1",
      amountCents: 2500,
      target: ORDER_TARGET,
      existingPayments: [{ id: "p0", targetType: "clothing_order", targetId: "o1", memberId: "m1", amountCents: 2000 }],
    });
    expect(plan).toMatchObject({
      ok: true,
      dueCents: 4500,
      paidBeforeCents: 2000,
      remainingBeforeCents: 2500,
      remainingAfterCents: 0,
      nextStatus: "pagato",
    });
  });

  it("rifiuta importo zero, negativo o non valido", () => {
    for (const amountCents of [0, -100, Number.NaN, "abc"]) {
      const plan = planManualPayment({
        targetType: "membership",
        targetId: "ms1",
        memberId: "m1",
        amountCents,
        target: MEMBERSHIP_TARGET,
      });
      expect(plan.ok).toBe(false);
      if (plan.ok === false) expect(plan.code).toBe("invalid");
    }
  });

  it("rifiuta un importo superiore al residuo", () => {
    const plan = planManualPayment({
      targetType: "event_registration",
      targetId: "r1",
      memberId: "m1",
      amountCents: 1600,
      target: EVENT_TARGET,
      existingPayments: [],
    });
    expect(plan.ok).toBe(false);
    if (plan.ok === false) {
      expect(plan.code).toBe("overpay");
      expect(plan.error).toContain("15,00");
    }
  });

  it("rifiuta il pagamento su una posizione già saldata", () => {
    for (const target of [
      { ...MEMBERSHIP_TARGET, paymentStatus: "pagato" },
      { ...MEMBERSHIP_TARGET, paymentStatus: "esente" },
      { ...MEMBERSHIP_TARGET, feeCents: 0 },
    ]) {
      const plan = planManualPayment({ targetType: "membership", targetId: "ms1", memberId: "m1", amountCents: 100, target });
      expect(plan.ok).toBe(false);
      if (plan.ok === false) expect(plan.code).toBe("already_settled");
    }
    const alreadyPaid = planManualPayment({
      targetType: "membership",
      targetId: "ms1",
      memberId: "m1",
      amountCents: 100,
      target: MEMBERSHIP_TARGET,
      existingPayments: [{ targetType: "membership", targetId: "ms1", amountCents: 10000 }],
    });
    expect(alreadyPaid.ok).toBe(false);
    if (alreadyPaid.ok === false) expect(alreadyPaid.code).toBe("already_settled");
  });

  it("blocca il pagamento unico quando esiste un piano rate da incassare", () => {
    const planResult = buildInstallmentPlan({ totalCents: 10000, count: 2, firstDueDate: "2026-01-01" });
    if (planResult.ok === false) throw new Error("piano non valido");
    const plan = planManualPayment({
      targetType: "membership",
      targetId: "ms1",
      memberId: "m1",
      amountCents: 10000,
      target: { ...MEMBERSHIP_TARGET, installments: planResult.installments },
    });
    expect(plan.ok).toBe(false);
    if (plan.ok === false) expect(plan.code).toBe("installment_plan");

    const settled = planManualPayment({
      targetType: "membership",
      targetId: "ms1",
      memberId: "m1",
      amountCents: 1000,
      target: {
        ...MEMBERSHIP_TARGET,
        installments: planResult.installments.map((row) => ({ ...row, paidOn: "2026-01-01", paymentId: "p" })),
      },
    });
    expect(settled.ok).toBe(false);
    if (settled.ok === false) expect(settled.code).toBe("already_settled");
  });

  it("riconosce una richiesta duplicata dalla chiave di idempotenza", () => {
    const existing = [
      { id: "p1", targetType: "membership", targetId: "ms1", memberId: "m1", amountCents: 4000, idempotencyKey: "req-1" },
    ];
    const duplicate = planManualPayment({
      targetType: "membership",
      targetId: "ms1",
      memberId: "m1",
      amountCents: 4000,
      target: MEMBERSHIP_TARGET,
      existingPayments: existing,
      idempotencyKey: "req-1",
    });
    expect(duplicate).toMatchObject({ ok: true, idempotent: true, existingPaymentId: "p1", amountCents: 4000 });

    const conflict = planManualPayment({
      targetType: "membership",
      targetId: "ms1",
      memberId: "m2",
      amountCents: 4000,
      target: { ...MEMBERSHIP_TARGET, memberId: "m2" },
      existingPayments: existing,
      idempotencyKey: "req-1",
    });
    expect(conflict.ok).toBe(false);
    if (conflict.ok === false) expect(conflict.code).toBe("idempotency_conflict");
  });

  it("con due richieste concorrenti la seconda rivaluta il residuo aggiornato", () => {
    const first = planManualPayment({
      targetType: "membership",
      targetId: "ms1",
      memberId: "m1",
      amountCents: 6000,
      target: MEMBERSHIP_TARGET,
      existingPayments: [],
    });
    expect(first.ok).toBe(true);
    if (first.ok === false) return;
    // Stato persistito dopo il commit della prima transazione.
    const updatedTarget = { ...MEMBERSHIP_TARGET, paymentStatus: first.nextStatus };
    const updatedPayments = [
      { id: "p1", targetType: "membership", targetId: "ms1", memberId: "m1", amountCents: 6000 },
    ];
    const second = planManualPayment({
      targetType: "membership",
      targetId: "ms1",
      memberId: "m1",
      amountCents: 6000,
      target: updatedTarget,
      existingPayments: updatedPayments,
    });
    expect(second.ok).toBe(false);
    if (second.ok === false) expect(second.code).toBe("overpay");
  });

  it("un errore di pianificazione non modifica i dati di partenza", () => {
    const target = { ...MEMBERSHIP_TARGET };
    const payments = [{ targetType: "membership", targetId: "ms1", amountCents: 2000 }];
    const snapshot = JSON.stringify({ target, payments });
    const failed = planManualPayment({
      targetType: "membership",
      targetId: "ms1",
      memberId: "m1",
      amountCents: 9000,
      target,
      existingPayments: payments,
    });
    expect(failed.ok).toBe(false);
    expect(JSON.stringify({ target, payments })).toBe(snapshot);
  });

  it("compone la patch della posizione solo con i campi coerenti", () => {
    const partial = planManualPayment({
      targetType: "membership",
      targetId: "ms1",
      memberId: "m1",
      amountCents: 4000,
      target: MEMBERSHIP_TARGET,
    });
    if (partial.ok === false) throw new Error("previsto ok");
    expect(
      manualPaymentTargetPatch({ targetType: "membership", plan: partial, paidOn: "2026-02-01", method: "bonifico", receiptNo: "PB-1" }),
    ).toEqual({ paymentStatus: "parziale" });

    const full = planManualPayment({
      targetType: "event_registration",
      targetId: "r1",
      memberId: "m1",
      amountCents: 1500,
      target: EVENT_TARGET,
    });
    if (full.ok === false) throw new Error("previsto ok");
    expect(
      manualPaymentTargetPatch({ targetType: "event_registration", plan: full, paidOn: "2026-02-01", method: "pos", receiptNo: "PB-2" }),
    ).toEqual({ paymentStatus: "pagato" });
    expect(
      manualPaymentTargetPatch({
        targetType: "membership",
        plan: { ...full, nextStatus: "pagato" },
        paidOn: "2026-02-01",
        method: "bonifico",
        receiptNo: "PB-3",
      }),
    ).toEqual({ paymentStatus: "pagato", paidOn: "2026-02-01", paymentMethod: "bonifico", receiptNo: "PB-3" });
  });

  it("valida tipo, socio e somma dei pagamenti", () => {
    expect(isPaymentTargetType("membership")).toBe(true);
    expect(isPaymentTargetType("altro")).toBe(false);
    expect(sumPaymentsForTarget([{ targetType: "membership", targetId: "ms1", amountCents: 1000 }], "membership", "ms1")).toBe(1000);
    expect(
      sumPaymentsForTarget(
        [
          { target_type: "membership", target_id: "ms1", amountCents: 500 },
          { targetType: "membership", targetId: "ms2", amountCents: 700 },
          { targetType: "membership", targetId: "ms1", amountCents: -10 },
        ],
        "membership",
        "ms1",
      ),
    ).toBe(500);
    const wrongMember = planManualPayment({
      targetType: "membership",
      targetId: "ms1",
      memberId: "other",
      amountCents: 1000,
      target: MEMBERSHIP_TARGET,
    });
    expect(wrongMember.ok).toBe(false);
    if (wrongMember.ok === false) expect(wrongMember.code).toBe("invalid");
    expect(formatCentsForMessage(1550)).toBe("15,50");
  });
});

describe("piano di incasso di una rata", () => {
  const plan = buildInstallmentPlan({ totalCents: 10000, count: 2, firstDueDate: "2026-01-01" });
  if (plan.ok === false) throw new Error("piano non valido");
  const membership = { id: "ms1", memberId: "m1", seasonYear: 2026, installments: plan.installments };

  it("valida la rata dal piano salvato e rifiuta quella già pagata", () => {
    const ok = planInstallmentPayment({ membership, installmentNumber: 1, memberId: "m1" });
    expect(ok).toMatchObject({ ok: true, installmentNumber: 1, amountCents: 5000, reason: "Quota 2026 – rata 1" });

    const paid = planInstallmentPayment({
      membership: { ...membership, installments: plan.installments.map((row) => (row.number === 1 ? { ...row, paidOn: "2026-01-02", paymentId: "p1" } : row)) },
      installmentNumber: 1,
      memberId: "m1",
    });
    expect(paid.ok).toBe(false);
    if (paid.ok === false) expect(paid.code).toBe("already_paid");

    expect(planInstallmentPayment({ membership, installmentNumber: 9, memberId: "m1" }).ok).toBe(false);
    expect(planInstallmentPayment({ membership: { ...membership, memberId: "m2" }, installmentNumber: 1, memberId: "m1" }).ok).toBe(false);
    expect(planInstallmentPayment({ membership: null, installmentNumber: 1, memberId: "m1" }).ok).toBe(false);
  });
});

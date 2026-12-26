import { describe, expect, it } from "vitest";
import {
  buildInstallmentPlan,
  effectiveMembershipPaymentStatus,
  installmentPaymentReason,
  installmentStatus,
  installmentStatusLabel,
  markInstallmentPaid,
  membershipHasUnpaidBalance,
  normalizeInstallments,
  summarizeMembershipInstallments,
} from "../src/lib/membership-installments";
import { buildMembershipsExport } from "../src/lib/exports";

const TODAY = "2026-03-15";

const PLAN = [
  { number: 1, amountCents: 5000, dueDate: "2026-02-01", paidOn: "2026-02-03", paymentId: "p1", method: "bonifico", receiptNo: "R1" },
  { number: 2, amountCents: 5000, dueDate: "2026-03-01", paidOn: "", paymentId: "", method: "", receiptNo: "" },
  { number: 3, amountCents: 5000, dueDate: "2026-04-01", paidOn: "", paymentId: "", method: "", receiptNo: "" },
];

describe("rate della quota del tesseramento", () => {
  it("compone un piano mensile con l'ultima rata a saldo e scadenze mensili", () => {
    const plan = buildInstallmentPlan({ totalCents: 10000, count: 3, firstDueDate: "2026-01-31" });
    expect(plan.ok).toBe(true);
    if (plan.ok === false) return;
    expect(plan.installments.map((row) => row.amountCents)).toEqual([3333, 3333, 3334]);
    expect(plan.installments.map((row) => row.dueDate)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);
    expect(plan.installments.map((row) => row.number)).toEqual([1, 2, 3]);
    expect(plan.installments.every((row) => !row.paidOn && !row.paymentId)).toBe(true);
    expect(plan.installments.reduce((sum, row) => sum + row.amountCents, 0)).toBe(10000);
  });

  it("rifiuta piani non validi", () => {
    expect(buildInstallmentPlan({ totalCents: 0, count: 2, firstDueDate: TODAY }).ok).toBe(false);
    expect(buildInstallmentPlan({ totalCents: 5000, count: 1, firstDueDate: TODAY }).ok).toBe(false);
    expect(buildInstallmentPlan({ totalCents: 5000, count: 13, firstDueDate: TODAY }).ok).toBe(false);
    expect(buildInstallmentPlan({ totalCents: 2, count: 3, firstDueDate: TODAY }).ok).toBe(false);
    expect(buildInstallmentPlan({ totalCents: 5000, count: 2, firstDueDate: "31/02/2026" }).ok).toBe(false);
  });

  it("normalizza e ordina le rate salvate, scartando date non valide", () => {
    const rows = normalizeInstallments([
      { number: 2, amount_cents: "5000", due_date: "2026-04-01" },
      { number: 1, amountCents: 5000, dueDate: "2026-02-31" },
      null,
    ]);
    expect(rows.map((row) => row.number)).toEqual([1, 2]);
    expect(rows[0].dueDate).toBe("");
    expect(rows[1].amountCents).toBe(5000);
  });

  it("calcola stato delle rate, saldo residuo, scadute e prossima scadenza", () => {
    expect(installmentStatus(PLAN[0], TODAY)).toBe("pagata");
    expect(installmentStatus(PLAN[1], TODAY)).toBe("scaduta");
    expect(installmentStatus(PLAN[2], TODAY)).toBe("da_pagare");
    expect(installmentStatusLabel("scaduta")).toBe("Scaduta");

    const summary = summarizeMembershipInstallments({ installments: PLAN }, TODAY);
    expect(summary.hasPlan).toBe(true);
    expect(summary.totalCents).toBe(15000);
    expect(summary.paidCents).toBe(5000);
    expect(summary.remainingCents).toBe(10000);
    expect(summary.paidCount).toBe(1);
    expect(summary.unpaidCount).toBe(2);
    expect(summary.overdueCount).toBe(1);
    expect(summary.nextDueDate).toBe("2026-03-01");
    expect(summary.paymentStatus).toBe("parziale");
    expect(summary.installments.map((row) => row.statusLabel)).toEqual(["Pagata", "Scaduta", "Da pagare"]);
  });

  it("passa a pagato quando tutte le rate sono saldate e senza piano non altera lo stato", () => {
    const paidPlan = PLAN.map((row) => ({ ...row, paidOn: row.paidOn || "2026-03-10", paymentId: row.paymentId || "px" }));
    const summary = summarizeMembershipInstallments({ installments: paidPlan }, TODAY);
    expect(summary.paymentStatus).toBe("pagato");
    expect(summary.remainingCents).toBe(0);
    expect(summary.nextDueDate).toBe("");
    expect(effectiveMembershipPaymentStatus({ paymentStatus: "da_pagare", installments: PLAN }, TODAY)).toBe("parziale");
    expect(effectiveMembershipPaymentStatus({ paymentStatus: "pagato" }, TODAY)).toBe("pagato");
    expect(effectiveMembershipPaymentStatus({ paymentStatus: "esente" }, TODAY)).toBe("esente");
    expect(summarizeMembershipInstallments({}, TODAY).hasPlan).toBe(false);
  });

  it("riconosce se c'è ancora un saldo da incassare", () => {
    expect(membershipHasUnpaidBalance({ paymentStatus: "parziale", installments: PLAN }, TODAY)).toBe(true);
    expect(membershipHasUnpaidBalance({ paymentStatus: "pagato", installments: PLAN }, TODAY)).toBe(true);
    const paidPlan = PLAN.map((row) => ({ ...row, paidOn: row.paidOn || "2026-03-10", paymentId: row.paymentId || "px" }));
    expect(membershipHasUnpaidBalance({ paymentStatus: "pagato", installments: paidPlan }, TODAY)).toBe(false);
    expect(membershipHasUnpaidBalance({ paymentStatus: "da_pagare" }, TODAY)).toBe(true);
    expect(membershipHasUnpaidBalance({ paymentStatus: "pagato" }, TODAY)).toBe(false);
    expect(membershipHasUnpaidBalance({ paymentStatus: "esente" }, TODAY)).toBe(false);
  });

  it("segna una rata come pagata e compone la causale del pagamento", () => {
    const updated = markInstallmentPaid(PLAN, 2, {
      paidOn: "2026-03-15",
      paymentId: "pay2",
      method: "pos",
      receiptNo: "R2",
    });
    expect(updated[1]).toMatchObject({
      number: 2,
      paidOn: "2026-03-15",
      paymentId: "pay2",
      method: "pos",
      receiptNo: "R2",
    });
    expect(updated[0]).toMatchObject({ paidOn: "2026-02-03", paymentId: "p1" });
    expect(updated[2]).toMatchObject({ paidOn: "", paymentId: "" });
    expect(installmentPaymentReason(2026, 2)).toBe("Quota 2026 – rata 2");
    expect(installmentPaymentReason("", 1)).toBe("Quota — – rata 1");
  });

  it("negli export mostra stato, rate pagate e saldo residuo del piano", () => {
    const rows = buildMembershipsExport(
      [
        { id: "ms1", memberId: "m1", seasonYear: 2026, membershipTypeName: "Senior", feeCents: 15000, paymentStatus: "parziale", installments: PLAN },
        { id: "ms2", memberId: "m1", seasonYear: 2025, membershipTypeName: "Senior", feeCents: 5000, paymentStatus: "da_pagare" },
      ],
      [{ id: "m1", firstName: "Mario", lastName: "Rossi", email: "mario@example.it" }],
    );
    expect(rows[0]).toMatchObject({ payment: "Parziale", installments: "1/3 pagate", balance: 100 });
    expect(rows[1]).toMatchObject({ payment: "Da pagare", installments: "", balance: 0 });
  });
});

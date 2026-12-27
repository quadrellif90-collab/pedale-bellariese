import { describe, expect, it } from "vitest";
import {
  adminPaymentDocumentId,
  buildTargetPaymentPatch,
  evaluateTargetPayment,
  executeAdminPaymentTransaction,
  normalizePaymentRequestId,
  remainingCentsForTarget,
  sumTargetPayments,
  type AdminPaymentInput,
  type AdminPaymentStore,
} from "../src/lib/payment-balance";

type MemoryState = {
  payments: Record<string, any>;
  targets: Record<string, any>;
  events: Record<string, any>;
  receiptCounter: number;
  paymentSeq: number;
  failUpdateTarget?: boolean;
  failAssignReceipt?: boolean;
};

function createState(input: Partial<MemoryState> = {}): MemoryState {
  return {
    payments: {},
    targets: {},
    events: {},
    receiptCounter: 0,
    paymentSeq: 0,
    ...input,
  };
}

function memoryStore(state: MemoryState): AdminPaymentStore {
  return {
    async getPayment(id) {
      return state.payments[id] ? { id, ...state.payments[id] } : null;
    },
    async getTarget(type, id) {
      const row = state.targets[`${type}:${id}`];
      return row ? { id, ...row } : null;
    },
    async getEvent(id) {
      const row = state.events[id];
      return row ? { id, ...row } : null;
    },
    async listPaymentsForTarget(targetId) {
      return Object.entries(state.payments)
        .filter(([, payment]) => payment.targetId === targetId)
        .map(([id, payment]) => ({ id, ...payment }));
    },
    async assignReceipt(data) {
      if (state.failAssignReceipt) throw new Error("Errore numerazione ricevuta");
      state.receiptCounter += 1;
      return { receiptNo: data.receiptNo || `RCP-${state.receiptCounter}`, assigned: !data.receiptNo };
    },
    setPayment(id, data) {
      state.payments[id] = { ...data };
    },
    updateTarget(type, id, patch) {
      if (state.failUpdateTarget) throw new Error("Errore aggiornamento destinazione");
      const key = `${type}:${id}`;
      state.targets[key] = { ...state.targets[key], ...patch };
    },
    newPaymentId() {
      state.paymentSeq += 1;
      return `adminpay_${state.paymentSeq}`;
    },
  };
}

/** Transazione in memoria: su errore ripristina lo stato iniziale, come Firestore. */
async function runAtomic(state: MemoryState, input: AdminPaymentInput) {
  const snapshot = structuredClone(state);
  try {
    return await executeAdminPaymentTransaction(memoryStore(state), input);
  } catch (error) {
    const restored = structuredClone(snapshot);
    for (const key of Object.keys(state)) delete (state as any)[key];
    Object.assign(state, restored);
    throw error;
  }
}

/** Richieste concorrenti serializzate sul documento di destinazione, come le transazioni Firestore. */
function concurrentRuns(state: MemoryState, inputs: AdminPaymentInput[]) {
  let chain: Promise<unknown> = Promise.resolve();
  return inputs.map((input) => {
    const run = chain.then(() => runAtomic(state, input));
    chain = run.catch(() => undefined);
    return run;
  });
}

function runConcurrent(state: MemoryState, inputs: AdminPaymentInput[]) {
  return Promise.all(concurrentRuns(state, inputs));
}

const BASE_INPUT: AdminPaymentInput = {
  targetType: "membership",
  targetId: "ms1",
  amountCents: 10000,
  paidOn: "2026-12-27",
  method: "bonifico",
  reference: "CRO 123",
  receiptNo: "",
  notes: "",
  recordedBy: "u1",
};

function membershipState(overrides: Record<string, any> = {}): MemoryState {
  return createState({
    targets: {
      "membership:ms1": {
        memberId: "m1",
        seasonYear: 2026,
        feeCents: 10000,
        paymentStatus: "da_pagare",
        ...overrides,
      },
    },
  });
}

describe("pagamento del dovuto residuo: regole", () => {
  it("accetta un pagamento parziale valido e mantiene lo stato parziale", async () => {
    const state = membershipState();
    const result = await runAtomic(state, { ...BASE_INPUT, amountCents: 4000, idempotencyKey: "req-part-1" });
    expect(result.duplicate).toBe(false);
    expect(result.paymentId).toBe("admin_req-part-1");
    expect(result.receiptNo).toBe("RCP-1");
    expect(result.amountCents).toBe(4000);
    expect(result.evaluation).toMatchObject({
      totalCents: 10000,
      paidBeforeCents: 0,
      amountCents: 4000,
      paidAfterCents: 4000,
      remainingBeforeCents: 10000,
      remainingAfterCents: 6000,
      paymentStatusAfter: "parziale",
    });
    expect(state.targets["membership:ms1"]).toMatchObject({ paymentStatus: "parziale" });
    expect(state.targets["membership:ms1"].paidOn).toBeUndefined();
    expect(state.payments["admin_req-part-1"]).toMatchObject({
      memberId: "m1",
      targetType: "membership",
      targetId: "ms1",
      amountCents: 4000,
      method: "bonifico",
      receiptNo: "RCP-1",
      recordedBy: "u1",
    });
    expect(remainingCentsForTarget({ targetType: "membership", target: { id: "ms1", ...state.targets["membership:ms1"] }, payments: Object.values(state.payments) })).toBe(6000);
  });

  it("registra il saldo esatto e aggiorna lo stato a pagato con i dati del tesseramento", async () => {
    const state = membershipState();
    const result = await runAtomic(state, { ...BASE_INPUT, amountCents: 10000, idempotencyKey: "req-full-1" });
    expect(result.evaluation).toMatchObject({
      paymentStatusAfter: "pagato",
      remainingAfterCents: 0,
      paidAfterCents: 10000,
    });
    expect(state.targets["membership:ms1"]).toMatchObject({
      paymentStatus: "pagato",
      paidOn: "2026-12-27",
      paymentMethod: "bonifico",
      receiptNo: "RCP-1",
    });
  });

  it("completa il saldo dopo un acconto e conta tutti i pagamenti persistiti", async () => {
    const state = membershipState();
    await runAtomic(state, { ...BASE_INPUT, amountCents: 4000, idempotencyKey: "req-a" });
    const result = await runAtomic(state, { ...BASE_INPUT, amountCents: 6000, idempotencyKey: "req-b" });
    expect(result.evaluation).toMatchObject({
      paidBeforeCents: 4000,
      remainingBeforeCents: 6000,
      amountCents: 6000,
      paidAfterCents: 10000,
      paymentStatusAfter: "pagato",
    });
    expect(state.targets["membership:ms1"]).toMatchObject({ paymentStatus: "pagato", receiptNo: "RCP-2" });
    expect(sumTargetPayments(Object.values(state.payments), "membership", "ms1")).toBe(10000);
  });

  it("applica le regole anche a ordini vestiario e iscrizioni evento usando i totali persistiti", async () => {
    const state = createState({
      targets: {
        "clothing_order:o1": { memberId: "m1", totalCents: 5000, paymentStatus: "da_pagare" },
        "event_registration:r1": { memberId: "m1", eventId: "e1", paymentStatus: "da_pagare" },
      },
      events: { e1: { feeCents: 2500 } },
    });
    const order = await runAtomic(state, {
      ...BASE_INPUT,
      targetType: "clothing_order",
      targetId: "o1",
      amountCents: 2000,
      idempotencyKey: "req-order-1",
    });
    expect(order.evaluation?.paymentStatusAfter).toBe("parziale");
    expect(state.targets["clothing_order:o1"].paymentStatus).toBe("parziale");
    const orderRest = await runAtomic(state, {
      ...BASE_INPUT,
      targetType: "clothing_order",
      targetId: "o1",
      amountCents: 3000,
      idempotencyKey: "req-order-2",
    });
    expect(orderRest.evaluation?.paymentStatusAfter).toBe("pagato");
    expect(state.targets["clothing_order:o1"].paymentStatus).toBe("pagato");

    const registration = await runAtomic(state, {
      ...BASE_INPUT,
      targetType: "event_registration",
      targetId: "r1",
      amountCents: 1000,
      idempotencyKey: "req-reg-1",
    });
    expect(registration.evaluation).toMatchObject({ totalCents: 2500, remainingAfterCents: 1500 });
    expect(state.targets["event_registration:r1"].paymentStatus).toBe("parziale");
  });

  it("rifiuta importi nulli, negativi o non validi", () => {
    const target = { id: "ms1", memberId: "m1", feeCents: 10000, paymentStatus: "da_pagare" };
    for (const amountCents of [null, undefined, "", 0, -100, Number.NaN, 10.5, "abc"]) {
      const result = evaluateTargetPayment({ targetType: "membership", targetId: "ms1", target, amountCents });
      expect(result).toMatchObject({ ok: false, code: "invalid_amount", error: "Inserisci un importo valido." });
    }
  });

  it("rifiuta un importo superiore al residuo", () => {
    const target = { id: "ms1", memberId: "m1", feeCents: 10000, paymentStatus: "da_pagare" };
    const payments = [{ targetType: "membership", targetId: "ms1", amountCents: 7000 }];
    const result = evaluateTargetPayment({
      targetType: "membership",
      targetId: "ms1",
      target,
      payments,
      amountCents: 4000,
    });
    expect(result).toMatchObject({ ok: false, code: "amount_exceeds_remaining", remainingCents: 3000 });
    expect(result.ok === false && result.error).toContain("residuo");
  });

  it("rifiuta una posizione già saldata, esente o con piano rate", () => {
    const base = { id: "ms1", memberId: "m1", feeCents: 10000, paymentStatus: "da_pagare" };
    expect(
      evaluateTargetPayment({ targetType: "membership", targetId: "ms1", target: { ...base, paymentStatus: "pagato" }, amountCents: 1000 }),
    ).toMatchObject({ ok: false, code: "already_settled" });
    expect(
      evaluateTargetPayment({ targetType: "clothing_order", targetId: "o1", target: { id: "o1", memberId: "m1", totalCents: 5000, paymentStatus: "pagato" }, amountCents: 1000 }),
    ).toMatchObject({ ok: false, code: "already_settled", error: "Questo ordine risulta già saldato." });
    expect(
      evaluateTargetPayment({ targetType: "membership", targetId: "ms1", target: { ...base, paymentStatus: "esente" }, amountCents: 1000 }),
    ).toMatchObject({ ok: false, code: "exempt" });
    expect(
      evaluateTargetPayment({
        targetType: "membership",
        targetId: "ms1",
        target: base,
        payments: [{ targetType: "membership", targetId: "ms1", amountCents: 10000 }],
        amountCents: 1000,
      }),
    ).toMatchObject({ ok: false, code: "already_settled" });
    const plan = {
      ...base,
      installments: [
        { number: 1, amountCents: 5000, dueDate: "2026-01-01", paidOn: "", paymentId: "" },
        { number: 2, amountCents: 5000, dueDate: "2026-02-01", paidOn: "", paymentId: "" },
      ],
    };
    expect(
      evaluateTargetPayment({ targetType: "membership", targetId: "ms1", target: plan, amountCents: 1000 }),
    ).toMatchObject({ ok: false, code: "installment_plan" });
    expect(
      evaluateTargetPayment({
        targetType: "membership",
        targetId: "ms1",
        target: {
          ...plan,
          installments: plan.installments.map((row) => ({ ...row, paidOn: "2026-01-02", paymentId: `p${row.number}` })),
        },
        amountCents: 1000,
      }),
    ).toMatchObject({ ok: false, code: "already_settled" });
  });

  it("costruisce la patch di destinazione per parziale e saldo", () => {
    const partial = evaluateTargetPayment({
      targetType: "membership",
      targetId: "ms1",
      target: { id: "ms1", memberId: "m1", feeCents: 10000, paymentStatus: "da_pagare" },
      payments: [],
      amountCents: 3000,
    });
    if (partial.ok === false) throw new Error(partial.error);
    expect(buildTargetPaymentPatch(partial, { paidOn: "2026-12-27", method: "pos", receiptNo: "R1" })).toEqual({
      paymentStatus: "parziale",
    });
    const full = evaluateTargetPayment({
      targetType: "membership",
      targetId: "ms1",
      target: { id: "ms1", memberId: "m1", feeCents: 10000, paymentStatus: "da_pagare" },
      payments: [],
      amountCents: 10000,
    });
    if (full.ok === false) throw new Error(full.error);
    expect(buildTargetPaymentPatch(full, { paidOn: "2026-12-27", method: "pos", receiptNo: "R1" })).toEqual({
      paymentStatus: "pagato",
      paidOn: "2026-12-27",
      paymentMethod: "pos",
      receiptNo: "R1",
    });
  });

  it("usa il socio del documento e ignora il socio inviato dal client", async () => {
    const state = membershipState({ memberId: "m-vero" });
    const result = await runAtomic(state, { ...BASE_INPUT, memberId: "m-client", amountCents: 1000 });
    expect(result.memberId).toBe("m-vero");
    expect(state.payments[result.paymentId].memberId).toBe("m-vero");
  });

  it("calcola il residuo per i moduli e normalizza la chiave di richiesta", () => {
    const membership = { id: "ms1", memberId: "m1", feeCents: 10000, paymentStatus: "parziale" };
    expect(
      remainingCentsForTarget({
        targetType: "membership",
        target: membership,
        payments: [{ targetType: "membership", targetId: "ms1", amountCents: 2500 }],
      }),
    ).toBe(7500);
    expect(remainingCentsForTarget({ targetType: "membership", target: { ...membership, paymentStatus: "pagato" }, payments: [] })).toBe(0);
    expect(remainingCentsForTarget({ targetType: "event_registration", target: { id: "r1", memberId: "m1" }, event: { feeCents: 1500 }, payments: [] })).toBe(1500);
    expect(normalizePaymentRequestId("req-1234")).toBe("req-1234");
    expect(normalizePaymentRequestId("chiave con spazi")).toBe("");
    expect(normalizePaymentRequestId("a")).toBe("");
    expect(adminPaymentDocumentId("req-1234")).toBe("admin_req-1234");
    expect(adminPaymentDocumentId("")).toBe("");
  });
});

describe("pagamento del dovuto residuo: atomicità, idempotenza e concorrenza", () => {
  it("non registra due volte una richiesta duplicata con la stessa chiave", async () => {
    const state = membershipState();
    const first = await runAtomic(state, { ...BASE_INPUT, amountCents: 4000, idempotencyKey: "req-dup-1" });
    const second = await runAtomic(state, { ...BASE_INPUT, amountCents: 4000, idempotencyKey: "req-dup-1" });
    expect(first.duplicate).toBe(false);
    expect(second.duplicate).toBe(true);
    expect(second.paymentId).toBe(first.paymentId);
    expect(second.receiptNo).toBe(first.receiptNo);
    expect(second.amountCents).toBe(4000);
    expect(Object.keys(state.payments)).toHaveLength(1);
    expect(state.receiptCounter).toBe(1);
    expect(state.targets["membership:ms1"].paymentStatus).toBe("parziale");
  });

  it("rifiuta una chiave di richiesta riutilizzata su un altro documento", async () => {
    const state = membershipState();
    await runAtomic(state, { ...BASE_INPUT, amountCents: 1000, idempotencyKey: "req-shared" });
    await expect(
      runAtomic(state, { ...BASE_INPUT, targetId: "ms2", amountCents: 1000, idempotencyKey: "req-shared" }),
    ).rejects.toThrow("Identificativo richiesta pagamento già utilizzato.");
    expect(Object.keys(state.payments)).toHaveLength(1);
  });

  it("con due richieste concorrenti a saldo una sola incassa e l'altra trova già saldato", async () => {
    const state = membershipState();
    const outcomes = await Promise.allSettled(
      concurrentRuns(state, [
        { ...BASE_INPUT, amountCents: 10000, idempotencyKey: "req-conc-a" },
        { ...BASE_INPUT, amountCents: 10000, idempotencyKey: "req-conc-b" },
      ]),
    );
    const fulfilled: any[] = [];
    const rejected: any[] = [];
    for (const row of outcomes) {
      if (row.status === "fulfilled") fulfilled.push(row);
      else rejected.push(row);
    }
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(String(rejected[0].reason?.message || rejected[0].reason)).toContain("già saldata");
    expect(Object.keys(state.payments)).toHaveLength(1);
    expect(sumTargetPayments(Object.values(state.payments), "membership", "ms1")).toBe(10000);
    expect(state.targets["membership:ms1"].paymentStatus).toBe("pagato");
  });

  it("con due richieste concorrenti parziali somma i pagamenti e non supera il residuo", async () => {
    const state = membershipState();
    await runConcurrent(state, [
      { ...BASE_INPUT, amountCents: 4000, idempotencyKey: "req-conc-c" },
      { ...BASE_INPUT, amountCents: 4000, idempotencyKey: "req-conc-d" },
    ]);
    expect(Object.keys(state.payments)).toHaveLength(2);
    expect(sumTargetPayments(Object.values(state.payments), "membership", "ms1")).toBe(8000);
    expect(state.targets["membership:ms1"].paymentStatus).toBe("parziale");

    await expect(
      runAtomic(state, { ...BASE_INPUT, amountCents: 3000, idempotencyKey: "req-conc-e" }),
    ).rejects.toThrow("residuo");
    expect(Object.keys(state.payments)).toHaveLength(2);
    expect(state.targets["membership:ms1"].paymentStatus).toBe("parziale");
  });

  it("con due richieste concorrenti identiche registra un solo pagamento", async () => {
    const state = membershipState();
    const results = await runConcurrent(state, [
      { ...BASE_INPUT, amountCents: 4000, idempotencyKey: "req-conc-dup" },
      { ...BASE_INPUT, amountCents: 4000, idempotencyKey: "req-conc-dup" },
    ]);
    expect(results.filter((row) => !row.duplicate)).toHaveLength(1);
    expect(results.filter((row) => row.duplicate)).toHaveLength(1);
    expect(Object.keys(state.payments)).toHaveLength(1);
    expect(state.receiptCounter).toBe(1);
  });

  it("se l'aggiornamento fallisce a metà non lascia pagamento né stato parziale", async () => {
    const state = membershipState();
    state.failUpdateTarget = true;
    await expect(runAtomic(state, { ...BASE_INPUT, amountCents: 4000, idempotencyKey: "req-fail-1" })).rejects.toThrow(
      "Errore aggiornamento destinazione",
    );
    expect(state.payments).toEqual({});
    expect(state.receiptCounter).toBe(0);
    expect(state.targets["membership:ms1"]).toMatchObject({ paymentStatus: "da_pagare" });
    expect(state.targets["membership:ms1"].paidOn).toBeUndefined();

    state.failUpdateTarget = false;
    const retry = await runAtomic(state, { ...BASE_INPUT, amountCents: 4000, idempotencyKey: "req-fail-1" });
    expect(retry.duplicate).toBe(false);
    expect(Object.keys(state.payments)).toHaveLength(1);
    expect(state.targets["membership:ms1"].paymentStatus).toBe("parziale");
  });

  it("un errore di validazione o della numerazione non lascia scritture parziali", async () => {
    const state = membershipState();
    await expect(runAtomic(state, { ...BASE_INPUT, amountCents: 20000, idempotencyKey: "req-too-much" })).rejects.toThrow(
      "residuo",
    );
    expect(state.payments).toEqual({});
    expect(state.receiptCounter).toBe(0);
    expect(state.targets["membership:ms1"].paymentStatus).toBe("da_pagare");

    state.failAssignReceipt = true;
    await expect(
      runAtomic(state, { ...BASE_INPUT, amountCents: 4000, idempotencyKey: "req-receipt-fail" }),
    ).rejects.toThrow("Errore numerazione ricevuta");
    expect(state.payments).toEqual({});
    expect(state.receiptCounter).toBe(0);
    expect(state.targets["membership:ms1"].paymentStatus).toBe("da_pagare");
  });

  it("segnala destinazione o evento mancante", async () => {
    const state = createState({
      targets: { "event_registration:r1": { memberId: "m1", eventId: "e-manca", paymentStatus: "da_pagare" } },
    });
    await expect(
      runAtomic(state, { ...BASE_INPUT, targetType: "membership", targetId: "manca", amountCents: 1000 }),
    ).rejects.toThrow("Tesseramento non trovato.");
    await expect(
      runAtomic(state, { ...BASE_INPUT, targetType: "event_registration", targetId: "r1", amountCents: 1000 }),
    ).rejects.toThrow("Evento dell'iscrizione non trovato.");
    await expect(
      runAtomic(state, { ...BASE_INPUT, targetType: "altro", targetId: "x", amountCents: 1000 }),
    ).rejects.toThrow("Tipo di pagamento non supportato.");
  });
});

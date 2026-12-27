import { describe, expect, it } from "vitest";
import {
  ReceiptClaimCollisionError,
  ReceiptDuplicateError,
  executeReceiptAssignment,
  normalizeReceiptNumberKey,
  receiptClaimDocumentId,
  runWithReceiptRetry,
  type ReceiptAssignmentInput,
  type ReceiptAssignmentStore,
} from "../src/lib/receipt-uniqueness";

type MemoryState = {
  settings: Record<string, any>;
  counter: Record<string, any>;
  payments: Record<string, { id: string; receiptNo: string; [key: string]: any }>;
  claims: Record<string, any>;
  createAttempts: number;
  simulateCollisionFor?: string;
  competingPaymentId?: string;
  simulated?: boolean;
};

function createState(overrides: Partial<MemoryState> = {}): MemoryState {
  return {
    settings: { prefix: "PB-", startNumber: 1, yearlyReset: true },
    counter: {},
    payments: {},
    claims: {},
    createAttempts: 0,
    ...overrides,
  };
}

function memoryStore(state: MemoryState): ReceiptAssignmentStore {
  return {
    async getReceiptSettings() {
      return structuredClone(state.settings);
    },
    async getReceiptCounter() {
      return structuredClone(state.counter);
    },
    async listReceiptNumbers(base) {
      return Object.values(state.payments)
        .map((payment) => String(payment.receiptNo || "").trim())
        .filter((number) => number && number.startsWith(base))
        .sort()
        .reverse()
        .slice(0, 100);
    },
    async findPaymentsByReceiptNo(receiptNo) {
      return Object.entries(state.payments)
        .filter(([, payment]) => String(payment.receiptNo || "").trim() === receiptNo)
        .map(([id, payment]) => ({ id, receiptNo: payment.receiptNo }));
    },
    async getReceiptClaim(claimId) {
      const row = state.claims[claimId];
      return row ? structuredClone({ id: claimId, ...row }) : null;
    },
    createReceiptClaim(claimId, data) {
      state.createAttempts += 1;
      if (state.simulateCollisionFor === data.receiptNo && !state.simulated) {
        state.simulated = true;
        state.claims[claimId] = {
          receiptNo: data.receiptNo,
          paymentId: state.competingPaymentId || "altro-pagamento",
          year: data.year,
          assigned: data.source === "auto",
          source: data.source,
          createdAt: "2026-12-27T09:00:00.000Z",
        };
        throw new ReceiptClaimCollisionError();
      }
      if (state.claims[claimId]) throw new ReceiptClaimCollisionError();
      state.claims[claimId] = structuredClone(data);
    },
    setReceiptCounter(value) {
      state.counter = structuredClone(value);
    },
  };
}

function assign(state: MemoryState, input: ReceiptAssignmentInput) {
  return runWithReceiptRetry(() => executeReceiptAssignment(memoryStore(state), input));
}

describe("unicità dei numeri ricevuta: vincolo persistente e regole", () => {
  it("calcola una chiave e un id documento deterministici per il numero ricevuta", () => {
    expect(normalizeReceiptNumberKey("  PB-2026-0001  ")).toBe("PB-2026-0001");
    expect(receiptClaimDocumentId("PB-2026-0001")).toMatch(/^rcpt_[a-f0-9]{64}$/);
    expect(receiptClaimDocumentId("  PB-2026-0001  ")).toBe(receiptClaimDocumentId("PB-2026-0001"));
    expect(receiptClaimDocumentId("PB-2026-0002")).not.toBe(receiptClaimDocumentId("PB-2026-0001"));
    expect(receiptClaimDocumentId("")).toBe("");
  });

  it("genera numeri sequenziali con un documento di vincolo per ogni ricevuta", async () => {
    const state = createState();
    const first = await assign(state, { year: "2026", paymentId: "p1", nowIso: "2026-12-27T10:00:00.000Z" });
    expect(first).toMatchObject({
      receiptNo: "PB-2026-0001",
      assigned: true,
      source: "auto",
      paymentId: "p1",
    });
    expect(state.claims[first.claimId]).toMatchObject({
      receiptNo: "PB-2026-0001",
      paymentId: "p1",
      year: "2026",
      assigned: true,
      source: "auto",
      createdAt: "2026-12-27T10:00:00.000Z",
    });
    expect(state.counter).toMatchObject({ byYear: { "2026": 1 }, globalLast: 0 });

    state.payments.p1 = { id: "p1", receiptNo: first.receiptNo };
    const second = await assign(state, { year: "2026", paymentId: "p2" });
    expect(second).toMatchObject({
      receiptNo: "PB-2026-0002",
      assigned: true,
      source: "auto",
      paymentId: "p2",
    });
    expect(Object.keys(state.claims)).toHaveLength(2);
    expect(state.counter).toMatchObject({ byYear: { "2026": 2 }, globalLast: 0 });
  });

  it("allinea il contatore per un numero manuale più alto e riparte dal successivo", async () => {
    const state = createState();
    const manual = await assign(state, {
      year: "2026",
      paymentId: "p1",
      receiptNo: " PB-2026-0050 ",
    });
    expect(manual).toMatchObject({
      receiptNo: "PB-2026-0050",
      assigned: false,
      source: "manual",
    });
    expect(state.claims[manual.claimId]).toMatchObject({
      receiptNo: "PB-2026-0050",
      paymentId: "p1",
      assigned: false,
      source: "manual",
    });
    expect(state.counter).toMatchObject({ byYear: { "2026": 50 }, globalLast: 0 });
    state.payments.p1 = { id: "p1", receiptNo: manual.receiptNo };

    const next = await assign(state, { year: "2026", paymentId: "p2" });
    expect(next.receiptNo).toBe("PB-2026-0051");
    expect(next.assigned).toBe(true);
  });
});

describe("unicità dei numeri ricevuta: concorrenza, collisioni e retry", () => {
  it("con richieste concorrenti assegna numeri distinti e nessuna ricevuta doppia", async () => {
    const state = createState();
    const results = await Promise.all(
      [1, 2, 3, 4].map((n) => assign(state, { year: "2026", paymentId: `p${n}` })),
    );
    const receiptNumbers = results.map((row) => row.receiptNo).sort();
    expect(receiptNumbers).toEqual(["PB-2026-0001", "PB-2026-0002", "PB-2026-0003", "PB-2026-0004"]);
    expect(new Set(results.map((row) => row.claimId)).size).toBe(4);
    expect(Object.keys(state.claims)).toHaveLength(4);
    expect(Object.values(state.claims).map((claim: any) => claim.paymentId).sort()).toEqual(["p1", "p2", "p3", "p4"]);
    expect(state.counter).toMatchObject({ byYear: { "2026": 4 }, globalLast: 0 });
  });

  it("simula una collisione sul vincolo, riprova e assegna il numero successivo libero", async () => {
    const state = createState({
      simulateCollisionFor: "PB-2026-0001",
      competingPaymentId: "altro-pagamento",
    });
    const result = await assign(state, { year: "2026", paymentId: "p-nuovo" });
    expect(result).toMatchObject({
      receiptNo: "PB-2026-0002",
      assigned: true,
      source: "auto",
      paymentId: "p-nuovo",
    });
    expect(state.simulated).toBe(true);
    expect(state.createAttempts).toBe(2);
    const claims = Object.values(state.claims);
    expect(claims).toHaveLength(2);
    expect(claims.find((claim: any) => claim.receiptNo === "PB-2026-0001")).toMatchObject({
      paymentId: "altro-pagamento",
    });
    expect(claims.find((claim: any) => claim.receiptNo === "PB-2026-0002")).toMatchObject({
      paymentId: "p-nuovo",
    });
    expect(state.counter).toMatchObject({ byYear: { "2026": 2 } });
  });

  it("riprova sugli errori di conflitto Firestore e non su un duplicato manuale", async () => {
    let attempts = 0;
    const value = await runWithReceiptRetry(async () => {
      attempts += 1;
      if (attempts === 1) {
        const error: any = new Error("6 ALREADY_EXISTS");
        error.code = 6;
        throw error;
      }
      return "assegnata";
    });
    expect(value).toBe("assegnata");
    expect(attempts).toBe(2);

    attempts = 0;
    await expect(
      runWithReceiptRetry(async () => {
        attempts += 1;
        const error: any = new Error("transazione annullata");
        error.code = 10;
        throw error;
      }, { maxAttempts: 3 }),
    ).rejects.toThrow("dopo 3 tentativi");
    expect(attempts).toBe(3);

    attempts = 0;
    await expect(
      runWithReceiptRetry(async () => {
        attempts += 1;
        throw new ReceiptDuplicateError("PB-2026-0001");
      }),
    ).rejects.toThrow("PB-2026-0001 già utilizzato");
    expect(attempts).toBe(1);

    attempts = 0;
    await expect(
      runWithReceiptRetry(async () => {
        attempts += 1;
        throw new Error("Errore diverso");
      }),
    ).rejects.toThrow("Errore diverso");
    expect(attempts).toBe(1);
  });

  it("un duplicato manuale concorrente non viene registrato due volte", async () => {
    const state = createState({
      simulateCollisionFor: "PB-2026-0010",
      competingPaymentId: "altro-pagamento",
    });
    await expect(
      assign(state, { year: "2026", paymentId: "p-nuovo", receiptNo: "PB-2026-0010" }),
    ).rejects.toThrow("PB-2026-0010 già utilizzato");
    expect(state.claims[receiptClaimDocumentId("PB-2026-0010")]).toMatchObject({
      paymentId: "altro-pagamento",
    });
    expect(state.claims[receiptClaimDocumentId("PB-2026-0010")].paymentId).not.toBe("p-nuovo");
  });
});

describe("unicità dei numeri ricevuta: impossibilità di duplicare ricevute già emesse", () => {
  it("rifiuta un numero manuale già usato da un pagamento con vincolo", async () => {
    const state = createState();
    const first = await assign(state, { year: "2026", paymentId: "p1" });
    state.payments.p1 = { id: "p1", receiptNo: first.receiptNo };
    const claimBefore = structuredClone(state.claims[first.claimId]);
    const paymentBefore = structuredClone(state.payments.p1);

    await expect(
      assign(state, { year: "2026", paymentId: "p2", receiptNo: first.receiptNo }),
    ).rejects.toThrow("PB-2026-0001 già utilizzato");
    expect(state.claims[first.claimId]).toEqual(claimBefore);
    expect(state.payments.p1).toEqual(paymentBefore);
    expect(Object.keys(state.claims)).toHaveLength(1);
    expect(state.payments.p2).toBeUndefined();
  });

  it("rifiuta un numero manuale già emesso anche se il pagamento è precedente al vincolo", async () => {
    const state = createState();
    state.payments.legacy = { id: "legacy", receiptNo: "PB-2026-0042" };
    const before = structuredClone(state.payments.legacy);

    await expect(
      assign(state, { year: "2026", paymentId: "p2", receiptNo: "PB-2026-0042" }),
    ).rejects.toThrow("PB-2026-0042 già utilizzato");
    expect(state.payments.legacy).toEqual(before);
    expect(state.claims[receiptClaimDocumentId("PB-2026-0042")]).toBeUndefined();
  });

  it("non rinumera le ricevute esistenti e salta un vincolo già occupato", async () => {
    const state = createState();
    state.payments.legacy = { id: "legacy", receiptNo: "PB-2026-0001" };
    const occupiedClaimId = receiptClaimDocumentId("PB-2026-0002");
    state.claims[occupiedClaimId] = {
      receiptNo: "PB-2026-0002",
      paymentId: "p-occupato",
      year: "2026",
      assigned: true,
      source: "auto",
      createdAt: "2026-12-27T08:00:00.000Z",
    };

    const result = await assign(state, { year: "2026", paymentId: "p-nuovo" });
    expect(result.receiptNo).toBe("PB-2026-0003");
    expect(state.payments.legacy).toEqual({ id: "legacy", receiptNo: "PB-2026-0001" });
    expect(state.claims[occupiedClaimId].paymentId).toBe("p-occupato");
    expect(state.claims[result.claimId]).toMatchObject({ receiptNo: "PB-2026-0003", paymentId: "p-nuovo" });
  });
});

import { describe, expect, it } from "vitest";
import {
  availableReimbursementYears,
  buildReimbursementExpenseDescription,
  filterReimbursementsForList,
  hasReimbursementFilters,
  isReimbursementPaid,
  normalizeReimbursement,
  normalizeReimbursementFilters,
  normalizeReimbursementStatus,
  reimbursementStatusLabel,
  reimbursementYear,
  summarizeReimbursements,
} from "../src/lib/reimbursements";

const REIMBURSEMENTS = [
  {
    id: "r1",
    date: "2026-03-10",
    memberId: "m1",
    memberName: "Mario Rossi",
    description: "Trasferta trasferta",
    amountCents: 4500,
    method: "bonifico",
    notes: "Carburante",
    status: "da_rimborsare",
  },
  {
    id: "r2",
    date: "2026-02-01",
    memberId: "m2",
    memberName: "Lucia Bianchi",
    description: "Materiale gara",
    amountCents: 12000,
    method: "contanti",
    notes: "",
    status: "rimborsato",
    reimbursedAt: "2026-02-03",
    reimbursedBy: "u1",
    reimbursedByName: "Admin",
    expenseId: "e1",
  },
  {
    id: "r3",
    date: "2025-12-20",
    memberId: "m1",
    memberName: "Mario Rossi",
    description: "Quota percorso",
    amountCents: 3000,
    method: "carta",
    notes: "",
    status: "rimborsato",
  },
  {
    id: "r4",
    date: "2026-03-05",
    memberId: "m3",
    memberName: "Paolo Verdi",
    description: "Riparazione bici",
    amountCents: 2300,
    method: "non valido",
    notes: "",
  },
];

describe("rimborsi: normalizzazione", () => {
  it("normalizza stato ed etichetta", () => {
    expect(normalizeReimbursementStatus("da_rimborsare")).toBe("da_rimborsare");
    expect(normalizeReimbursementStatus(" Da rimborsare ")).toBe("da_rimborsare");
    expect(normalizeReimbursementStatus("RIMBORSATO")).toBe("rimborsato");
    expect(normalizeReimbursementStatus("pagato")).toBe("rimborsato");
    expect(normalizeReimbursementStatus("sconosciuto")).toBe("");
    expect(reimbursementStatusLabel("rimborsato")).toBe("Rimborsato");
    expect(reimbursementStatusLabel("")).toBe("Da rimborsare");
    expect(reimbursementStatusLabel("sconosciuto")).toBe("Da rimborsare");
  });

  it("normalizza i campi in camelCase e snake_case", () => {
    expect(
      normalizeReimbursement({
        data: "2026-03-10",
        member_id: " m1 ",
        member_name: " Mario   Rossi ",
        causale: " Trasferta   gara ",
        amount_cents: 4500.4,
        metodo: "Bonifico",
        note: " Carburante ",
        stato: "Da rimborsare",
      }),
    ).toEqual({
      date: "2026-03-10",
      memberId: "m1",
      memberName: "Mario Rossi",
      description: "Trasferta gara",
      amountCents: 4500,
      method: "bonifico",
      notes: "Carburante",
      status: "da_rimborsare",
    });
    expect(normalizeReimbursement()).toEqual({
      date: "",
      memberId: "",
      memberName: "",
      description: "",
      amountCents: 0,
      method: "altro",
      notes: "",
      status: "da_rimborsare",
    });
    expect(normalizeReimbursement({ date: "2026-02-31", amountCents: -50, method: "boh" })).toMatchObject({
      date: "",
      amountCents: 0,
      method: "altro",
      status: "da_rimborsare",
    });
  });

  it("considera rimborsato un rimborso con spesa collegata", () => {
    expect(normalizeReimbursement({ status: "da_rimborsare", expenseId: "e1" }).status).toBe("rimborsato");
    expect(isReimbursementPaid({ status: "rimborsato" })).toBe(true);
    expect(isReimbursementPaid({ status: "da_rimborsare", expense_id: "e1" })).toBe(true);
    expect(isReimbursementPaid({ status: "da_rimborsare" })).toBe(false);
    expect(isReimbursementPaid(null)).toBe(false);
  });

  it("compone la descrizione del movimento collegato", () => {
    expect(buildReimbursementExpenseDescription("Mario Rossi", "Trasferta gara")).toBe(
      "Rimborso a Mario Rossi: Trasferta gara",
    );
    expect(buildReimbursementExpenseDescription("", " Materiale ")).toBe("Rimborso a socio: Materiale");
    expect(buildReimbursementExpenseDescription("Lucia Bianchi", "")).toBe("Rimborso a Lucia Bianchi");
  });
});

describe("rimborsi: filtri e totali", () => {
  it("normalizza i filtri per anno e stato", () => {
    expect(normalizeReimbursementFilters({ anno: "2026", stato: "da_rimborsare" })).toEqual({
      year: "2026",
      status: "da_rimborsare",
    });
    expect(normalizeReimbursementFilters({ year: 2025, status: " Rimborsato " })).toEqual({
      year: "2025",
      status: "rimborsato",
    });
    expect(normalizeReimbursementFilters({ year: "99", status: "boh" })).toEqual({ year: "", status: "" });
    expect(hasReimbursementFilters({ anno: "2026" })).toBe(true);
    expect(hasReimbursementFilters({ stato: "rimborsato" })).toBe(true);
    expect(hasReimbursementFilters({})).toBe(false);
  });

  it("ricava anni e filtra per anno e stato ordinando dal più recente", () => {
    expect(reimbursementYear(REIMBURSEMENTS[0])).toBe("2026");
    expect(reimbursementYear({ date: "non-valida" })).toBe("");
    expect(availableReimbursementYears(REIMBURSEMENTS, "2026", "2024")).toEqual(["2026", "2025", "2024"]);
    expect(filterReimbursementsForList(REIMBURSEMENTS, { anno: "2026" }).map((row) => row.id)).toEqual([
      "r1",
      "r4",
      "r2",
    ]);
    expect(filterReimbursementsForList(REIMBURSEMENTS, { anno: "2026", stato: "rimborsato" }).map((row) => row.id)).toEqual([
      "r2",
    ]);
    expect(filterReimbursementsForList(REIMBURSEMENTS, { stato: "da_rimborsare" }).map((row) => row.id)).toEqual([
      "r1",
      "r4",
    ]);
    expect(filterReimbursementsForList([], { anno: "2026" })).toEqual([]);
  });

  it("calcola totale da rimborsare, totale rimborsato e numero rimborsi", () => {
    expect(summarizeReimbursements(REIMBURSEMENTS)).toEqual({
      toPayCents: 6800,
      paidCents: 15000,
      toPayCount: 2,
      paidCount: 2,
      count: 4,
    });
    expect(summarizeReimbursements([])).toEqual({
      toPayCents: 0,
      paidCents: 0,
      toPayCount: 0,
      paidCount: 0,
      count: 0,
    });
    expect(summarizeReimbursements(filterReimbursementsForList(REIMBURSEMENTS, { anno: "2026" }))).toEqual({
      toPayCents: 6800,
      paidCents: 12000,
      toPayCount: 2,
      paidCount: 1,
      count: 3,
    });
  });
});

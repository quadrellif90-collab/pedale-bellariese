import { describe, expect, it } from "vitest";
import {
  buildExpenseBudgetSummary,
  compareExpenseBudget,
  expenseBudgetMonthKey,
  expenseBudgetMonthLabel,
  normalizeExpenseBudgets,
} from "../src/lib/expense-budget";

const EXPENSES = [
  { id: "e1", date: "2026-12-03", category: "quota_federale", amountCents: 30000 },
  { id: "e2", date: "2026-12-10", category: "materiale", amountCents: 12000 },
  { id: "e3", date: "2026-12-15", category: "materiale", amountCents: 3000 },
  { id: "e4", date: "2026-11-30", category: "quota_federale", amountCents: 99999 },
  { id: "e5", date: "2026-12-20", category: "sconosciuta", amountCents: 500 },
  { id: "e6", date: "non-valida", category: "eventi", amountCents: 700 },
];

describe("budget spese: normalizzazione e calendario", () => {
  it("normalizza i budget tenendo solo categorie note e importi positivi in centesimi", () => {
    expect(normalizeExpenseBudgets()).toEqual({});
    expect(normalizeExpenseBudgets("non valido")).toEqual({});
    expect(
      normalizeExpenseBudgets({
        quota_federale: "50000",
        materiale: 20000.6,
        eventi: 0,
        assicurazione: -100,
        altro: "abc",
        sconosciuta: 9999,
      }),
    ).toEqual({ quota_federale: 50000, materiale: 20001 });
  });

  it("calcola chiave ed etichetta del mese corrente", () => {
    expect(expenseBudgetMonthKey("2026-12-28")).toBe("2026-12");
    expect(expenseBudgetMonthKey("2026-01-01")).toBe("2026-01");
    expect(expenseBudgetMonthKey("non-valida")).toMatch(/^\d{4}-\d{2}$/);
    expect(expenseBudgetMonthLabel("2026-12")).toBe("Dicembre 2026");
    expect(expenseBudgetMonthLabel("2026-13")).toBe("");
  });
});

describe("budget spese: confronto budget e speso", () => {
  it("senza budget segnala nessun budget e residuo assente", () => {
    expect(compareExpenseBudget(0, 5000)).toEqual({
      hasBudget: false,
      budgetCents: 0,
      spentCents: 5000,
      remainingCents: null,
      overBudget: false,
      percentUsed: 0,
      barPercent: 0,
    });
  });

  it("calcola residuo, percentuale e barra entro il budget", () => {
    expect(compareExpenseBudget(50000, 20000)).toEqual({
      hasBudget: true,
      budgetCents: 50000,
      spentCents: 20000,
      remainingCents: 30000,
      overBudget: false,
      percentUsed: 40,
      barPercent: 40,
    });
    expect(compareExpenseBudget(50000, 0)).toMatchObject({ percentUsed: 0, barPercent: 0, remainingCents: 50000 });
    expect(compareExpenseBudget(50000, 1)).toMatchObject({ percentUsed: 0, barPercent: 1 });
    expect(compareExpenseBudget(10000, 10000)).toMatchObject({
      remainingCents: 0,
      overBudget: false,
      percentUsed: 100,
      barPercent: 100,
    });
  });

  it("evidenzia il superamento con residuo negativo e barra piena", () => {
    expect(compareExpenseBudget(10000, 12500)).toEqual({
      hasBudget: true,
      budgetCents: 10000,
      spentCents: 12500,
      remainingCents: -2500,
      overBudget: true,
      percentUsed: 125,
      barPercent: 100,
    });
    expect(compareExpenseBudget(-200, -50)).toMatchObject({ hasBudget: false, budgetCents: 0, spentCents: 0 });
  });
});

describe("budget spese: riepilogo per categoria del mese corrente", () => {
  it("mostra budget, speso, residuo e stato per ogni categoria", () => {
    const summary = buildExpenseBudgetSummary({
      budgets: { quota_federale: 50000, materiale: 10000, eventi: 20000 },
      expenses: EXPENSES,
      today: "2026-12-15",
    });
    expect(summary.monthKey).toBe("2026-12");
    expect(summary.monthLabel).toBe("Dicembre 2026");
    expect(summary.rows.map((row) => row.category)).toEqual([
      "quota_federale",
      "materiale",
      "eventi",
      "assicurazione",
      "altro",
    ]);
    expect(summary.rows[0]).toMatchObject({
      category: "quota_federale",
      label: "Quota federale",
      hasBudget: true,
      budgetCents: 50000,
      spentCents: 30000,
      remainingCents: 20000,
      overBudget: false,
      percentUsed: 60,
      barPercent: 60,
    });
    expect(summary.rows[1]).toMatchObject({
      category: "materiale",
      hasBudget: true,
      budgetCents: 10000,
      spentCents: 15000,
      remainingCents: -5000,
      overBudget: true,
      percentUsed: 150,
      barPercent: 100,
    });
    expect(summary.rows[2]).toMatchObject({
      category: "eventi",
      hasBudget: true,
      spentCents: 0,
      remainingCents: 20000,
      barPercent: 0,
    });
    expect(summary.rows[3]).toMatchObject({
      category: "assicurazione",
      hasBudget: false,
      budgetCents: 0,
      spentCents: 0,
      remainingCents: null,
      overBudget: false,
      barPercent: 0,
    });
    expect(summary.rows[4]).toMatchObject({
      category: "altro",
      hasBudget: false,
      spentCents: 500,
      remainingCents: null,
    });
  });

  it("gestisce nessun budget e nessuna spesa del mese", () => {
    const summary = buildExpenseBudgetSummary({ budgets: {}, expenses: [], today: "2026-12-15" });
    expect(summary.rows).toHaveLength(5);
    expect(summary.rows.every((row) => row.hasBudget === false && row.spentCents === 0)).toBe(true);
  });
});

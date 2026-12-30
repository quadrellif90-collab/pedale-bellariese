import { describe, expect, it } from "vitest";
import { buildAnnualBalanceComparison } from "../src/lib/annual-balance-compare";

const ROWS = [
  { date: "2026-01-15", grossCents: 10000, season: "2026" },
  { date: "2026-03-10", grossCents: 5000, season: "2026" },
  { date: "2025-02-01", grossCents: 8000, season: "2025" },
  { date: "2024-04-01", grossCents: 4000, season: "2024" },
  { date: "non-valida", grossCents: 9999, season: "2026" },
];

const EXPENSES = [
  { id: "x1", date: "2026-01-20", category: "quota_federale", amountCents: 4000 },
  { id: "x2", date: "2026-02-05", category: "materiale", amountCents: 2000 },
  { id: "x3", date: "2025-01-10", category: "quota_federale", amountCents: 3000 },
  { id: "x4", date: "2024-04-15", category: "eventi", amountCents: 1000 },
];

describe("confronto bilancio tra due anni", () => {
  it("mette a confronto l'anno scelto con quello richiesto", () => {
    const comparison = buildAnnualBalanceComparison({
      year: "2026",
      compareYear: "2024",
      primaNotaRows: ROWS,
      expenses: EXPENSES,
    });
    expect(comparison.year).toBe("2026");
    expect(comparison.compareYear).toBe("2024");
    expect(comparison.selected).toEqual({ year: "2026", incomeCents: 15000, expenseCents: 6000, balanceCents: 9000 });
    expect(comparison.compare).toEqual({ year: "2024", incomeCents: 4000, expenseCents: 1000, balanceCents: 3000 });
    expect(comparison.metrics).toEqual([
      {
        key: "income",
        label: "Incassato",
        compareCents: 4000,
        selectedCents: 15000,
        deltaCents: 11000,
        deltaPercent: 275,
      },
      {
        key: "expense",
        label: "Spese",
        compareCents: 1000,
        selectedCents: 6000,
        deltaCents: 5000,
        deltaPercent: 500,
      },
      {
        key: "balance",
        label: "Saldo",
        compareCents: 3000,
        selectedCents: 9000,
        deltaCents: 6000,
        deltaPercent: 200,
      },
    ]);
    expect(comparison.categories).toEqual([
      {
        category: "quota_federale",
        label: "Quota federale",
        compareCents: 0,
        selectedCents: 4000,
        deltaCents: 4000,
        deltaPercent: null,
      },
      {
        category: "materiale",
        label: "Materiale",
        compareCents: 0,
        selectedCents: 2000,
        deltaCents: 2000,
        deltaPercent: null,
      },
      {
        category: "eventi",
        label: "Eventi",
        compareCents: 1000,
        selectedCents: 0,
        deltaCents: -1000,
        deltaPercent: -100,
      },
    ]);
    expect(comparison.months).toHaveLength(12);
    expect(comparison.months[0]).toMatchObject({
      month: 1,
      monthLabel: "Gennaio",
      compareIncomeCents: 0,
      selectedIncomeCents: 10000,
      incomeDeltaCents: 10000,
      compareExpenseCents: 0,
      selectedExpenseCents: 4000,
      expenseDeltaCents: 4000,
      compareBalanceCents: 0,
      selectedBalanceCents: 6000,
      balanceDeltaCents: 6000,
    });
    expect(comparison.months[3]).toMatchObject({
      month: 4,
      compareIncomeCents: 4000,
      selectedIncomeCents: 0,
      incomeDeltaCents: -4000,
      compareExpenseCents: 1000,
      selectedExpenseCents: 0,
      expenseDeltaCents: -1000,
      compareBalanceCents: 3000,
      selectedBalanceCents: 0,
      balanceDeltaCents: -3000,
    });
    expect(comparison.months[1]).toMatchObject({
      month: 2,
      compareIncomeCents: 0,
      selectedIncomeCents: 0,
      incomeDeltaCents: 0,
      compareExpenseCents: 0,
      selectedExpenseCents: 2000,
      expenseDeltaCents: 2000,
      compareBalanceCents: 0,
      selectedBalanceCents: -2000,
      balanceDeltaCents: -2000,
    });
  });

  it("usa l'anno precedente come confronto predefinito o se l'anno richiesto non è valido", () => {
    const fallback = buildAnnualBalanceComparison({ year: "2026", primaNotaRows: ROWS, expenses: EXPENSES });
    expect(fallback.compareYear).toBe("2025");
    expect(fallback.compare).toEqual({ year: "2025", incomeCents: 8000, expenseCents: 3000, balanceCents: 5000 });
    expect(fallback.metrics.map((row) => ({ key: row.key, deltaCents: row.deltaCents, deltaPercent: row.deltaPercent }))).toEqual([
      { key: "income", deltaCents: 7000, deltaPercent: 88 },
      { key: "expense", deltaCents: 3000, deltaPercent: 100 },
      { key: "balance", deltaCents: 4000, deltaPercent: 80 },
    ]);
    expect(buildAnnualBalanceComparison({ year: "2026", compareYear: "non-valido", primaNotaRows: ROWS, expenses: EXPENSES }).compareYear).toBe("2025");
    expect(buildAnnualBalanceComparison({ year: "2026", compareYear: "2026", primaNotaRows: ROWS, expenses: EXPENSES }).compareYear).toBe("2025");
  });

  it("gestisce anni senza dati e saldi negativi", () => {
    const empty = buildAnnualBalanceComparison({ year: "2023", compareYear: "2022", today: "2026-12-28" });
    expect(empty.selected).toEqual({ year: "2023", incomeCents: 0, expenseCents: 0, balanceCents: 0 });
    expect(empty.compare).toEqual({ year: "2022", incomeCents: 0, expenseCents: 0, balanceCents: 0 });
    expect(empty.metrics.every((row) => row.deltaCents === 0 && row.deltaPercent === null)).toBe(true);
    expect(empty.categories).toEqual([]);
    expect(empty.months).toHaveLength(12);
    expect(empty.months.every((month) => month.incomeDeltaCents === 0 && month.expenseDeltaCents === 0 && month.balanceDeltaCents === 0)).toBe(true);

    const negative = buildAnnualBalanceComparison({
      year: "2026",
      compareYear: "2025",
      primaNotaRows: [{ date: "2026-04-01", grossCents: 1000 }],
      expenses: [{ date: "2026-04-15", category: "eventi", amountCents: 3500 }],
    });
    const balanceMetric = negative.metrics.find((row) => row.key === "balance");
    expect(balanceMetric).toMatchObject({ compareCents: 0, selectedCents: -2500, deltaCents: -2500, deltaPercent: null });
    expect(negative.months[3]).toMatchObject({
      selectedBalanceCents: -2500,
      compareBalanceCents: 0,
      balanceDeltaCents: -2500,
    });
  });
});

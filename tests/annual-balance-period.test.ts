import { describe, expect, it } from "vitest";
import { buildAnnualBalance } from "../src/lib/annual-balance";
import { buildAnnualBalanceComparison } from "../src/lib/annual-balance-compare";
import {
  balancePeriodLabel,
  monthInBalancePeriod,
  normalizeBalancePeriod,
} from "../src/lib/annual-balance-period";

const ROWS = [
  { date: "2026-01-15", grossCents: 10000 },
  { date: "2026-02-10", grossCents: 5000 },
  { date: "2026-04-12", grossCents: 3000 },
  { date: "2026-12-01", grossCents: 2000 },
  { date: "2025-02-20", grossCents: 4000 },
  { date: "2025-03-05", grossCents: 1000 },
  { date: "2025-11-05", grossCents: 7000 },
  { date: "non-valida", grossCents: 9999 },
];

const EXPENSES = [
  { id: "e1", date: "2026-01-20", category: "quota_federale", amountCents: 4000 },
  { id: "e2", date: "2026-02-05", category: "materiale", amountCents: 2000 },
  { id: "e3", date: "2026-03-15", category: "eventi", amountCents: 1500 },
  { id: "e4", date: "2025-02-15", category: "eventi", amountCents: 3000 },
  { id: "e5", date: "2025-11-10", category: "materiale", amountCents: 1000 },
];

describe("periodo del bilancio: normalizzazione ed etichette", () => {
  it("usa gennaio e dicembre come predefiniti e raddrizza l'intervallo invertito", () => {
    expect(normalizeBalancePeriod()).toEqual({ fromMonth: 1, toMonth: 12 });
    expect(normalizeBalancePeriod("", "")).toEqual({ fromMonth: 1, toMonth: 12 });
    expect(normalizeBalancePeriod("3", "6")).toEqual({ fromMonth: 3, toMonth: 6 });
    expect(normalizeBalancePeriod(9, 2)).toEqual({ fromMonth: 2, toMonth: 9 });
    expect(normalizeBalancePeriod("03", "06")).toEqual({ fromMonth: 3, toMonth: 6 });
  });

  it("ignora i mesi non validi e ripiega sul predefinito", () => {
    expect(normalizeBalancePeriod("0", "13")).toEqual({ fromMonth: 1, toMonth: 12 });
    expect(normalizeBalancePeriod("x", "5")).toEqual({ fromMonth: 1, toMonth: 5 });
    expect(normalizeBalancePeriod("4", "")).toEqual({ fromMonth: 4, toMonth: 12 });
    expect(normalizeBalancePeriod(2.5, 7)).toEqual({ fromMonth: 1, toMonth: 7 });
  });

  it("dice se un mese è compreso nel periodo", () => {
    expect(monthInBalancePeriod(3, 2, 4)).toBe(true);
    expect(monthInBalancePeriod(2, 2, 4)).toBe(true);
    expect(monthInBalancePeriod(4, 2, 4)).toBe(true);
    expect(monthInBalancePeriod(1, 2, 4)).toBe(false);
    expect(monthInBalancePeriod(5, 2, 4)).toBe(false);
    expect(monthInBalancePeriod(2, 6, 2)).toBe(true);
    expect(monthInBalancePeriod(0, 1, 12)).toBe(false);
    expect(monthInBalancePeriod("x", 1, 12)).toBe(false);
  });

  it("compone l'etichetta del periodo", () => {
    expect(balancePeriodLabel(1, 12)).toBe("Gennaio – Dicembre");
    expect(balancePeriodLabel(2, 4)).toBe("Febbraio – Aprile");
    expect(balancePeriodLabel(3, 3)).toBe("Marzo");
    expect(balancePeriodLabel(13, 0)).toBe("Gennaio – Dicembre");
  });
});

describe("bilancio annuale: filtro per periodo", () => {
  it("limita totali, mesi, categorie e confronto al periodo scelto", () => {
    const balance = buildAnnualBalance({
      year: 2026,
      primaNotaRows: ROWS,
      expenses: EXPENSES,
      fromMonth: 2,
      toMonth: 3,
    });
    expect(balance.period).toEqual({ fromMonth: 2, toMonth: 3 });
    expect(balance.incomeCents).toBe(5000);
    expect(balance.expenseCents).toBe(3500);
    expect(balance.balanceCents).toBe(1500);
    expect(balance.months.map((month) => month.monthLabel)).toEqual(["Febbraio", "Marzo"]);
    expect(balance.months[0]).toMatchObject({
      month: 2,
      incomeCents: 5000,
      expenseCents: 2000,
      balanceCents: 3000,
      barPercent: 100,
    });
    expect(balance.months[1]).toMatchObject({
      month: 3,
      incomeCents: 0,
      expenseCents: 1500,
      balanceCents: -1500,
      barPercent: 21,
    });
    expect(
      balance.expenseCategories.map((row) => ({ category: row.category, totalCents: row.totalCents, count: row.count })),
    ).toEqual([
      { category: "materiale", totalCents: 2000, count: 1 },
      { category: "eventi", totalCents: 1500, count: 1 },
    ]);
    expect(balance.previous).toEqual({ year: "2025", incomeCents: 5000, expenseCents: 3000, balanceCents: 2000 });
    expect(balance.comparison).toEqual({
      incomeDeltaCents: 0,
      expenseDeltaCents: 500,
      balanceDeltaCents: -500,
      incomeDeltaPercent: 0,
      expenseDeltaPercent: 17,
      balanceDeltaPercent: -25,
    });
  });

  it("senza periodo usa dodici mesi e un intervallo invertito torna all'anno intero", () => {
    const full = buildAnnualBalance({ year: 2026, primaNotaRows: ROWS, expenses: EXPENSES });
    expect(full.period).toEqual({ fromMonth: 1, toMonth: 12 });
    expect(full.months).toHaveLength(12);
    expect(full.incomeCents).toBe(20000);
    expect(full.expenseCents).toBe(7500);

    const inverted = buildAnnualBalance({
      year: 2026,
      primaNotaRows: ROWS,
      expenses: EXPENSES,
      fromMonth: 12,
      toMonth: 1,
    });
    expect(inverted.period).toEqual({ fromMonth: 1, toMonth: 12 });
    expect(inverted.months).toHaveLength(12);
    expect(inverted.incomeCents).toBe(20000);
  });
});

describe("confronto bilancio: filtro per periodo", () => {
  it("limita riepilogo, categorie e variazioni mensili di entrambi gli anni", () => {
    const comparison = buildAnnualBalanceComparison({
      year: "2026",
      compareYear: "2025",
      primaNotaRows: ROWS,
      expenses: EXPENSES,
      fromMonth: 2,
      toMonth: 2,
    });
    expect(comparison.period).toEqual({ fromMonth: 2, toMonth: 2 });
    expect(comparison.selected).toEqual({ year: "2026", incomeCents: 5000, expenseCents: 2000, balanceCents: 3000 });
    expect(comparison.compare).toEqual({ year: "2025", incomeCents: 4000, expenseCents: 3000, balanceCents: 1000 });
    expect(comparison.metrics).toEqual([
      {
        key: "income",
        label: "Incassato",
        compareCents: 4000,
        selectedCents: 5000,
        deltaCents: 1000,
        deltaPercent: 25,
      },
      {
        key: "expense",
        label: "Spese",
        compareCents: 3000,
        selectedCents: 2000,
        deltaCents: -1000,
        deltaPercent: -33,
      },
      {
        key: "balance",
        label: "Saldo",
        compareCents: 1000,
        selectedCents: 3000,
        deltaCents: 2000,
        deltaPercent: 200,
      },
    ]);
    expect(comparison.categories).toEqual([
      {
        category: "eventi",
        label: "Eventi",
        compareCents: 3000,
        selectedCents: 0,
        deltaCents: -3000,
        deltaPercent: -100,
      },
      {
        category: "materiale",
        label: "Materiale",
        compareCents: 0,
        selectedCents: 2000,
        deltaCents: 2000,
        deltaPercent: null,
      },
    ]);
    expect(comparison.months).toEqual([
      {
        month: 2,
        monthLabel: "Febbraio",
        compareIncomeCents: 4000,
        selectedIncomeCents: 5000,
        incomeDeltaCents: 1000,
        compareExpenseCents: 3000,
        selectedExpenseCents: 2000,
        expenseDeltaCents: -1000,
        compareBalanceCents: 1000,
        selectedBalanceCents: 3000,
        balanceDeltaCents: 2000,
      },
    ]);
  });
});

import { describe, expect, it } from "vitest";
import { availableBalanceYears, buildAnnualBalance } from "../src/lib/annual-balance";

const ROWS = [
  { date: "2026-01-15", grossCents: 10000, season: "2026" },
  { date: "2026-03-10", grossCents: 5000, season: "2026" },
  { date: "2026-02-01", grossCents: 0, season: "2026" },
  { date: "2025-12-20", grossCents: 8000, season: "2025" },
  { date: "non-valida", grossCents: 9999, season: "2026" },
];

const EXPENSES = [
  { id: "x1", date: "2026-01-20", category: "quota_federale", amountCents: 4000 },
  { id: "x2", date: "2026-02-05", category: "materiale", amountCents: 2000 },
  { id: "x3", date: "2025-11-01", category: "eventi", amountCents: 3000 },
  { id: "x4", date: "non-valida", category: "altro", amountCents: 700 },
];

describe("bilancio annuale: anni disponibili", () => {
  it("raccoglie anno corrente, richiesto e anni con incassi o spese", () => {
    expect(availableBalanceYears(ROWS, EXPENSES, "2026", "2024")).toEqual(["2026", "2025", "2024"]);
    expect(availableBalanceYears([], [], "2026")).toEqual(["2026"]);
    expect(availableBalanceYears([{ date: "2023-01-01", grossCents: 1 }], [], "2026")).toEqual(["2026", "2023"]);
  });
});

describe("bilancio annuale: aggregazione e saldo", () => {
  it("calcola incassi, spese, saldo, dodici mesi, barre e categorie", () => {
    const balance = buildAnnualBalance({ year: 2026, primaNotaRows: ROWS, expenses: EXPENSES });
    expect(balance.year).toBe("2026");
    expect(balance.previousYear).toBe("2025");
    expect(balance.incomeCents).toBe(15000);
    expect(balance.expenseCents).toBe(6000);
    expect(balance.balanceCents).toBe(9000);
    expect(balance.months).toHaveLength(12);
    expect(balance.months[0]).toMatchObject({
      month: 1,
      monthLabel: "Gennaio",
      incomeCents: 10000,
      expenseCents: 4000,
      balanceCents: 6000,
      barPercent: 100,
    });
    expect(balance.months[1]).toMatchObject({ month: 2, incomeCents: 0, expenseCents: 2000, balanceCents: -2000 });
    expect(balance.months[2]).toMatchObject({ month: 3, incomeCents: 5000, expenseCents: 0, balanceCents: 5000 });
    expect(balance.months.filter((month) => month.incomeCents || month.expenseCents)).toHaveLength(3);
    expect(balance.months[1].barPercent).toBeGreaterThan(0);
    expect(balance.months[2].barPercent).toBeGreaterThan(balance.months[1].barPercent);
    expect(balance.months[3].barPercent).toBe(0);
    expect(balance.expenseCategories.map((row) => ({ category: row.category, totalCents: row.totalCents }))).toEqual([
      { category: "quota_federale", totalCents: 4000 },
      { category: "materiale", totalCents: 2000 },
    ]);
  });

  it("calcola il confronto con l'anno precedente", () => {
    const balance = buildAnnualBalance({ year: 2026, primaNotaRows: ROWS, expenses: EXPENSES });
    expect(balance.previous).toEqual({ year: "2025", incomeCents: 8000, expenseCents: 3000, balanceCents: 5000 });
    expect(balance.comparison).toEqual({
      incomeDeltaCents: 7000,
      expenseDeltaCents: 3000,
      balanceDeltaCents: 4000,
      incomeDeltaPercent: 88,
      expenseDeltaPercent: 100,
      balanceDeltaPercent: 80,
    });
  });

  it("gestisce un anno senza dati e un saldo negativo", () => {
    const empty = buildAnnualBalance({ year: "2024", primaNotaRows: ROWS, expenses: EXPENSES, today: "2026-12-28" });
    expect(empty.incomeCents).toBe(0);
    expect(empty.expenseCents).toBe(0);
    expect(empty.balanceCents).toBe(0);
    expect(empty.expenseCategories).toEqual([]);
    expect(empty.previous).toEqual({ year: "2023", incomeCents: 0, expenseCents: 0, balanceCents: 0 });
    expect(empty.comparison.incomeDeltaPercent).toBeNull();
    expect(empty.comparison.expenseDeltaPercent).toBeNull();
    expect(empty.comparison.balanceDeltaPercent).toBeNull();
    expect(empty.months.every((month) => month.barPercent === 0)).toBe(true);

    const negative = buildAnnualBalance({
      year: 2026,
      primaNotaRows: [{ date: "2026-04-01", grossCents: 1000 }],
      expenses: [{ date: "2026-04-15", category: "eventi", amountCents: 3500 }],
    });
    expect(negative.incomeCents).toBe(1000);
    expect(negative.expenseCents).toBe(3500);
    expect(negative.balanceCents).toBe(-2500);
    expect(negative.months[3].balanceCents).toBe(-2500);
    expect(negative.months[3].barPercent).toBe(100);
  });

  it("ripiega sull'anno corrente se l'anno non è valido", () => {
    const balance = buildAnnualBalance({ year: "1999", today: "2026-12-28" });
    expect(balance.year).toBe("2026");
    expect(balance.previousYear).toBe("2025");
  });
});

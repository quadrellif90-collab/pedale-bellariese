import { describe, expect, it } from "vitest";
import { buildAnnualBalanceComparison } from "../src/lib/annual-balance-compare";
import { ANNUAL_BALANCE_PRINT_NOTE } from "../src/lib/annual-balance-print";
import { buildAnnualBalanceComparePrint } from "../src/lib/annual-balance-compare-print";

const ROWS = [
  { date: "2026-01-15", grossCents: 10000 },
  { date: "2026-03-10", grossCents: 5000 },
  { date: "2024-04-01", grossCents: 4000 },
];

const EXPENSES = [
  { id: "x1", date: "2026-01-20", category: "quota_federale", amountCents: 4000 },
  { id: "x2", date: "2026-02-05", category: "materiale", amountCents: 2000 },
  { id: "x4", date: "2024-04-15", category: "eventi", amountCents: 1000 },
];

function comparisonFor2026vs2024() {
  return buildAnnualBalanceComparison({
    year: "2026",
    compareYear: "2024",
    primaNotaRows: ROWS,
    expenses: EXPENSES,
  });
}

describe("stampa confronto bilancio: composizione del foglio", () => {
  it("compone intestazione, titolo e nota del documento", () => {
    const print = buildAnnualBalanceComparePrint({
      comparison: comparisonFor2026vs2024(),
      clubName: "Club Test",
    });
    expect(print.clubName).toBe("Club Test");
    expect(print.year).toBe("2026");
    expect(print.compareYear).toBe("2024");
    expect(print.title).toBe("Confronto bilancio – anni 2024 e 2026");
    expect(print.note).toBe(ANNUAL_BALANCE_PRINT_NOTE);
    expect(print.note).toBe("Documento gestionale non fiscale");
    expect(buildAnnualBalanceComparePrint({ comparison: comparisonFor2026vs2024() }).clubName).toBe("Pedale Bellariese");
  });

  it("compone il riepilogo affiancato con differenze in euro e percentuale", () => {
    const print = buildAnnualBalanceComparePrint({ comparison: comparisonFor2026vs2024() });
    expect(print.summary.map((row) => row.item)).toEqual(["Incassato", "Spese", "Saldo"]);
    expect(print.summary[0].compare).toContain("40,00");
    expect(print.summary[0].selected).toContain("150,00");
    expect(print.summary[0].delta).toContain("+110,00");
    expect(print.summary[0].percent).toBe("+275%");
    expect(print.summary[1].delta).toContain("+50,00");
    expect(print.summary[1].percent).toBe("+500%");
    expect(print.summary[2].selected).toContain("90,00");
    expect(print.summary[2].delta).toContain("+60,00");
    expect(print.summary[2].percent).toBe("+200%");
    expect(print.summary.every((row) => row.negativeCompare === false && row.negativeSelected === false)).toBe(true);
  });

  it("affianca le spese per categoria con differenze e percentuali", () => {
    const print = buildAnnualBalanceComparePrint({ comparison: comparisonFor2026vs2024() });
    expect(print.categories.map((row) => row.label)).toEqual(["Quota federale", "Materiale", "Eventi"]);
    expect(print.categories[0]).toMatchObject({ category: "quota_federale", percent: "—" });
    expect(print.categories[0].compare).toContain("0,00");
    expect(print.categories[0].selected).toContain("40,00");
    expect(print.categories[0].delta).toContain("+40,00");
    expect(print.categories[2].compare).toContain("10,00");
    expect(print.categories[2].selected).toContain("0,00");
    expect(print.categories[2].delta).toContain("-10,00");
    expect(print.categories[2].percent).toBe("-100%");
  });

  it("compone le variazioni mese per mese di incassi, spese e saldo", () => {
    const print = buildAnnualBalanceComparePrint({ comparison: comparisonFor2026vs2024() });
    expect(print.months).toHaveLength(12);
    expect(print.months[0]).toMatchObject({
      month: "Gennaio",
      negativeCompareBalance: false,
      negativeSelectedBalance: false,
    });
    expect(print.months[0].compareIncome).toContain("0,00");
    expect(print.months[0].selectedIncome).toContain("100,00");
    expect(print.months[0].incomeDelta).toContain("+100,00");
    expect(print.months[0].selectedExpense).toContain("40,00");
    expect(print.months[0].expenseDelta).toContain("+40,00");
    expect(print.months[0].selectedBalance).toContain("60,00");
    expect(print.months[0].balanceDelta).toContain("+60,00");
    expect(print.months[3]).toMatchObject({ month: "Aprile" });
    expect(print.months[3].compareIncome).toContain("40,00");
    expect(print.months[3].selectedIncome).toContain("0,00");
    expect(print.months[3].incomeDelta).toContain("-40,00");
    expect(print.months[3].compareExpense).toContain("10,00");
    expect(print.months[3].selectedExpense).toContain("0,00");
    expect(print.months[3].expenseDelta).toContain("-10,00");
    expect(print.months[3].compareBalance).toContain("30,00");
    expect(print.months[3].selectedBalance).toContain("0,00");
    expect(print.months[3].balanceDelta).toContain("-30,00");
  });

  it("gestisce anni senza dati, percentuali non calcolabili e saldo negativo", () => {
    const empty = buildAnnualBalanceComparePrint({
      comparison: buildAnnualBalanceComparison({ year: "2023", compareYear: "2022", today: "2026-12-28" }),
    });
    expect(empty.title).toBe("Confronto bilancio – anni 2022 e 2023");
    expect(empty.summary.map((row) => row.percent)).toEqual(["—", "—", "—"]);
    expect(empty.summary[0].compare).toContain("0,00");
    expect(empty.categories).toEqual([]);
    expect(empty.months).toHaveLength(12);
    expect(empty.months.every((row) => row.negativeCompareBalance === false && row.negativeSelectedBalance === false)).toBe(true);

    const negative = buildAnnualBalanceComparePrint({
      comparison: buildAnnualBalanceComparison({
        year: "2026",
        compareYear: "2025",
        primaNotaRows: [{ date: "2026-04-01", grossCents: 1000 }],
        expenses: [{ date: "2026-04-15", category: "eventi", amountCents: 3500 }],
      }),
    });
    const balanceRow = negative.summary.find((row) => row.item === "Saldo");
    expect(balanceRow).toMatchObject({ negativeCompare: false, negativeSelected: true });
    expect(balanceRow?.compare).toContain("0,00");
    expect(balanceRow?.selected).toContain("-25,00");
    expect(balanceRow?.delta).toContain("-25,00");
    expect(negative.months[3]).toMatchObject({ month: "Aprile", negativeCompareBalance: false, negativeSelectedBalance: true });
    expect(negative.months[3].selectedBalance).toContain("-25,00");
  });
});


describe("stampa confronto bilancio: filtro per periodo", () => {
  const print = buildAnnualBalanceComparePrint({
    comparison: buildAnnualBalanceComparison({
      year: "2026",
      compareYear: "2024",
      primaNotaRows: ROWS,
      expenses: EXPENSES,
      fromMonth: 1,
      toMonth: 2,
    }),
  });

  it("limita riepilogo, categorie e variazioni ai mesi del periodo", () => {
    expect(print.summary.map((row) => row.item)).toEqual(["Incassato", "Spese", "Saldo"]);
    expect(print.summary[0].compare).toContain("0,00");
    expect(print.summary[0].selected).toContain("100,00");
    expect(print.summary[0].delta).toContain("+100,00");
    expect(print.summary[0].percent).toBe("—");
    expect(print.summary[1].selected).toContain("60,00");
    expect(print.summary[2].selected).toContain("40,00");
    expect(print.categories.map((row) => row.label)).toEqual(["Quota federale", "Materiale"]);
    expect(print.categories[0].compare).toContain("0,00");
    expect(print.categories[0].selected).toContain("40,00");
    expect(print.categories[0].delta).toContain("+40,00");
    expect(print.categories[1].selected).toContain("20,00");
    expect(print.months.map((row) => row.month)).toEqual(["Gennaio", "Febbraio"]);
    expect(print.months[0]).toMatchObject({ month: "Gennaio", negativeSelectedBalance: false });
    expect(print.months[0].compareIncome).toContain("0,00");
    expect(print.months[0].selectedIncome).toContain("100,00");
    expect(print.months[0].selectedExpense).toContain("40,00");
    expect(print.months[0].selectedBalance).toContain("60,00");
    expect(print.months[1].selectedIncome).toContain("0,00");
    expect(print.months[1].selectedExpense).toContain("20,00");
    expect(print.months[1]).toMatchObject({ month: "Febbraio", negativeSelectedBalance: true });
    expect(print.months[1].selectedBalance).toContain("-20,00");
  });
});

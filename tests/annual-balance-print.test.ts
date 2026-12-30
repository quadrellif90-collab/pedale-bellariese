import { describe, expect, it } from "vitest";
import { buildAnnualBalance } from "../src/lib/annual-balance";
import {
  ANNUAL_BALANCE_PRINT_NOTE,
  buildAnnualBalancePrint,
} from "../src/lib/annual-balance-print";

const ROWS = [
  { date: "2026-01-15", grossCents: 50000, season: "2026" },
  { date: "2026-03-10", grossCents: 25000, season: "2026" },
  { date: "2025-12-20", grossCents: 40000, season: "2025" },
];

const EXPENSES = [
  { id: "e1", date: "2026-01-20", category: "quota_federale", amountCents: 20000 },
  { id: "e2", date: "2026-02-05", category: "materiale", amountCents: 15000 },
  { id: "e3", date: "2025-11-01", category: "eventi", amountCents: 10000 },
];

function balanceFor2026() {
  return buildAnnualBalance({ year: "2026", primaNotaRows: ROWS, expenses: EXPENSES });
}

describe("stampa bilancio annuale: composizione del foglio", () => {
  it("compone intestazione, titolo, riepilogo e nota del documento", () => {
    const print = buildAnnualBalancePrint({ balance: balanceFor2026(), clubName: "Club Test" });
    expect(print.clubName).toBe("Club Test");
    expect(print.year).toBe("2026");
    expect(print.previousYear).toBe("2025");
    expect(print.title).toBe("Bilancio incassi e spese – anno 2026");
    expect(print.income).toContain("750,00");
    expect(print.expense).toContain("350,00");
    expect(print.balance).toContain("400,00");
    expect(print.negativeBalance).toBe(false);
    expect(print.note).toBe(ANNUAL_BALANCE_PRINT_NOTE);
    expect(print.note).toBe("Documento gestionale non fiscale");
    expect(buildAnnualBalancePrint({ balance: balanceFor2026() }).clubName).toBe("Pedale Bellariese");
  });

  it("compone i dodici mesi con saldo negativo evidenziato", () => {
    const print = buildAnnualBalancePrint({ balance: balanceFor2026() });
    expect(print.months).toHaveLength(12);
    expect(print.months[0]).toMatchObject({
      month: "Gennaio",
      negativeBalance: false,
    });
    expect(print.months[0].income).toContain("500,00");
    expect(print.months[0].expense).toContain("200,00");
    expect(print.months[0].balance).toContain("300,00");
    expect(print.months[1]).toMatchObject({ month: "Febbraio", negativeBalance: true });
    expect(print.months[1].income).toContain("0,00");
    expect(print.months[1].expense).toContain("150,00");
    expect(print.months[1].balance).toContain("-150,00");
    expect(print.months[2].balance).toContain("250,00");
  });

  it("compone le righe delle spese per categoria", () => {
    const print = buildAnnualBalancePrint({ balance: balanceFor2026() });
    expect(print.categories.map((row) => ({ category: row.category, label: row.label, count: row.count }))).toEqual([
      { category: "quota_federale", label: "Quota federale", count: 1 },
      { category: "materiale", label: "Materiale", count: 1 },
    ]);
    expect(print.categories[0].total).toContain("200,00");
    expect(print.categories[1].total).toContain("150,00");
  });

  it("compone il confronto con l'anno precedente con variazioni e percentuali", () => {
    const print = buildAnnualBalancePrint({ balance: balanceFor2026() });
    expect(print.comparison.map((row) => row.item)).toEqual(["Incassato", "Spese", "Saldo"]);
    expect(print.comparison[0].previous).toContain("400,00");
    expect(print.comparison[0].current).toContain("750,00");
    expect(print.comparison[0].delta).toContain("+350,00");
    expect(print.comparison[0].percent).toBe("+88%");
    expect(print.comparison[1].delta).toContain("+250,00");
    expect(print.comparison[1].percent).toBe("+250%");
    expect(print.comparison[2].delta).toContain("+100,00");
    expect(print.comparison[2].percent).toBe("+33%");
  });

  it("gestisce anno senza dati, percentuali non calcolabili e saldo negativo", () => {
    const empty = buildAnnualBalancePrint({
      balance: buildAnnualBalance({ year: "2024", primaNotaRows: ROWS, expenses: EXPENSES, today: "2026-12-28" }),
    });
    expect(empty.title).toBe("Bilancio incassi e spese – anno 2024");
    expect(empty.income).toContain("0,00");
    expect(empty.expense).toContain("0,00");
    expect(empty.balance).toContain("0,00");
    expect(empty.negativeBalance).toBe(false);
    expect(empty.categories).toEqual([]);
    expect(empty.months).toHaveLength(12);
    expect(empty.months.every((row) => row.negativeBalance === false)).toBe(true);
    expect(empty.comparison.map((row) => row.percent)).toEqual(["—", "—", "—"]);

    const negative = buildAnnualBalancePrint({
      balance: buildAnnualBalance({
        year: "2026",
        primaNotaRows: [{ date: "2026-04-01", grossCents: 10000 }],
        expenses: [{ date: "2026-04-15", category: "eventi", amountCents: 35000 }],
      }),
    });
    expect(negative.negativeBalance).toBe(true);
    expect(negative.balance).toContain("-250,00");
    expect(negative.months[3]).toMatchObject({ month: "Aprile", negativeBalance: true });
    expect(negative.months[3].balance).toContain("-250,00");
  });
});


describe("stampa bilancio annuale: filtro per periodo", () => {
  const print = buildAnnualBalancePrint({
    balance: buildAnnualBalance({
      year: "2026",
      primaNotaRows: ROWS,
      expenses: EXPENSES,
      fromMonth: 2,
      toMonth: 3,
    }),
  });

  it("limita mesi, categorie e confronto al periodo scelto", () => {
    expect(print.months.map((row) => row.month)).toEqual(["Febbraio", "Marzo"]);
    expect(print.months[0]).toMatchObject({ month: "Febbraio", negativeBalance: true });
    expect(print.months[0].income).toContain("0,00");
    expect(print.months[0].expense).toContain("150,00");
    expect(print.months[0].balance).toContain("-150,00");
    expect(print.months[1]).toMatchObject({ month: "Marzo", negativeBalance: false });
    expect(print.months[1].income).toContain("250,00");
    expect(print.months[1].balance).toContain("250,00");
    expect(print.income).toContain("250,00");
    expect(print.expense).toContain("150,00");
    expect(print.balance).toContain("100,00");
    expect(print.categories.map((row) => ({ category: row.category, count: row.count }))).toEqual([
      { category: "materiale", count: 1 },
    ]);
    expect(print.categories[0].total).toContain("150,00");
    expect(print.comparison.map((row) => row.percent)).toEqual(["—", "—", "—"]);
    expect(print.comparison[0].current).toContain("250,00");
    expect(print.comparison[0].delta).toContain("+250,00");
  });
});

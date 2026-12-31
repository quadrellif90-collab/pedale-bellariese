import { describe, expect, it } from "vitest";
import { buildPublicBalanceReport } from "../src/lib/public-balance";
import {
  PUBLIC_BALANCE_PRINT_NOTE,
  buildPublicBalancePrint,
} from "../src/lib/public-balance-print";

const ROWS = [
  { date: "2026-01-15", grossCents: 10000, memberName: "Mario Rossi" },
  { date: "2026-03-10", grossCents: 5000 },
  { date: "2025-12-20", grossCents: 8000 },
];

const EXPENSES = [
  { id: "x1", date: "2026-01-20", category: "quota_federale", amountCents: 4000, description: "Quota FCI" },
  { id: "x2", date: "2026-02-05", category: "materiale", amountCents: 2000, description: "Maglie" },
  { id: "x3", date: "2025-11-01", category: "eventi", amountCents: 3000 },
];

describe("stampa rendiconto pubblico: composizione del foglio", () => {
  it("compone intestazione, riepilogo, categorie con percentuali, nota e dicitura", () => {
    const report = buildPublicBalanceReport({
      enabled: true,
      note: "Nota del club",
      year: "2026",
      primaNotaRows: ROWS,
      expenses: EXPENSES,
      clubName: "Club Test",
    });
    const sheet = buildPublicBalancePrint(report);
    expect(sheet.available).toBe(true);
    expect(sheet.clubName).toBe("Club Test");
    expect(sheet.year).toBe("2026");
    expect(sheet.title).toBe("Rendiconto annuale – anno 2026");
    expect(sheet.income).toContain("150,00");
    expect(sheet.expense).toContain("60,00");
    expect(sheet.balance).toContain("90,00");
    expect(sheet.negativeBalance).toBe(false);
    expect(sheet.categories).toEqual([
      { category: "quota_federale", label: "Quota federale", total: expect.stringContaining("40,00"), percent: "67%" },
      { category: "materiale", label: "Materiale", total: expect.stringContaining("20,00"), percent: "33%" },
    ]);
    expect(sheet.note).toBe("Nota del club");
    expect(sheet.disclaimer).toBe("Documento non fiscale");
    expect(PUBLIC_BALANCE_PRINT_NOTE).toBe("Documento non fiscale");
  });

  it("segnala il saldo negativo e gestisce un anno senza spese", () => {
    const report = buildPublicBalanceReport({
      enabled: true,
      year: "2026",
      primaNotaRows: [{ date: "2026-04-01", grossCents: 1000 }],
      expenses: [{ date: "2026-04-15", category: "eventi", amountCents: 3500 }],
    });
    const sheet = buildPublicBalancePrint(report);
    expect(sheet.negativeBalance).toBe(true);
    expect(sheet.balance).toContain("-25,00");
    expect(sheet.categories).toEqual([
      { category: "eventi", label: "Eventi", total: expect.stringContaining("35,00"), percent: "100%" },
    ]);

    const incomeOnly = buildPublicBalancePrint(
      buildPublicBalanceReport({
        enabled: true,
        primaNotaRows: [{ date: "2026-01-01", grossCents: 5000 }],
      }),
    );
    expect(incomeOnly.available).toBe(true);
    expect(incomeOnly.categories).toEqual([]);
    expect(incomeOnly.negativeBalance).toBe(false);
  });

  it("restituisce un foglio non disponibile quando l'opzione è spenta o senza dati", () => {
    const disabled = buildPublicBalancePrint(buildPublicBalanceReport({ enabled: false, note: "Nota" }));
    expect(disabled).toMatchObject({
      available: false,
      year: "",
      title: "Rendiconto annuale",
      income: "",
      expense: "",
      balance: "",
      negativeBalance: false,
      categories: [],
      note: "",
      disclaimer: "Documento non fiscale",
    });
    const empty = buildPublicBalancePrint(buildPublicBalanceReport({ enabled: true, primaNotaRows: [], expenses: [] }));
    expect(empty.available).toBe(false);
    expect(empty.categories).toEqual([]);
  });
});

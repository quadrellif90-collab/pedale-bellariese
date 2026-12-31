import { describe, expect, it } from "vitest";
import {
  PUBLIC_BALANCE_TITLE,
  PUBLIC_BALANCE_UNAVAILABLE,
  buildPublicBalanceReport,
  normalizePublicBalanceSettings,
} from "../src/lib/public-balance";

const ROWS = [
  { date: "2026-01-15", grossCents: 10000, memberName: "Mario Rossi", fiscalCode: "RSSMRA80A01H294X" },
  { date: "2026-03-10", grossCents: 5000, memberName: "Anna Bianchi" },
  { date: "2025-12-20", grossCents: 8000 },
  { date: "non-valida", grossCents: 9999 },
];

const EXPENSES = [
  {
    id: "x1",
    date: "2026-01-20",
    category: "quota_federale",
    amountCents: 4000,
    description: "Quota FCI",
    supplier: "FCI",
  },
  {
    id: "x2",
    date: "2026-02-05",
    category: "materiale",
    amountCents: 2000,
    description: "Maglie",
    supplier: "Ciclismo Store",
  },
  { id: "x3", date: "2025-11-01", category: "eventi", amountCents: 3000 },
];

describe("rendiconto pubblico: impostazioni", () => {
  it("è spento di default e normalizza nota e valori booleani", () => {
    expect(normalizePublicBalanceSettings()).toEqual({ enabled: false, note: "" });
    expect(normalizePublicBalanceSettings({})).toEqual({ enabled: false, note: "" });
    expect(
      normalizePublicBalanceSettings({
        public_balance_enabled: true,
        public_balance_note: "  Nota del club  ",
      }),
    ).toEqual({ enabled: true, note: "Nota del club" });
    expect(normalizePublicBalanceSettings({ enabled: "on", note: "Test" })).toEqual({ enabled: true, note: "Test" });
    expect(normalizePublicBalanceSettings({ enabled: "1", note: "" })).toEqual({ enabled: true, note: "" });
    expect(normalizePublicBalanceSettings({ enabled: "sì" })).toEqual({ enabled: true, note: "" });
    expect(normalizePublicBalanceSettings({ enabled: "no", note: "Nota" })).toEqual({ enabled: false, note: "Nota" });
    expect(normalizePublicBalanceSettings({ enabled: false })).toEqual({ enabled: false, note: "" });
  });
});

describe("rendiconto pubblico: composizione dei dati", () => {
  it("mostra lo stato vuoto quando l'opzione è spenta", () => {
    const report = buildPublicBalanceReport({
      enabled: false,
      note: "Nota",
      clubName: "Club Test",
      primaNotaRows: ROWS,
      expenses: EXPENSES,
    });
    expect(report).toEqual({
      available: false,
      enabled: false,
      clubName: "Club Test",
      title: PUBLIC_BALANCE_TITLE,
      year: "",
      years: [],
      incomeCents: 0,
      expenseCents: 0,
      balanceCents: 0,
      negativeBalance: false,
      categories: [],
      note: "Nota",
    });
    expect(PUBLIC_BALANCE_TITLE).toBe("Rendiconto annuale");
    expect(PUBLIC_BALANCE_UNAVAILABLE).toBe("Rendiconto non disponibile");
  });

  it("mostra lo stato vuoto quando è attiva ma senza dati", () => {
    const report = buildPublicBalanceReport({ enabled: true, clubName: "Club Test" });
    expect(report).toMatchObject({
      available: false,
      enabled: true,
      year: "",
      years: [],
      incomeCents: 0,
      expenseCents: 0,
      balanceCents: 0,
      categories: [],
    });
  });

  it("compone il rendiconto dell'anno più recente senza dati personali", () => {
    const report = buildPublicBalanceReport({
      enabled: true,
      note: "Nota di bilancio",
      primaNotaRows: ROWS,
      expenses: EXPENSES,
      clubName: "Club Test",
    });
    expect(report).toMatchObject({
      available: true,
      enabled: true,
      clubName: "Club Test",
      title: "Rendiconto annuale",
      year: "2026",
      years: ["2026", "2025"],
      incomeCents: 15000,
      expenseCents: 6000,
      balanceCents: 9000,
      negativeBalance: false,
      note: "Nota di bilancio",
    });
    expect(report.categories).toEqual([
      { category: "quota_federale", label: "Quota federale", totalCents: 4000, percent: 67 },
      { category: "materiale", label: "Materiale", totalCents: 2000, percent: 33 },
    ]);
    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain("Mario");
    expect(serialized).not.toContain("RSSMRA");
    expect(serialized).not.toContain("Ciclismo Store");
  });

  it("rispetta l'anno richiesto e ripiega sull'anno più recente se non è tra quelli con dati", () => {
    const older = buildPublicBalanceReport({
      enabled: true,
      year: "2025",
      primaNotaRows: ROWS,
      expenses: EXPENSES,
    });
    expect(older.year).toBe("2025");
    expect(older.incomeCents).toBe(8000);
    expect(older.expenseCents).toBe(3000);
    expect(older.balanceCents).toBe(5000);
    expect(older.categories).toEqual([
      { category: "eventi", label: "Eventi", totalCents: 3000, percent: 100 },
    ]);
    expect(
      buildPublicBalanceReport({ enabled: true, year: "2024", primaNotaRows: ROWS, expenses: EXPENSES }).year,
    ).toBe("2026");
    expect(
      buildPublicBalanceReport({ enabled: true, year: "non-valido", primaNotaRows: ROWS, expenses: EXPENSES }).year,
    ).toBe("2026");
  });

  it("segnala il saldo negativo e gestisce un anno senza spese", () => {
    const negative = buildPublicBalanceReport({
      enabled: true,
      primaNotaRows: [{ date: "2026-04-01", grossCents: 1000 }],
      expenses: [{ date: "2026-04-15", category: "eventi", amountCents: 3500 }],
    });
    expect(negative.available).toBe(true);
    expect(negative.incomeCents).toBe(1000);
    expect(negative.expenseCents).toBe(3500);
    expect(negative.balanceCents).toBe(-2500);
    expect(negative.negativeBalance).toBe(true);
    expect(negative.categories).toEqual([{ category: "eventi", label: "Eventi", totalCents: 3500, percent: 100 }]);

    const incomeOnly = buildPublicBalanceReport({
      enabled: true,
      primaNotaRows: [{ date: "2026-01-01", grossCents: 5000 }],
    });
    expect(incomeOnly.available).toBe(true);
    expect(incomeOnly.incomeCents).toBe(5000);
    expect(incomeOnly.expenseCents).toBe(0);
    expect(incomeOnly.balanceCents).toBe(5000);
    expect(incomeOnly.categories).toEqual([]);
  });
});

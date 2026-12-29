import { describe, expect, it } from "vitest";
import {
  availableExpenseYears,
  expenseCategoryLabel,
  expenseYear,
  filterExpensesForList,
  hasExpenseFilters,
  normalizeExpenseCategory,
  normalizeExpenseFilters,
  summarizeExpenses,
} from "../src/lib/expenses";

const EXPENSES = [
  { id: "x1", date: "2026-03-10", category: "quota_federale", description: "Quota federale 2026", amountCents: 12000, method: "bonifico" },
  { id: "x2", date: "2026-02-01", category: "materiale", description: "Maglie", amountCents: 4500, method: "carta" },
  { id: "x3", date: "2026-02-20", category: "eventi", description: "Ristori evento", amountCents: 3000, method: "contanti" },
  { id: "x4", date: "2025-12-15", category: "quota_federale", description: "Quota federale 2025", amountCents: 11000, method: "bonifico" },
  { id: "x5", date: "2026-02-05", category: "sconosciuta", description: "Altro", amountCents: 500, method: "altro" },
];

describe("spese: categorie e filtri", () => {
  it("normalizza categorie e etichette", () => {
    expect(normalizeExpenseCategory("quota_federale")).toBe("quota_federale");
    expect(normalizeExpenseCategory(" Quota federale ")).toBe("quota_federale");
    expect(normalizeExpenseCategory("MATERIALE")).toBe("materiale");
    expect(normalizeExpenseCategory("non esiste")).toBe("");
    expect(expenseCategoryLabel("eventi")).toBe("Eventi");
    expect(expenseCategoryLabel("sconosciuta")).toBe("Altro");
  });

  it("normalizza i filtri per anno e categoria", () => {
    expect(normalizeExpenseFilters({ anno: "2026", categoria: "materiale" })).toEqual({ year: "2026", category: "materiale" });
    expect(normalizeExpenseFilters({ year: 2026, category: " Quota federale " })).toEqual({ year: "2026", category: "quota_federale" });
    expect(normalizeExpenseFilters({ anno: "1999", categoria: "ignota" })).toEqual({ year: "", category: "" });
    expect(normalizeExpenseFilters()).toEqual({ year: "", category: "" });
    expect(hasExpenseFilters({ anno: "2026" })).toBe(true);
    expect(hasExpenseFilters({})).toBe(false);
  });

  it("legge l'anno dalla data valida e propone gli anni disponibili", () => {
    expect(expenseYear(EXPENSES[0])).toBe("2026");
    expect(expenseYear({ date: "non-valida" })).toBe("");
    expect(availableExpenseYears(EXPENSES, "2026", "2024")).toEqual(["2026", "2025", "2024"]);
    expect(availableExpenseYears([], "2026")).toEqual(["2026"]);
  });

  it("filtra per anno e categoria e ordina dalla più recente", () => {
    expect(filterExpensesForList(EXPENSES, { anno: "2026" }).map((row) => row.id)).toEqual(["x1", "x3", "x5", "x2"]);
    expect(filterExpensesForList(EXPENSES, { anno: "2026", categoria: "quota_federale" }).map((row) => row.id)).toEqual(["x1"]);
    expect(filterExpensesForList(EXPENSES, { categoria: "eventi" }).map((row) => row.id)).toEqual(["x3"]);
    expect(filterExpensesForList(EXPENSES, {}).map((row) => row.id)).toEqual(["x1", "x3", "x5", "x2", "x4"]);
    expect(filterExpensesForList(EXPENSES, { anno: "2024" })).toEqual([]);
  });
});

describe("spese: totali", () => {
  it("calcola totale, movimenti, totali per categoria e per anno", () => {
    const summary = summarizeExpenses(EXPENSES);
    expect(summary.totalCents).toBe(31000);
    expect(summary.count).toBe(5);
    expect(summary.byCategory.map((row) => ({ category: row.category, totalCents: row.totalCents, count: row.count }))).toEqual([
      { category: "quota_federale", totalCents: 23000, count: 2 },
      { category: "materiale", totalCents: 4500, count: 1 },
      { category: "eventi", totalCents: 3000, count: 1 },
      { category: "altro", totalCents: 500, count: 1 },
    ]);
    expect(summary.topCategory?.category).toBe("quota_federale");
    expect(summary.topCategory?.label).toBe("Quota federale");
    expect(summary.byYear).toEqual([
      { year: "2026", totalCents: 20000, count: 4 },
      { year: "2025", totalCents: 11000, count: 1 },
    ]);
  });

  it("gestisce elenco vuoto, importi non validi e date mancanti", () => {
    expect(summarizeExpenses([])).toEqual({ totalCents: 0, count: 0, byCategory: [], byYear: [], topCategory: null });
    const summary = summarizeExpenses([
      { date: "2026-01-01", category: "materiale", amountCents: -100 },
      { date: "", category: "eventi", amountCents: 2500 },
    ]);
    expect(summary.totalCents).toBe(2500);
    expect(summary.count).toBe(2);
    expect(summary.byCategory.map((row) => row.category)).toEqual(["eventi", "materiale"]);
    expect(summary.byYear).toEqual([{ year: "2026", totalCents: 0, count: 1 }]);
    expect(summary.topCategory?.totalCents).toBe(2500);
  });
});

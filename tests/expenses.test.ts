import { describe, expect, it } from "vitest";
import {
  availableExpenseSuppliers,
  availableExpenseYears,
  expenseCategoryLabel,
  expenseYear,
  filterExpensesForList,
  hasExpenseFilters,
  normalizeExpenseCategory,
  normalizeExpenseFilters,
  summarizeExpenses,
  summarizeExpensesBySupplier,
} from "../src/lib/expenses";

const EXPENSES = [
  {
    id: "x1",
    date: "2026-03-10",
    category: "quota_federale",
    description: "Quota federale 2026",
    supplier: "FCI",
    documentNumber: "DOC-2026-01",
    amountCents: 12000,
    method: "bonifico",
  },
  {
    id: "x2",
    date: "2026-02-01",
    category: "materiale",
    description: "Maglie",
    supplier: "Ciclismo Store",
    documentNumber: "FT-450",
    amountCents: 4500,
    method: "carta",
  },
  {
    id: "x3",
    date: "2026-02-20",
    category: "eventi",
    description: "Ristori evento",
    supplier: "Panificio Rossi",
    amountCents: 3000,
    method: "contanti",
  },
  {
    id: "x4",
    date: "2025-12-15",
    category: "quota_federale",
    description: "Quota federale 2025",
    supplier: "FCI",
    documentNumber: "DOC-2025-07",
    amountCents: 11000,
    method: "bonifico",
  },
  {
    id: "x5",
    date: "2026-02-05",
    category: "sconosciuta",
    description: "Altro",
    supplier: "",
    document_number: "SENZA-500",
    amountCents: 500,
    method: "altro",
  },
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

  it("normalizza i filtri per anno, categoria, testo, metodo, fornitore e periodo", () => {
    expect(normalizeExpenseFilters({ anno: "2026", categoria: "materiale" })).toEqual({
      year: "2026",
      category: "materiale",
      query: "",
      method: "",
      supplier: "",
      from: "",
      to: "",
    });
    expect(
      normalizeExpenseFilters({ year: 2026, category: " Quota federale ", q: "  fornitore ", metodo: "Bonifico" }),
    ).toEqual({
      year: "2026",
      category: "quota_federale",
      query: "fornitore",
      method: "bonifico",
      supplier: "",
      from: "",
      to: "",
    });
    expect(normalizeExpenseFilters({ query: " FT-450 ", method: "CARTA" })).toEqual({
      year: "",
      category: "",
      query: "FT-450",
      method: "carta",
      supplier: "",
      from: "",
      to: "",
    });
    expect(
      normalizeExpenseFilters({ anno: "1999", categoria: "ignota", q: "   ", metodo: "sconosciuto", fornitore: "  " }),
    ).toEqual({
      year: "",
      category: "",
      query: "",
      method: "",
      supplier: "",
      from: "",
      to: "",
    });
    expect(normalizeExpenseFilters({ fornitore: "  Ciclismo Store  " })).toEqual({
      year: "",
      category: "",
      query: "",
      method: "",
      supplier: "Ciclismo Store",
      from: "",
      to: "",
    });
    expect(normalizeExpenseFilters({ supplier: "FCI" })).toMatchObject({ supplier: "FCI" });
    expect(normalizeExpenseFilters()).toEqual({
      year: "",
      category: "",
      query: "",
      method: "",
      supplier: "",
      from: "",
      to: "",
    });
    expect(normalizeExpenseFilters({ dal: " 2026-02-01 ", al: "2026-02-28" })).toMatchObject({
      from: "2026-02-01",
      to: "2026-02-28",
    });
    expect(normalizeExpenseFilters({ from: "2026-01-01", to: "2026-01-31" })).toMatchObject({
      from: "2026-01-01",
      to: "2026-01-31",
    });
    expect(normalizeExpenseFilters({ dal: "2026-02-30", al: "non-valida" })).toMatchObject({ from: "", to: "" });
    expect(hasExpenseFilters({ anno: "2026" })).toBe(true);
    expect(hasExpenseFilters({ q: "maglie" })).toBe(true);
    expect(hasExpenseFilters({ metodo: "carta" })).toBe(true);
    expect(hasExpenseFilters({ fornitore: "FCI" })).toBe(true);
    expect(hasExpenseFilters({ dal: "2026-02-01" })).toBe(true);
    expect(hasExpenseFilters({ al: "2026-02-28" })).toBe(true);
    expect(hasExpenseFilters({ dal: "non-valida" })).toBe(false);
    expect(hasExpenseFilters({ fornitore: "   " })).toBe(false);
    expect(hasExpenseFilters({ metodo: "sconosciuto" })).toBe(false);
    expect(hasExpenseFilters({})).toBe(false);
  });

  it("legge l'anno dalla data valida e propone gli anni disponibili", () => {
    expect(expenseYear(EXPENSES[0])).toBe("2026");
    expect(expenseYear({ date: "non-valida" })).toBe("");
    expect(availableExpenseYears(EXPENSES, "2026", "2024")).toEqual(["2026", "2025", "2024"]);
    expect(availableExpenseYears([], "2026")).toEqual(["2026"]);
  });

  it("propone i fornitori presenti nelle spese senza duplicati e include l'eventuale selezionato", () => {
    expect(availableExpenseSuppliers(EXPENSES)).toEqual(["Ciclismo Store", "FCI", "Panificio Rossi"]);
    expect(
      availableExpenseSuppliers([
        { supplier: " FCI " },
        { supplier: "fci" },
        { supplier: "" },
        { supplier: "Ciclismo Store" },
        { supplier: "Panificio Rossi" },
      ]),
    ).toEqual(["Ciclismo Store", "FCI", "Panificio Rossi"]);
    expect(availableExpenseSuppliers(EXPENSES, "Nuovo Fornitore")).toEqual([
      "Ciclismo Store",
      "FCI",
      "Nuovo Fornitore",
      "Panificio Rossi",
    ]);
    expect(availableExpenseSuppliers(EXPENSES, "fci")).toEqual(["Ciclismo Store", "FCI", "Panificio Rossi"]);
    expect(availableExpenseSuppliers([], "")).toEqual([]);
  });

  it("filtra per anno e categoria e ordina dalla più recente", () => {
    expect(filterExpensesForList(EXPENSES, { anno: "2026" }).map((row) => row.id)).toEqual(["x1", "x3", "x5", "x2"]);
    expect(filterExpensesForList(EXPENSES, { anno: "2026", categoria: "quota_federale" }).map((row) => row.id)).toEqual(["x1"]);
    expect(filterExpensesForList(EXPENSES, { categoria: "eventi" }).map((row) => row.id)).toEqual(["x3"]);
    expect(filterExpensesForList(EXPENSES, {}).map((row) => row.id)).toEqual(["x1", "x3", "x5", "x2", "x4"]);
    expect(filterExpensesForList(EXPENSES, { anno: "2024" })).toEqual([]);
  });

  it("cerca per descrizione, fornitore e documento e filtra per metodo", () => {
    expect(filterExpensesForList(EXPENSES, { q: "maglie" }).map((row) => row.id)).toEqual(["x2"]);
    expect(filterExpensesForList(EXPENSES, { q: "FCI" }).map((row) => row.id)).toEqual(["x1", "x4"]);
    expect(filterExpensesForList(EXPENSES, { q: "ciclismo store" }).map((row) => row.id)).toEqual(["x2"]);
    expect(filterExpensesForList(EXPENSES, { q: "ft-450" }).map((row) => row.id)).toEqual(["x2"]);
    expect(filterExpensesForList(EXPENSES, { q: "doc-2025" }).map((row) => row.id)).toEqual(["x4"]);
    expect(filterExpensesForList(EXPENSES, { q: "senza-500" }).map((row) => row.id)).toEqual(["x5"]);
    expect(filterExpensesForList(EXPENSES, { metodo: "bonifico" }).map((row) => row.id)).toEqual(["x1", "x4"]);
    expect(filterExpensesForList(EXPENSES, { metodo: "carta" }).map((row) => row.id)).toEqual(["x2"]);
    expect(filterExpensesForList(EXPENSES, { metodo: "sconosciuto" }).map((row) => row.id)).toEqual([
      "x1",
      "x3",
      "x5",
      "x2",
      "x4",
    ]);
    expect(filterExpensesForList(EXPENSES, { q: "inesistente" })).toEqual([]);
  });

  it("filtra per fornitore senza distinzione maiuscole/minuscole e aggiorna totali ed elenco", () => {
    expect(filterExpensesForList(EXPENSES, { fornitore: "FCI" }).map((row) => row.id)).toEqual(["x1", "x4"]);
    expect(filterExpensesForList(EXPENSES, { fornitore: " fci " }).map((row) => row.id)).toEqual(["x1", "x4"]);
    expect(filterExpensesForList(EXPENSES, { fornitore: "Ciclismo Store" }).map((row) => row.id)).toEqual(["x2"]);
    expect(filterExpensesForList(EXPENSES, { fornitore: "Inesistente" })).toEqual([]);
    expect(
      filterExpensesForList([
        { id: "s1", date: "2026-01-10", supplier: " FCI ", amountCents: 1000, category: "materiale" },
        { id: "s2", date: "2026-01-11", supplier: "fci", amountCents: 2000, category: "materiale" },
        { id: "s3", date: "2026-01-12", supplier: "Altro", amountCents: 5000, category: "materiale" },
      ], { fornitore: "FCI" }).map((row) => row.id),
    ).toEqual(["s2", "s1"]);
    const filtered = filterExpensesForList(EXPENSES, { fornitore: "FCI" });
    const summary = summarizeExpenses(filtered);
    expect(summary.totalCents).toBe(23000);
    expect(summary.count).toBe(2);
    expect(summary.byCategory.map((row) => ({ category: row.category, totalCents: row.totalCents, count: row.count }))).toEqual([
      { category: "quota_federale", totalCents: 23000, count: 2 },
    ]);
    expect(summarizeExpensesBySupplier(filtered)).toEqual([{ supplier: "FCI", totalCents: 23000, count: 2, percent: 100 }]);
  });

  it("combina testo, metodo, anno, categoria e fornitore", () => {
    expect(
      filterExpensesForList(EXPENSES, { anno: "2026", categoria: "quota_federale", q: "fci", metodo: "bonifico" }).map(
        (row) => row.id,
      ),
    ).toEqual(["x1"]);
    expect(
      filterExpensesForList(EXPENSES, { anno: "2026", categoria: "quota_federale", fornitore: "FCI" }).map(
        (row) => row.id,
      ),
    ).toEqual(["x1"]);
    expect(filterExpensesForList(EXPENSES, { anno: "2026", fornitore: "FCI" }).map((row) => row.id)).toEqual(["x1"]);
    expect(filterExpensesForList(EXPENSES, { anno: "2025", fornitore: "FCI" }).map((row) => row.id)).toEqual(["x4"]);
    expect(filterExpensesForList(EXPENSES, { fornitore: "FCI", metodo: "bonifico" }).map((row) => row.id)).toEqual([
      "x1",
      "x4",
    ]);
    expect(filterExpensesForList(EXPENSES, { fornitore: "FCI", q: "doc-2025" }).map((row) => row.id)).toEqual(["x4"]);
    expect(filterExpensesForList(EXPENSES, { fornitore: "FCI", categoria: "eventi" })).toEqual([]);
    expect(filterExpensesForList(EXPENSES, { fornitore: "Ciclismo Store", metodo: "bonifico" })).toEqual([]);
    expect(filterExpensesForList(EXPENSES, { anno: "2026", q: "fci" }).map((row) => row.id)).toEqual(["x1"]);
    expect(filterExpensesForList(EXPENSES, { anno: "2026", metodo: "bonifico" }).map((row) => row.id)).toEqual(["x1"]);
    expect(filterExpensesForList(EXPENSES, { categoria: "eventi", metodo: "bonifico" })).toEqual([]);
    expect(filterExpensesForList(EXPENSES, { q: "fci", metodo: "carta" })).toEqual([]);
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

describe("spese: riepilogo per fornitore", () => {
  it("raggruppa per fornitore, esclude i senza fornitore e ordina dal totale più alto", () => {
    expect(summarizeExpensesBySupplier(EXPENSES)).toEqual([
      { supplier: "FCI", totalCents: 23000, count: 2, percent: 74 },
      { supplier: "Ciclismo Store", totalCents: 4500, count: 1, percent: 15 },
      { supplier: "Panificio Rossi", totalCents: 3000, count: 1, percent: 10 },
    ]);
    expect(summarizeExpensesBySupplier(filterExpensesForList(EXPENSES, { anno: "2026" }))).toEqual([
      { supplier: "FCI", totalCents: 12000, count: 1, percent: 60 },
      { supplier: "Ciclismo Store", totalCents: 4500, count: 1, percent: 23 },
      { supplier: "Panificio Rossi", totalCents: 3000, count: 1, percent: 15 },
    ]);
  });

  it("unisce maiuscole e spazi e gestisce elenco vuoto o senza fornitori", () => {
    expect(
      summarizeExpensesBySupplier([
        { supplier: " FCI ", amountCents: 1000 },
        { supplier: "fci", amountCents: 2000 },
        { supplier: "", amountCents: 7000 },
      ]),
    ).toEqual([{ supplier: "FCI", totalCents: 3000, count: 2, percent: 30 }]);
    expect(summarizeExpensesBySupplier([])).toEqual([]);
    expect(summarizeExpensesBySupplier([{ supplier: "", amountCents: 500 }])).toEqual([]);
    expect(summarizeExpensesBySupplier([{ supplier: "Fornitore Zero", amountCents: 0 }])).toEqual([
      { supplier: "Fornitore Zero", totalCents: 0, count: 1, percent: 0 },
    ]);
  });
});


describe("spese: filtro per intervallo di date", () => {
  it("filtra dal/al inclusivi e ordina dalla più recente", () => {
    expect(filterExpensesForList(EXPENSES, { dal: "2026-02-01", al: "2026-02-28" }).map((row) => row.id)).toEqual([
      "x3",
      "x5",
      "x2",
    ]);
    expect(filterExpensesForList(EXPENSES, { dal: "2026-02-05" }).map((row) => row.id)).toEqual(["x1", "x3", "x5"]);
    expect(filterExpensesForList(EXPENSES, { al: "2026-02-05" }).map((row) => row.id)).toEqual(["x5", "x2", "x4"]);
    expect(filterExpensesForList(EXPENSES, { from: "2026-02-06", to: "2026-02-19" })).toEqual([]);
    expect(filterExpensesForList(EXPENSES, { dal: "2026-03-01", al: "2026-02-01" })).toEqual([]);
    expect(filterExpensesForList(EXPENSES, { dal: "non-valida", al: "2026-02-30" }).map((row) => row.id)).toEqual([
      "x1",
      "x3",
      "x5",
      "x2",
      "x4",
    ]);
  });

  it("esclude le spese senza data valida quando il periodo è attivo", () => {
    const rows = [
      { id: "d1", date: "2026-02-10", amountCents: 1000, category: "materiale" },
      { id: "d2", date: "", amountCents: 2000, category: "eventi" },
      { id: "d3", date: "non-valida", amountCents: 3000, category: "altro" },
      { id: "d4", date: "2026-13-01", amountCents: 4000, category: "altro" },
      { id: "d5", date: "2026-02-20", amountCents: 5000, category: "eventi" },
    ];
    expect(filterExpensesForList(rows, { dal: "2026-02-01", al: "2026-02-28" }).map((row) => row.id)).toEqual([
      "d5",
      "d1",
    ]);
    expect(filterExpensesForList(rows, {})).toHaveLength(5);
  });

  it("combina il periodo con anno, categoria, fornitore, metodo e testo e aggiorna totali e fornitori", () => {
    const filtered = filterExpensesForList(EXPENSES, {
      anno: "2026",
      dal: "2026-02-01",
      al: "2026-02-28",
    });
    expect(filtered.map((row) => row.id)).toEqual(["x3", "x5", "x2"]);
    const summary = summarizeExpenses(filtered);
    expect(summary.totalCents).toBe(8000);
    expect(summary.count).toBe(3);
    expect(summary.byCategory.map((row) => ({ category: row.category, totalCents: row.totalCents, count: row.count }))).toEqual([
      { category: "materiale", totalCents: 4500, count: 1 },
      { category: "eventi", totalCents: 3000, count: 1 },
      { category: "altro", totalCents: 500, count: 1 },
    ]);
    expect(summarizeExpensesBySupplier(filtered)).toEqual([
      { supplier: "Ciclismo Store", totalCents: 4500, count: 1, percent: 56 },
      { supplier: "Panificio Rossi", totalCents: 3000, count: 1, percent: 38 },
    ]);
    expect(
      filterExpensesForList(EXPENSES, {
        dal: "2026-02-01",
        al: "2026-02-28",
        categoria: "materiale",
      }).map((row) => row.id),
    ).toEqual(["x2"]);
    expect(
      filterExpensesForList(EXPENSES, {
        dal: "2026-01-01",
        al: "2026-12-31",
        fornitore: "fci",
        metodo: "bonifico",
      }).map((row) => row.id),
    ).toEqual(["x1"]);
    expect(
      filterExpensesForList(EXPENSES, {
        dal: "2026-02-01",
        al: "2026-02-28",
        q: "ristori",
      }).map((row) => row.id),
    ).toEqual(["x3"]);
  });
});

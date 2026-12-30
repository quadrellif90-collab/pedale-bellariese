import { describe, expect, it } from "vitest";
import { EXPENSE_PRINT_NOTE, buildExpensePrint } from "../src/lib/expense-print";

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

describe("stampa riepilogo spese: composizione del foglio", () => {
  it("compone intestazione, titolo, riepilogo, categorie, fornitori e righe senza filtri", () => {
    const print = buildExpensePrint({ expenses: EXPENSES, clubName: "Club Test" });
    expect(print.clubName).toBe("Club Test");
    expect(print.year).toBe("");
    expect(print.periodLabel).toBe("Tutti gli anni");
    expect(print.title).toBe("Riepilogo spese – tutti gli anni");
    expect(print.filterLabels).toEqual([]);
    expect(print.total).toContain("310,00");
    expect(print.movements).toBe("5");
    expect(print.topCategory).toBe("Quota federale");
    expect(print.topCategoryTotal).toContain("230,00");
    expect(print.note).toBe(EXPENSE_PRINT_NOTE);
    expect(print.note).toBe("Documento gestionale non fiscale");
    expect(print.categories.map((row) => ({ category: row.category, label: row.label, count: row.count }))).toEqual([
      { category: "quota_federale", label: "Quota federale", count: 2 },
      { category: "materiale", label: "Materiale", count: 1 },
      { category: "eventi", label: "Eventi", count: 1 },
      { category: "altro", label: "Altro", count: 1 },
    ]);
    expect(print.categories[0].total).toContain("230,00");
    expect(print.suppliers).toEqual([
      { supplier: "FCI", count: 2, total: expect.stringContaining("230,00"), percent: "74%" },
      { supplier: "Ciclismo Store", count: 1, total: expect.stringContaining("45,00"), percent: "15%" },
      { supplier: "Panificio Rossi", count: 1, total: expect.stringContaining("30,00"), percent: "10%" },
    ]);
    expect(print.rows.map((row) => row.id)).toEqual(["x1", "x3", "x5", "x2", "x4"]);
    expect(print.rows[0]).toMatchObject({
      id: "x1",
      date: "10/03/2026",
      category: "Quota federale",
      description: "Quota federale 2026",
      supplier: "FCI",
      method: "bonifico",
      document: "DOC-2026-01",
    });
    expect(print.rows[0].amount).toContain("120,00");
    expect(print.rows[2]).toMatchObject({
      id: "x5",
      category: "Altro",
      supplier: "—",
      document: "SENZA-500",
    });
    expect(buildExpensePrint({ expenses: EXPENSES }).clubName).toBe("Pedale Bellariese");
  });

  it("filtra per anno, categoria, fornitore, metodo e testo e riporta i filtri applicati", () => {
    const print = buildExpensePrint({
      expenses: EXPENSES,
      filters: {
        anno: "2026",
        categoria: "quota_federale",
        fornitore: " FCI ",
        metodo: "Bonifico",
        q: "doc",
      },
    });
    expect(print.title).toBe("Riepilogo spese – 2026");
    expect(print.periodLabel).toBe("2026");
    expect(print.filterLabels).toEqual([
      "Anno 2026",
      "Categoria Quota federale",
      "Fornitore FCI",
      "Metodo bonifico",
      "Testo «doc»",
    ]);
    expect(print.rows.map((row) => row.id)).toEqual(["x1"]);
    expect(print.movements).toBe("1");
    expect(print.total).toContain("120,00");
    expect(print.categories).toHaveLength(1);
    expect(print.suppliers).toEqual([
      { supplier: "FCI", count: 1, total: expect.stringContaining("120,00"), percent: "100%" },
    ]);
  });

  it("filtra per solo anno e gestisce un elenco senza risultati", () => {
    const year = buildExpensePrint({ expenses: EXPENSES, filters: { anno: "2026" } });
    expect(year.filterLabels).toEqual(["Anno 2026"]);
    expect(year.rows.map((row) => row.id)).toEqual(["x1", "x3", "x5", "x2"]);
    expect(year.total).toContain("200,00");
    expect(year.movements).toBe("4");

    const empty = buildExpensePrint({ expenses: EXPENSES, filters: { q: "inesistente" } });
    expect(empty.title).toBe("Riepilogo spese – tutti gli anni");
    expect(empty.filterLabels).toEqual(["Testo «inesistente»"]);
    expect(empty.rows).toEqual([]);
    expect(empty.categories).toEqual([]);
    expect(empty.suppliers).toEqual([]);
    expect(empty.total).toContain("0,00");
    expect(empty.movements).toBe("0");
    expect(empty.topCategory).toBe("—");
    expect(empty.topCategoryTotal).toBe("");
  });
});

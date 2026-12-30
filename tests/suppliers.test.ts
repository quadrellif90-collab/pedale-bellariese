import { describe, expect, it } from "vitest";
import {
  activeSupplierNames,
  buildSupplierSummaries,
  filterSuppliersForList,
  hasSupplierFilters,
  normalizeSupplier,
  normalizeSupplierFilters,
  supplierFilterOptions,
  supplierKey,
} from "../src/lib/suppliers";

const SUPPLIERS = [
  {
    id: "s1",
    name: "Ciclismo Store",
    contactName: "Mario Rossi",
    email: "Info@CiclismoStore.it",
    phone: "333 1234567",
    taxId: "IT 01234567890",
    iban: "it60 x054 2811 1010 0000 0123 456",
    notes: "Maglie e ricambi",
    active: true,
  },
  {
    id: "s2",
    name: "FCI",
    contactName: "Segreteria federale",
    email: "segreteria@fci.it",
    phone: "",
    taxId: "",
    iban: "",
    notes: "",
    active: true,
  },
  {
    id: "s3",
    name: "Fornitore Dismesso",
    active: false,
  },
];

const EXPENSES = [
  { id: "x1", date: "2026-03-10", supplier: "FCI", amountCents: 12000 },
  { id: "x2", date: "2026-02-01", supplier: "ciclismo store ", amountCents: 4500 },
  { id: "x3", date: "2026-02-20", supplier: "Panificio Rossi", amountCents: 3000 },
  { id: "x4", date: "2025-12-15", supplier: "  fci", amountCents: 11000 },
  { id: "x5", date: "2026-02-05", supplier: "", amountCents: 500 },
];

describe("fornitori: normalizzazione", () => {
  it("calcola la chiave senza spazi e maiuscole", () => {
    expect(supplierKey("  Ciclismo Store  ")).toBe("ciclismo store");
    expect(supplierKey("FCI")).toBe("fci");
    expect(supplierKey(null)).toBe("");
  });

  it("normalizza i campi in camelCase e snake_case", () => {
    expect(
      normalizeSupplier({
        name: "  Ciclismo   Store ",
        contact_name: " Mario Rossi ",
        email: " INFO@CiclismoStore.it ",
        phone: " 333 1234567 ",
        tax_id: "it 01234567890",
        iban: "it60 x054 2811 1010 0000 0123 456",
        notes: " Maglie e ricambi ",
      }),
    ).toEqual({
      name: "Ciclismo Store",
      contactName: "Mario Rossi",
      email: "info@ciclismostore.it",
      phone: "333 1234567",
      taxId: "IT01234567890",
      iban: "IT60X0542811101000000123456",
      notes: "Maglie e ricambi",
      active: true,
    });
    expect(
      normalizeSupplier({
        name: " FCI ",
        contactName: " Segreteria federale ",
        active: false,
      }),
    ).toEqual({
      name: "FCI",
      contactName: "Segreteria federale",
      email: "",
      phone: "",
      taxId: "",
      iban: "",
      notes: "",
      active: false,
    });
    expect(normalizeSupplier()).toEqual({
      name: "",
      contactName: "",
      email: "",
      phone: "",
      taxId: "",
      iban: "",
      notes: "",
      active: true,
    });
    expect(normalizeSupplier({ name: "Fornitore", active: "0" }).active).toBe(false);
    expect(normalizeSupplier({ name: "Fornitore", attivo: "sì" }).active).toBe(true);
  });
});

describe("fornitori: riepilogo spese", () => {
  it("abbina le spese ai fornitori registrati senza distinzione maiuscole e calcola i totali", () => {
    const rows = buildSupplierSummaries(SUPPLIERS, EXPENSES);
    expect(rows.map((row) => row.name)).toEqual(["Ciclismo Store", "FCI", "Fornitore Dismesso"]);
    const ciclismo = rows.find((row) => row.id === "s1");
    expect(ciclismo).toMatchObject({ spentCents: 4500, expenseCount: 1, active: true });
    expect(ciclismo?.email).toBe("info@ciclismostore.it");
    const fci = rows.find((row) => row.id === "s2");
    expect(fci).toMatchObject({ spentCents: 23000, expenseCount: 2 });
    const dismesso = rows.find((row) => row.id === "s3");
    expect(dismesso).toMatchObject({ spentCents: 0, expenseCount: 0, active: false });
  });

  it("esclude i fornitori non registrati, i duplicati e i documenti senza nome", () => {
    const rows = buildSupplierSummaries(
      [
        { id: "a", name: " FCI " },
        { id: "b", name: "fci" },
        { id: "c", name: "" },
        { id: "d" },
      ],
      [
        { supplier: "FCI", amountCents: 1000 },
        { supplier: "Panificio Rossi", amountCents: 7000 },
        { supplier: "", amountCents: 500 },
      ],
    );
    expect(rows).toEqual([
      {
        id: "a",
        key: "fci",
        name: "FCI",
        contactName: "",
        email: "",
        phone: "",
        taxId: "",
        iban: "",
        notes: "",
        active: true,
        spentCents: 1000,
        expenseCount: 1,
      },
    ]);
    expect(buildSupplierSummaries([], EXPENSES)).toEqual([]);
    expect(buildSupplierSummaries(SUPPLIERS, [])).toHaveLength(3);
    expect(buildSupplierSummaries(SUPPLIERS, []).every((row) => row.spentCents === 0)).toBe(true);
  });
});

describe("fornitori: opzioni dei moduli", () => {
  it("unione anagrafica, spese e selezionato senza duplicati", () => {
    expect(supplierFilterOptions(SUPPLIERS, EXPENSES)).toEqual([
      "Ciclismo Store",
      "FCI",
      "Fornitore Dismesso",
      "Panificio Rossi",
    ]);
    expect(supplierFilterOptions([{ name: "Nuovo Fornitore" }], [], "nuovo fornitore")).toEqual(["Nuovo Fornitore"]);
    expect(supplierFilterOptions([], EXPENSES, "Altro Fornitore")).toEqual([
      "Altro Fornitore",
      "ciclismo store",
      "FCI",
      "Panificio Rossi",
    ]);
    expect(supplierFilterOptions([], [])).toEqual([]);
  });

  it("propone solo i fornitori attivi nel campo fornitore delle spese", () => {
    expect(activeSupplierNames(SUPPLIERS)).toEqual(["Ciclismo Store", "FCI"]);
    expect(activeSupplierNames([{ name: "Beta", active: true }, { name: "Alfa" }, { name: "beta", active: true }])).toEqual([
      "Alfa",
      "Beta",
    ]);
    expect(activeSupplierNames([{ name: "Dismesso", active: false }, { name: "" }, null])).toEqual([]);
    expect(activeSupplierNames()).toEqual([]);
  });
});


describe("fornitori: ricerca e filtro per stato", () => {
  const rows = buildSupplierSummaries(SUPPLIERS, EXPENSES);

  it("normalizza ricerca e stato", () => {
    expect(normalizeSupplierFilters({ q: "  Ciclismo   Store  ", stato: "active" })).toEqual({
      query: "Ciclismo Store",
      status: "active",
    });
    expect(normalizeSupplierFilters({ query: "fci", status: "inactive" })).toEqual({
      query: "fci",
      status: "inactive",
    });
    expect(normalizeSupplierFilters({ stato: "attivi" })).toEqual({ query: "", status: "active" });
    expect(normalizeSupplierFilters({ stato: "non attivi" })).toEqual({ query: "", status: "inactive" });
    expect(normalizeSupplierFilters({ stato: "non-attivi" })).toEqual({ query: "", status: "inactive" });
    expect(normalizeSupplierFilters({ stato: "sconosciuto" })).toEqual({ query: "", status: "" });
    expect(normalizeSupplierFilters()).toEqual({ query: "", status: "" });
    expect(hasSupplierFilters({ q: "ciclismo" })).toBe(true);
    expect(hasSupplierFilters({ stato: "active" })).toBe(true);
    expect(hasSupplierFilters({ stato: "inactive" })).toBe(true);
    expect(hasSupplierFilters({ q: "   ", stato: "sconosciuto" })).toBe(false);
    expect(hasSupplierFilters({})).toBe(false);
  });

  it("cerca per ragione sociale, referente, email e P.IVA/CF", () => {
    expect(filterSuppliersForList(rows, { q: "ciclismo" }).map((row) => row.name)).toEqual(["Ciclismo Store"]);
    expect(filterSuppliersForList(rows, { q: "mario rossi" }).map((row) => row.name)).toEqual(["Ciclismo Store"]);
    expect(filterSuppliersForList(rows, { q: "segreteria@fci" }).map((row) => row.name)).toEqual(["FCI"]);
    expect(filterSuppliersForList(rows, { q: "it01234567890" }).map((row) => row.name)).toEqual(["Ciclismo Store"]);
    expect(filterSuppliersForList(rows, { q: "IT 01234567890" }).map((row) => row.name)).toEqual(["Ciclismo Store"]);
    expect(filterSuppliersForList(rows, { q: "333 123" })).toEqual([]);
    expect(filterSuppliersForList(rows, { q: "maglie" })).toEqual([]);
    expect(filterSuppliersForList(rows, { q: "inesistente" })).toEqual([]);
    expect(filterSuppliersForList(rows, {})).toHaveLength(3);
  });

  it("filtra per stato e combina ricerca e stato mantenendo l'ordine", () => {
    expect(filterSuppliersForList(rows, { stato: "active" }).map((row) => row.name)).toEqual([
      "Ciclismo Store",
      "FCI",
    ]);
    expect(filterSuppliersForList(rows, { stato: "inactive" }).map((row) => row.name)).toEqual([
      "Fornitore Dismesso",
    ]);
    expect(filterSuppliersForList(rows, { q: "fornitore", stato: "inactive" }).map((row) => row.name)).toEqual([
      "Fornitore Dismesso",
    ]);
    expect(filterSuppliersForList(rows, { q: "fci", stato: "active" }).map((row) => row.name)).toEqual(["FCI"]);
    expect(filterSuppliersForList(rows, { q: "fci", stato: "inactive" })).toEqual([]);
    expect(
      filterSuppliersForList(
        [{ id: "r1", ragione_sociale: "Alfa Bike", referente: "Luca Bianchi", partitaIva: "it999" }],
        { q: "luca" },
      ).map((row) => row.id),
    ).toEqual(["r1"]);
  });
});

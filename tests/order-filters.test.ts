import { describe, expect, it } from "vitest";
import {
  ORDER_STATUS_OPTIONS,
  filterOrdersForList,
  hasOrderFilters,
  normalizeOrderFilters,
} from "../src/lib/order-filters";
import { buildOrdersExport, exportUrl } from "../src/lib/exports";

const ORDERS = [
  { id: "o1", orderNumber: "PB-2026-1", campaignId: "c1", status: "ordinato", submittedAt: "2026-03-01T10:00:00Z" },
  { id: "o2", orderNumber: "PB-2026-2", campaignId: "c1", status: "pronto_ritiro", submittedAt: "2026-03-05T10:00:00Z" },
  { id: "o3", orderNumber: "PB-2026-3", campaignId: "c2", status: "consegnato", submittedAt: "2026-03-04T10:00:00Z" },
  { id: "o4", orderNumber: "PB-2026-4", campaignId: "c2", status: "annullata", submittedAt: "2026-03-03T10:00:00Z" },
  { id: "o5", orderNumber: "PB-2026-5", status: "consegnata", submittedAt: "2026-03-02T10:00:00Z" },
];

const ITEMS = [
  { id: "i1", orderId: "o1", nameSnapshot: "Maglia estiva", variantLabel: "L · Blu", quantity: 1, unitPriceCents: 3500, lineTotalCents: 3500 },
  { id: "i2", orderId: "o2", nameSnapshot: "Pantaloncino", variantLabel: "M", quantity: 2, unitPriceCents: 4500, lineTotalCents: 9000 },
  { id: "i3", orderId: "o3", nameSnapshot: "Maglia estiva", variantLabel: "S · Rosso", quantity: 1, unitPriceCents: 3500, lineTotalCents: 3500 },
  { id: "i4", orderId: "o4", nameSnapshot: "Calze", variantLabel: "Unica", quantity: 3, unitPriceCents: 1000, lineTotalCents: 3000 },
];

describe("filtri dell'elenco ordini vestiario", () => {
  it("normalizza campagna e stato, scartando stati sconosciuti", () => {
    expect(normalizeOrderFilters({ campagna: " c1 ", stato: " PRONTO_RITIRO " })).toEqual({
      campaign: "c1",
      status: "pronto_ritiro",
    });
    expect(normalizeOrderFilters({ campaign: "c2", status: "spedito" })).toEqual({
      campaign: "c2",
      status: "",
    });
    expect(hasOrderFilters({ campagna: "", stato: "" })).toBe(false);
    expect(hasOrderFilters({ campagna: "c1" })).toBe(true);
    expect(hasOrderFilters({ stato: "ordinato" })).toBe(true);
    expect(ORDER_STATUS_OPTIONS.map((status) => status.value)).toEqual([
      "bozza",
      "ordinato",
      "pronto_ritiro",
      "consegnato",
      "annullato",
    ]);
  });

  it("filtra per campagna e stato dell'ordine, compresi i valori legacy", () => {
    expect(filterOrdersForList(ORDERS, { campagna: "c1" }).map((o) => o.id)).toEqual(["o1", "o2"]);
    expect(filterOrdersForList(ORDERS, { campagna: "c2" }).map((o) => o.id)).toEqual(["o3", "o4"]);
    expect(filterOrdersForList(ORDERS, { stato: "ordinato" }).map((o) => o.id)).toEqual(["o1"]);
    expect(filterOrdersForList(ORDERS, { stato: "pronto_ritiro" }).map((o) => o.id)).toEqual(["o2"]);
    expect(filterOrdersForList(ORDERS, { stato: "consegnato" }).map((o) => o.id)).toEqual(["o3", "o5"]);
    expect(filterOrdersForList(ORDERS, { stato: "annullato" }).map((o) => o.id)).toEqual(["o4"]);
  });

  it("combina i filtri, conserva l'ordine e gestisce elenco vuoto o filtri assenti", () => {
    expect(filterOrdersForList(ORDERS, { campagna: "c1", stato: "pronto_ritiro" }).map((o) => o.id)).toEqual(["o2"]);
    expect(filterOrdersForList(ORDERS, { campagna: "c2", stato: "ordinato" })).toEqual([]);
    expect(filterOrdersForList(ORDERS, { campagna: "c3" })).toEqual([]);
    expect(filterOrdersForList(ORDERS)).toHaveLength(5);
    expect(filterOrdersForList([])).toEqual([]);
  });

  it("applica gli stessi filtri all'export e ai link CSV/XLSX", () => {
    const rows = buildOrdersExport(ORDERS, ITEMS, { campagna: "c1", stato: "ordinato" });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ orderNumber: "PB-2026-1", garment: "Maglia estiva", status: "Ordinato" });
    expect(buildOrdersExport(ORDERS, ITEMS, { campagna: "c1" })).toHaveLength(2);
    expect(buildOrdersExport(ORDERS, ITEMS, { stato: "annullato" })).toHaveLength(1);
    expect(buildOrdersExport(ORDERS, ITEMS)).toHaveLength(4);
    expect(exportUrl("ordini", "csv", { campagna: "c1", stato: "pronto_ritiro" })).toBe(
      "/api/export/ordini?formato=csv&campagna=c1&stato=pronto_ritiro",
    );
    expect(exportUrl("ordini", "xlsx", { campagna: "", stato: "" })).toBe(
      "/api/export/ordini?formato=xlsx",
    );
  });
});

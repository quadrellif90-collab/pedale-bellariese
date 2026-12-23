import { describe, expect, it } from "vitest";
import {
  applyDeliveryToItems,
  applyDeliveryToStock,
  deliveredQtyFor,
  isOpenOrder,
  pickableItems,
  pickupSummary,
  planDelivery,
  remainingToDeliver,
  variantStock,
} from "../src/lib/clothing";
import { orderStage, orderStatusLabel, orderStatusTone } from "../src/lib/domain";

describe("stato degli ordini di vestiario", () => {
  it("riconosce le tre fasi e normalizza i valori legacy", () => {
    expect(orderStage("ordinato")).toBe("ordinato");
    expect(orderStage("pronto_ritiro")).toBe("pronto_ritiro");
    expect(orderStage("consegnato")).toBe("consegnato");
    expect(orderStage("annullato")).toBe("annullato");
    expect(orderStage("inviata")).toBe("ordinato");
    expect(orderStage("confermata")).toBe("ordinato");
    expect(orderStage("consegnata")).toBe("consegnato");
    expect(orderStage("annullata")).toBe("annullato");
    expect(orderStage(undefined)).toBe("ordinato");
  });

  it("dà le etichette delle fasi", () => {
    expect(orderStatusLabel("ordinato")).toBe("Ordinato");
    expect(orderStatusLabel("pronto_ritiro")).toBe("Pronto per il ritiro");
    expect(orderStatusLabel("consegnato")).toBe("Consegnato");
    expect(orderStatusLabel("annullato")).toBe("Annullato");
    expect(orderStatusLabel("inviata")).toBe("Ordinato");
    expect(orderStatusLabel("confermata")).toBe("Ordinato");
    expect(orderStatusLabel("consegnata")).toBe("Consegnato");
    expect(orderStatusLabel("annullata")).toBe("Annullato");
    expect(orderStatusLabel("bozza")).toBe("Bozza");
  });

  it("dà il tono delle pastiglie", () => {
    expect(orderStatusTone("ordinato")).toBe("info");
    expect(orderStatusTone("pronto_ritiro")).toBe("warn");
    expect(orderStatusTone("consegnato")).toBe("ok");
    expect(orderStatusTone("annullato")).toBe("danger");
  });

  it("distingue gli ordini aperti da quelli chiusi", () => {
    expect(isOpenOrder({ status: "ordinato" })).toBe(true);
    expect(isOpenOrder({ status: "pronto_ritiro" })).toBe(true);
    expect(isOpenOrder({ status: "consegnato" })).toBe(false);
    expect(isOpenOrder({ status: "annullato" })).toBe(false);
  });
});

describe("capi da ritirare e consegnati", () => {
  const ITEMS = [
    { id: "i1", orderId: "o1", nameSnapshot: "Maglia", variantLabel: "L", variantId: "v1", quantity: 2 },
    { id: "i2", orderId: "o1", nameSnapshot: "Pantaloncino", variantLabel: "M", variantId: "v2", quantity: 1, deliveredQty: 1 },
  ];

  it("calcola i pezzi ancora da ritirare", () => {
    expect(remainingToDeliver({ quantity: 3 })).toBe(3);
    expect(remainingToDeliver({ quantity: 3, deliveredQty: 1 })).toBe(2);
    expect(remainingToDeliver({ quantity: 2, deliveredQty: 5 })).toBe(0);
    expect(remainingToDeliver(null)).toBe(0);
  });

  it("per gli ordini legacy consegnati vale l'ordinato", () => {
    expect(deliveredQtyFor({ status: "consegnato" }, { quantity: 2 })).toBe(2);
    expect(deliveredQtyFor({ status: "consegnata" }, { quantity: 2 })).toBe(2);
    expect(deliveredQtyFor({ status: "pronto_ritiro" }, { quantity: 2 })).toBe(0);
    expect(deliveredQtyFor({ status: "consegnato" }, { quantity: 2, deliveredQty: 1 })).toBe(1);
  });

  it("elenca i capi da ritirare e legge la giacenza", () => {
    expect(pickableItems({ status: "consegnato" }, ITEMS).map((i) => i.id)).toEqual(["i1"]);
    expect(pickableItems({ status: "annullato" }, ITEMS)).toEqual([]);
    expect(pickableItems({ status: "pronto_ritiro" }, ITEMS).map((i) => i.id)).toEqual(["i1"]);
    expect(variantStock({ stockQty: 4 })).toBe(4);
    expect(variantStock({ stockQty: -2 })).toBe(0);
    expect(variantStock(null)).toBe(0);
  });
});

describe("piano di consegna", () => {
  const ITEMS = [
    { id: "i1", nameSnapshot: "Maglia", variantId: "v1", quantity: 2 },
    { id: "i2", nameSnapshot: "Pantaloncino", variantId: "v2", quantity: 1, deliveredQty: 1 },
  ];

  it("senza quantità consegna tutto il rimanente", () => {
    const plan = planDelivery(ITEMS);
    expect(plan.ok).toBe(true);
    expect(plan.complete).toBe(true);
    expect(plan.lines).toEqual([{ itemId: "i1", variantId: "v1", quantity: 2 }]);
  });

  it("accetta una consegna parziale e dice che l'ordine non è completo", () => {
    const plan = planDelivery(ITEMS, { i1: "1" });
    expect(plan.ok).toBe(true);
    expect(plan.complete).toBe(false);
    expect(plan.lines).toEqual([{ itemId: "i1", variantId: "v1", quantity: 1 }]);
  });

  it("impedisce di consegnare più capi di quanti ne sono stati ordinati", () => {
    const troppo = planDelivery(ITEMS, { i1: "3" });
    expect(troppo.ok).toBe(false);
    expect(troppo.error).toContain("al massimo 2 pezzi");
    const gia = planDelivery(ITEMS, { i2: "1" });
    expect(gia.ok).toBe(false);
    expect(gia.error).toContain("al massimo 0 pezzi");
    const parziale = planDelivery(
      [{ id: "i1", nameSnapshot: "Maglia", variantId: "v1", quantity: 3, deliveredQty: 1 }],
      { i1: "3" },
    );
    expect(parziale.ok).toBe(false);
    expect(parziale.error).toContain("al massimo 2 pezzi");
  });

  it("rifiuta quantità non valide e consegne vuote", () => {
    expect(planDelivery(ITEMS, { i1: "-1" }).ok).toBe(false);
    expect(planDelivery(ITEMS, { i1: "1.5" }).error).toContain("Quantità non valida");
    expect(planDelivery(ITEMS, { i1: "0" }).error).toContain("almeno un capo");
    expect(planDelivery([], {}).ok).toBe(false);
  });
});

describe("applicazione della consegna", () => {
  it("aggiorna le righe senza superare l'ordinato", () => {
    const items = [
      { id: "i1", quantity: 2, deliveredQty: 0 },
      { id: "i2", quantity: 1, deliveredQty: 1 },
    ];
    const updated = applyDeliveryToItems(items, [
      { itemId: "i1", variantId: "v1", quantity: 1 },
      { itemId: "i2", variantId: "v2", quantity: 1 },
    ]);
    expect(updated[0].deliveredQty).toBe(1);
    expect(updated[1].deliveredQty).toBe(1);
    const full = applyDeliveryToItems(updated, [{ itemId: "i1", variantId: "v1", quantity: 2 }]);
    expect(full[0].deliveredQty).toBe(2);
  });

  it("scala le giacenze per variante senza andare sotto zero", () => {
    const next = applyDeliveryToStock(
      { v1: 5, v2: 1, v3: 0 },
      [
        { itemId: "i1", variantId: "v1", quantity: 2 },
        { itemId: "i2", variantId: "v2", quantity: 3 },
        { itemId: "i3", variantId: "v1", quantity: 1 },
        { itemId: "i4", variantId: "", quantity: 2 },
      ],
    );
    expect(next.v1).toBe(2);
    expect(next.v2).toBe(0);
    expect(next.v3).toBe(0);
  });
});

describe("riepilogo ritiri per socio", () => {
  const ORDERS = [
    { id: "o1", status: "ordinato", orderNumber: "PB-1" },
    { id: "o2", status: "pronto_ritiro", orderNumber: "PB-2" },
    { id: "o3", status: "consegnato", orderNumber: "PB-3", deliveredAt: "2026-06-01T10:00:00Z", pickedUpBy: "Mario Rossi" },
    { id: "o4", status: "annullato", orderNumber: "PB-4" },
    { id: "o5", status: "consegnata", orderNumber: "PB-5" },
    { id: "o6", status: "pronto_ritiro", orderNumber: "PB-6" },
  ];
  const ITEMS = [
    { id: "i1", orderId: "o1", nameSnapshot: "Maglia", quantity: 2, variantId: "v1" },
    { id: "i2", orderId: "o2", nameSnapshot: "Pantaloncino", quantity: 1, variantId: "v2", deliveredQty: 1 },
    { id: "i3", orderId: "o2", nameSnapshot: "Maglia", quantity: 1, variantId: "v1", deliveredQty: 1 },
    { id: "i4", orderId: "o3", nameSnapshot: "Calze", quantity: 2, variantId: "v3", deliveredQty: 2 },
    { id: "i5", orderId: "o4", nameSnapshot: "Cappello", quantity: 1, variantId: "v4" },
    { id: "i6", orderId: "o5", nameSnapshot: "Giacca", quantity: 1, variantId: "v5" },
    { id: "i7", orderId: "o6", nameSnapshot: "Maglia", quantity: 2, variantId: "v1", deliveredQty: 1 },
  ];

  it("separa capi da ritirare e capi già consegnati", () => {
    const summary = pickupSummary(ORDERS, ITEMS);
    expect(summary.toPick.map((group) => group.order.id)).toEqual(["o1", "o6"]);
    expect(summary.toPick[0].items.map((item) => item.id)).toEqual(["i1"]);
    expect(summary.toPick[1].items.map((item) => item.id)).toEqual(["i7"]);
    expect(summary.delivered.map((group) => group.order.id)).toEqual(["o2", "o3", "o5", "o6"]);
    expect(summary.delivered[0].items.map((item) => item.id)).toEqual(["i2", "i3"]);
    expect(summary.delivered[1].items.map((item) => item.id)).toEqual(["i4"]);
    expect(summary.delivered[2].items[0].deliveredQty).toBe(1);
    expect(summary.delivered[3].items[0].deliveredQty).toBe(1);
  });
});

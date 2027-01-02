import { describe, expect, it } from "vitest";
import {
  filterOrderPickerItems,
  moveOrderPickerLine,
  orderPickerKey,
  orderPickerTotals,
  setOrderPickerLine,
  type OrderPickerItem,
} from "@/lib/order-picker";

const items: OrderPickerItem[] = [
  {
    campaignItemId: "ci-maglia",
    name: "Maglia Ufficiale Estiva Nera",
    category: "Maglie",
    priceCents: 4500,
    variants: [
      { id: "v-m", label: "M", priceCents: 4500 },
      { id: "v-l", label: "L", priceCents: 4500 },
    ],
  },
  {
    campaignItemId: "ci-pantalone",
    name: "Pantalone Estivo Grigio",
    category: "Pantaloni",
    priceCents: 6000,
    variants: [{ id: "v-m", label: "M", priceCents: 6000 }],
  },
];

describe("order picker vestiario", () => {
  it("filtra per ricerca, categoria e soli selezionati senza perdere le righe", () => {
    const lines = {
      [orderPickerKey("ci-maglia", "v-m")]: { quantity: 2, variation: "+2 cm manica" },
    };
    expect(filterOrderPickerItems(items, "maglia nera", "", false, lines).map((item) => item.campaignItemId)).toEqual(["ci-maglia"]);
    expect(filterOrderPickerItems(items, "", "Pantaloni", false, lines).map((item) => item.campaignItemId)).toEqual(["ci-pantalone"]);
    expect(filterOrderPickerItems(items, "", "", true, lines).map((item) => item.campaignItemId)).toEqual(["ci-maglia"]);
    expect(lines[orderPickerKey("ci-maglia", "v-m")].quantity).toBe(2);
  });

  it("aggiunge, aggiorna e rimuove righe con quantità limitata", () => {
    let lines = setOrderPickerLine({}, "ci-maglia", "v-m", { quantity: 2, variation: " +2 cm " });
    expect(lines[orderPickerKey("ci-maglia", "v-m")]).toEqual({ quantity: 2, variation: "+2 cm" });
    lines = setOrderPickerLine(lines, "ci-maglia", "v-m", { quantity: 150, variation: "" });
    expect(lines[orderPickerKey("ci-maglia", "v-m")].quantity).toBe(99);
    lines = setOrderPickerLine(lines, "ci-maglia", "v-m", { quantity: 0, variation: "" });
    expect(lines).toEqual({});
  });

  it("cambiando taglia sposta la riga e unisce eventuali duplicati", () => {
    const lines = {
      [orderPickerKey("ci-maglia", "v-m")]: { quantity: 2, variation: "+2 cm manica" },
      [orderPickerKey("ci-maglia", "v-l")]: { quantity: 1, variation: "" },
    };
    const moved = moveOrderPickerLine(lines, "ci-maglia", "v-m", "v-l");
    expect(moved[orderPickerKey("ci-maglia", "v-m")]).toBeUndefined();
    expect(moved[orderPickerKey("ci-maglia", "v-l")]).toEqual({ quantity: 3, variation: "+2 cm manica" });
  });

  it("calcola pezzi, capi, righe e totale con supplemento variazione", () => {
    const lines = {
      [orderPickerKey("ci-maglia", "v-m")]: { quantity: 2, variation: "+2 cm manica" },
      [orderPickerKey("ci-pantalone", "v-m")]: { quantity: 1, variation: "" },
    };
    expect(orderPickerTotals(items, lines, 500)).toEqual({
      pieces: 3,
      totalCents: 16000,
      selectedGarments: 2,
      selectedLines: 2,
    });
  });
});

import { describe, expect, it } from "vitest";
import {
  buildOrderDocumentSections,
  buildOrderLines,
  buildOrderPdf,
  campaignOrderTotals,
  memberCanEditOrder,
  orderNotificationText,
  primaryOrderForMember,
  staffCanEditOrder,
} from "@/lib/order-flow";
import { brevoEmailPayload, sendgridEmailPayload } from "@/lib/email-payload";
import { buildDistributorExport, buildOrdersExport, EXPORT_LISTS } from "@/lib/exports";
import { orderStage } from "@/lib/domain";
import { pickableItems } from "@/lib/clothing";
import { resolveStripePaymentTarget } from "@/lib/stripe";

const campaign = {
  id: "c1",
  name: "Vestiario 2027",
  status: "open",
  opensAt: "2027-01-01T00:00:00.000Z",
  closesAt: "2999-03-31T21:59:00.000Z",
  variationFeeCents: 0,
};
const catalog = [{
  campaignItem: { id: "ci1", campaignId: "c1", garmentId: "g1", priceCents: 4500, maxPerMember: 2 },
  garment: { id: "g1", name: "Maglia", basePriceCents: 4500 },
  variants: [{ id: "v1", garmentId: "g1", label: "M", size: "M", priceCents: 0, active: true }],
}];

describe("flusso ordini vestiario", () => {
  it("socio attivo modifica fino a chiusura, non dopo o in stato avanzato", () => {
    expect(memberCanEditOrder(campaign, { status: "ordinato" }, { status: "attivo" }).ok).toBe(true);
    expect(memberCanEditOrder({ ...campaign, closesAt: "2020-01-01T00:00:00.000Z" }, { status: "ordinato" }, { status: "attivo" }).ok).toBe(false);
    expect(memberCanEditOrder(campaign, { status: "pronto_ritiro" }, { status: "attivo" }).ok).toBe(false);
    expect(memberCanEditOrder(campaign, null, { status: "in_attesa" }).ok).toBe(false);
  });

  it("staff corregge anche non attivo/chiuso, non consegnato o annullato", () => {
    expect(staffCanEditOrder({ status: "pronto_ritiro" }).ok).toBe(true);
    expect(staffCanEditOrder({ status: "consegnato" }).ok).toBe(false);
    expect(staffCanEditOrder({ status: "annullato" }).ok).toBe(false);
  });

  it("un ordine principale: preferisce modificabile e conserva secondi storici", () => {
    const primary = primaryOrderForMember([
      { id: "old", status: "consegnato", updatedAt: "2027-01-03" },
      { id: "main", status: "bozza", updatedAt: "2027-01-02" },
      { id: "second", status: "ordinato", updatedAt: "2027-01-01" },
    ]);
    expect(primary.id).toBe("main");
  });

  it("variazione annotata senza +5 finché fee campagna è zero", () => {
    const built = buildOrderLines(catalog, { "ci1|v1": { quantity: 2, variation: "+2 cm manica" } }, campaign);
    expect(built.pieces).toBe(2);
    expect(built.totalCents).toBe(9000);
    expect(built.lines[0].variationFeeCents).toBe(0);
    expect(built.lines[0].variation).toBe("+2 cm manica");
  });

  it("supplemento variazione trasparente solo se configurato", () => {
    const built = buildOrderLines(catalog, { "ci1|v1": { quantity: 2, variation: "+2 cm" } }, { ...campaign, variationFeeCents: 500 });
    expect(built.totalCents).toBe(10000);
    expect(built.lines[0].unitPriceCents).toBe(5000);
  });

  it("limite max per socio e quantità invalida bloccati", () => {
    expect(() => buildOrderLines(catalog, { "ci1|v1": { quantity: 3 } }, campaign)).toThrow(/Massimo 2/);
    expect(() => buildOrderLines(catalog, { "ci1|v1": { quantity: 1.5 } }, campaign)).toThrow(/Quantità non valida/);
  });

  it("totali documento escludono bozze/annullati e aggregano distributore", () => {
    const orders = [
      { id: "o1", memberId: "m1", campaignId: "c1", orderNumber: "PB-1", status: "ordinato", paymentStatus: "da_pagare", totalCents: 9000, version: 2 },
      { id: "o2", memberId: "m2", campaignId: "c1", status: "bozza", totalCents: 4500 },
      { id: "o3", memberId: "m3", campaignId: "c1", status: "annullato", totalCents: 4500 },
    ];
    const items = [
      { orderId: "o1", nameSnapshot: "Maglia", variantLabel: "M", variation: "+2 cm", quantity: 2, unitPriceCents: 4500, lineTotalCents: 9000 },
      { orderId: "o2", nameSnapshot: "Maglia", variantLabel: "M", quantity: 1, unitPriceCents: 4500, lineTotalCents: 4500 },
    ];
    expect(campaignOrderTotals(orders, items)).toMatchObject({ orders: 1, members: 1, pieces: 2, totalCents: 9000, drafts: 1, cancelled: 1 });
    const sections = buildOrderDocumentSections({ campaign, orders, items, members: [{ id: "m1", firstName: "Sara", lastName: "Demo" }] });
    expect(sections.distributore[1].rows).toHaveLength(1);
    expect(sections.soci[1].rows[0]).toMatchObject({ socio: "Sara Demo", variazione: "+2 cm", quantita: 2 });
    expect(buildDistributorExport(orders, items)).toHaveLength(1);
    expect(buildOrdersExport(orders, items, {}, [{ id: "m1", firstName: "Sara", lastName: "Demo" }], [campaign])[0]).toMatchObject({ member: "Sara Demo", variation: "+2 cm" });
  });

  it("PDF generato senza dipendenze e con totale", () => {
    const sections = buildOrderDocumentSections({
      campaign,
      orders: [{ id: "o1", memberId: "m1", status: "ordinato", totalCents: 1396500 }],
      items: [{ orderId: "o1", nameSnapshot: "Maglia", variantLabel: "M", quantity: 312, unitPriceCents: 4476, lineTotalCents: 1396500 }],
      members: [{ id: "m1", firstName: "Test", lastName: "Demo" }],
    }).riepilogo;
    const pdf = buildOrderPdf("Riepilogo", sections);
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.toString("latin1")).toContain("13.965");
  });

  it("conferma personale contiene righe totale e link", () => {
    const text = orderNotificationText({
      campaignName: campaign.name,
      actionLabel: "Ordine aggiornato",
      order: { orderNumber: "PB-1", status: "ordinato", paymentStatus: "da_pagare", totalCents: 4500, version: 2 },
      items: [{ quantity: 1, nameSnapshot: "Maglia", variantLabel: "M", variation: "+2 cm", variationFeeCents: 0, lineTotalCents: 4500 }],
      link: "/area/vestiario/c1",
    });
    expect(text.bodyMd).toContain("Maglia");
    expect(text.bodyMd).toContain("supplemento non applicato");
    expect(text.bodyMd).toContain("/area/vestiario/c1");
  });

  it("bozza non pagabile e non ritirabile", () => {
    expect(orderStage("bozza")).toBe("bozza");
    expect(pickableItems({ status: "bozza" }, [{ quantity: 1 }])).toHaveLength(0);
    expect(resolveStripePaymentTarget({ targetType: "clothing_order", order: { id: "o1", memberId: "m1", status: "bozza", totalCents: 4500 } }).ok).toBe(false);
  });

  it("documenti vestiario richiedono clothing.manage", () => {
    expect(EXPORT_LISTS.ordini.permission).toBe("clothing.manage");
    expect(EXPORT_LISTS.distributore.permission).toBe("clothing.manage");
    expect(EXPORT_LISTS["campagna-vestiario"].permission).toBe("clothing.manage");
  });
});

describe("allegati email reali", () => {
  const email = {
    to: "distributore@example.test",
    subject: "Ordini",
    text: "In allegato", html: "<p>In allegato</p>",
    fileAttachments: [{ name: "ordini.xlsx", contentBase64: "QUJD", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }],
  };
  it("Brevo", () => {
    expect(brevoEmailPayload(email, { name: "Pedale", email: "club@example.test" })).toMatchObject({
      attachment: [{ content: "QUJD", name: "ordini.xlsx" }],
    });
  });
  it("SendGrid", () => {
    expect(sendgridEmailPayload(email, { name: "Pedale", email: "club@example.test" })).toMatchObject({
      attachments: [{ content: "QUJD", filename: "ordini.xlsx", disposition: "attachment" }],
    });
  });
});

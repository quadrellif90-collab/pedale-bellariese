import { describe, expect, it } from "vitest";
import {
  buildOrderDocumentSections,
  buildOrderLines,
  buildOrderPdf,
  campaignOrderTotals,
  enrichOrderItems,
  matchedExistingOrderLines,
  memberCanEditOrder,
  ORDER_EMAIL_ATTACHMENTS,
  ORDER_SNAPSHOT_FORMATS,
  orderConfirmationChannels,
  orderNotificationText,
  primaryOrderForMember,
  staffCanEditOrder,
  unmatchedExistingOrderItems,
  validateOrderEditSafety,
} from "@/lib/order-flow";
import { brevoEmailPayload, sendgridEmailPayload } from "@/lib/email-payload";
import { buildDistributorExport, buildOrdersExport, EXPORT_LISTS } from "@/lib/exports";
import { buildXlsxWorkbook } from "@/lib/xlsx-export";
import ExcelJS from "exceljs";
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
    expect(sections.completo.map((section) => section.title)).toEqual([
      "Riepilogo",
      "Riepilogo articoli",
      "Ordini soci",
      "Distributore",
      "Variazioni",
      "Chi manca",
    ]);
    expect(sections.distributore.map((section) => section.title)).toEqual(["Riepilogo", "Riepilogo articoli", "Distributore"]);
    expect(sections.distributore[2].rows[0]).toMatchObject({ articolo: "Maglia", quantita: 2 });
    expect(JSON.stringify(sections.distributore)).not.toContain("Sara Demo");
    expect(sections.soci[1].rows[0]).toMatchObject({ socio: "Sara Demo", pezzi: 2, totale: 90 });
    expect(sections.completo[4].rows[0]).toMatchObject({ socio: "Sara Demo", articolo: "Maglia", variazione: "+2 cm" });
    expect(buildDistributorExport(orders, items)).toHaveLength(1);
    expect(buildOrdersExport(orders, items, {}, [{ id: "m1", firstName: "Sara", lastName: "Demo" }], [campaign])[0]).toMatchObject({ member: "Sara Demo", variation: "+2 cm" });
  });


  it("documento completo: nomi/tipi reali da garmentId, matrice, chi manca, allegati email=2", async () => {
    const realCatalog = [{
      campaignItem: { id: "ci-body", campaignId: "c1", garmentId: "capo-body-ufficiale", priceCents: 10000 },
      garment: { id: "capo-body-ufficiale", name: "Body Ufficiale", category: "Body", basePriceCents: 10000 },
      variants: [{ id: "capo-body-ufficiale-m", garmentId: "capo-body-ufficiale", label: "M", size: "M", active: true }],
    }];
    const sections = buildOrderDocumentSections({
      campaign,
      orders: [{ id: "o1", memberId: "m1", campaignId: "c1", orderNumber: "PB-1", status: "ordinato", paymentStatus: "da_pagare", totalCents: 20000 }],
      items: [{ orderId: "o1", garmentId: "capo-body-ufficiale", variantId: "capo-body-ufficiale-m", size: "M", quantity: 2, variation: "+2 cm busto", unitPriceCents: 10000 }],
      members: [
        { id: "m1", firstName: "Sara", lastName: "Demo", status: "attivo", email: "sara@example.test" },
        { id: "m2", firstName: "Luca", lastName: "Demo", status: "attivo", email: "luca@example.test" },
      ],
      catalog: realCatalog,
    });
    const serialized = JSON.stringify(sections.completo);
    expect(serialized).toContain("Body Ufficiale");
    expect(serialized).toContain("Body");
    expect(serialized).not.toContain('"Capo"');
    expect(sections.completo[2].columns.map((column) => column.header)).toContain("Body Ufficiale (Body)");
    expect(sections.completo[2].rows[0]).toMatchObject({ socio: "Sara Demo", pezzi: 2, totale: 200 });
    expect(sections.completo[5].rows[0]).toMatchObject({ socio: "Luca Demo", stato: "Nessun ordine" });
    expect(ORDER_EMAIL_ATTACHMENTS).toEqual([
      { kind: "completo", format: "xlsx" },
      { kind: "completo", format: "pdf" },
    ]);
    expect(ORDER_SNAPSHOT_FORMATS).toEqual(["xlsx", "pdf"]);
    expect(ORDER_SNAPSHOT_FORMATS).not.toContain("csv");

    const buffer = await buildXlsxWorkbook(sections.completo.map((section) => ({
      name: section.title,
      columns: section.columns,
      rows: section.rows,
    })));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    expect(wb.worksheets.map((sheet) => sheet.name)).toEqual([
      "Riepilogo",
      "Riepilogo articoli",
      "Ordini soci",
      "Distributore",
      "Variazioni",
      "Chi manca",
    ]);
    const distributor = wb.getWorksheet("Distributore")!;
    expect(distributor.getRow(2).getCell(1).value).toBe("Body Ufficiale");
    expect(distributor.getRow(2).getCell(2).value).toBe("Body");
    expect(distributor.autoFilter).toBeTruthy();
    expect(distributor.pageSetup.orientation).toBe("landscape");
    expect((distributor.getRow(3).getCell(7).value as any).formula).toContain("SUM");
    const pdf = buildOrderPdf("Ordini vestiario completi", sections.completo);
    expect(pdf.toString("latin1")).toContain("Body Ufficiale");
    expect(pdf.toString("latin1")).toContain("ORDINI VALIDI");
    expect(pdf.toString("latin1")).toContain("Ordini soci");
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


  it("impaginazione documenti: PDF dettaglio leggibile, Excel stampa non schiacciata", async () => {
    const longVariation = "+2 cm manica e modello Aragon, controllare cuciture e lunghezza finale prima della spedizione";
    const longNote = "Nota lunga da non troncare: consegna insieme al secondo ordine e controllo taglie prima della spedizione al distributore";
    const wideCatalog = Array.from({ length: 34 }, (_, index) => ({
      campaignItem: { id: `ci-wide-${index}`, campaignId: "c1", garmentId: `g-wide-${index}`, priceCents: 4500 },
      garment: { id: `g-wide-${index}`, name: `Articolo Tecnico Molto Lungo ${index + 1}`, category: "Tipo tecnico", basePriceCents: 4500 },
      variants: [{ id: `g-wide-${index}-m`, garmentId: `g-wide-${index}`, label: "M", size: "M", active: true }],
    }));
    const wideOrders = Array.from({ length: 12 }, (_, index) => ({
      id: `wide-o-${index}`,
      memberId: `wide-m-${index}`,
      orderNumber: `PB-2027-${String(index + 1).padStart(4, "0")}`,
      status: "ordinato",
      paymentStatus: "da_pagare",
      totalCents: 22500,
      notes: longNote,
    }));
    const wideItems = wideOrders.flatMap((order, orderIndex) => Array.from({ length: 5 }, (_, itemIndex) => {
      const garmentIndex = (orderIndex + itemIndex * 7) % 34;
      return {
        orderId: order.id,
        garmentId: `g-wide-${garmentIndex}`,
        variantId: `g-wide-${garmentIndex}-m`,
        size: "M",
        quantity: 1,
        variation: itemIndex === 0 ? longVariation : "",
        unitPriceCents: 4500,
        lineTotalCents: 4500,
      };
    }));
    const sections = buildOrderDocumentSections({
      campaign,
      orders: wideOrders,
      items: wideItems,
      members: wideOrders.map((order, index) => ({
        id: order.memberId,
        firstName: `NomeLungo${index}`,
        lastName: `CognomeMoltoLungo${index}`,
        status: "attivo",
        email: `socio${index}@example.test`,
      })),
      catalog: wideCatalog,
    }).completo;
    const matrix = sections.find((section) => section.title === "Ordini soci")!;
    expect(matrix.columns.length).toBeGreaterThan(40);
    expect(matrix.pdfColumns).toHaveLength(7);
    expect(matrix.pdfTitle).toContain("dettaglio leggibile");
    expect(JSON.stringify(matrix.pdfRows)).toContain(longVariation);
    expect(JSON.stringify(matrix.pdfRows)).toContain(longNote);
    expect(JSON.stringify(matrix.rows)).toContain("M ×1 *");
    expect(JSON.stringify(matrix.rows)).not.toContain(longVariation);

    const pdfText = buildOrderPdf("Ordini vestiario completi", sections).toString("latin1");
    expect(pdfText).toContain("Ordini soci - dettaglio leggibile");
    expect(pdfText).toContain("TOTALE ORDINE");
    expect(pdfText).toContain("controllare cuciture");
    expect(pdfText).toContain("spedizione al");
    expect(pdfText).not.toContain("Articolo Tecnico Molto Lungo 34 (Tipo tecnico) Articolo");

    const buffer = await buildXlsxWorkbook(sections.map((section) => ({
      name: section.title,
      columns: section.columns,
      rows: section.rows,
    })));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const matrixSheet = wb.getWorksheet("Ordini soci")!;
    expect(matrixSheet.pageSetup.fitToWidth).toBeGreaterThan(1);
    expect(matrixSheet.pageSetup.printTitlesRow).toBe("1:1");
    expect(matrixSheet.pageSetup.printTitlesColumn).toBe("A:B");
    expect(matrixSheet.pageSetup.printArea).toContain("AO");
    expect(String(matrixSheet.autoFilter)).toContain(`AO${matrix.rows.length}`);
    expect(matrixSheet.getRow(2).height).toBeGreaterThan(21);
    expect(wb.getWorksheet("Distributore")!.pageSetup.fitToWidth).toBe(1);
    expect(wb.getWorksheet("Variazioni")!.pageSetup.fitToWidth).toBe(1);
    const summarySheet = wb.getWorksheet("Riepilogo")!;
    const totalRow = summarySheet.getRows(1, summarySheet.rowCount)!.find((row) => row.getCell(1).value === "Totale")!;
    expect(totalRow.getCell(2).numFmt).toContain("€");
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


  it("regressione produzione: precompila righe storiche senza campaignItemId", () => {
    const historicalCatalog = [{
      campaignItem: { id: "ci-maglia", campaignId: "c1", garmentId: "capo-maglia", priceCents: 4500 },
      garment: { id: "capo-maglia", name: "Maglia", basePriceCents: 4500 },
      variants: [
        { id: "capo-maglia-m", garmentId: "capo-maglia", label: "M", size: "M", active: true },
        { id: "capo-maglia-l", garmentId: "capo-maglia", label: "L", size: "L", active: true },
      ],
    }];
    const historicalItems = [
      { id: "h1", orderId: "o1", garmentId: "capo-maglia", variantId: "capo-maglia-m", size: "M + 2cm manica", quantity: 2, variation: "+2cm manica", unitPriceCents: 4500 },
      { id: "h2", orderId: "o1", garmentId: "capo-maglia", variantId: "", size: "L modello Aragon", quantity: 1, variation: "modello Aragon", unitPriceCents: 4500 },
    ];
    const matched = matchedExistingOrderLines(historicalCatalog, historicalItems);
    expect(matched.get("ci-maglia|capo-maglia-m")).toMatchObject({ quantity: 2, variation: "+2cm manica" });
    expect(matched.get("ci-maglia|capo-maglia-l")).toMatchObject({ quantity: 1, variation: "modello Aragon" });
    expect(unmatchedExistingOrderItems(historicalCatalog, historicalItems)).toHaveLength(0);
    expect(enrichOrderItems(historicalItems, historicalCatalog)[0]).toMatchObject({
      nameSnapshot: "Maglia",
      variantLabel: "M",
      lineTotalCents: 9000,
    });
  });

  it("staff: diff obbligatorio e azzeramento solo con motivo e conferma esplicita", () => {
    const existingItems = [{ quantity: 2 }];
    expect(() => validateOrderEditSafety({ actorKind: "staff", existingItems, newPieces: 2 })).toThrow(/differenze/);
    expect(() => validateOrderEditSafety({ actorKind: "staff", existingItems, newPieces: 0, confirmDiff: true })).toThrow(/Azzeramento bloccato/);
    expect(() => validateOrderEditSafety({
      actorKind: "staff",
      existingItems,
      newPieces: 0,
      confirmDiff: true,
      confirmZero: true,
      reason: "socio ha rinunciato",
    })).not.toThrow();
    expect(() => validateOrderEditSafety({ actorKind: "socio", existingItems, newPieces: 0 })).toThrow(/Azzeramento bloccato/);
  });

  it("anteprima conferma: canali solo secondo collegamenti reali", () => {
    const channels = orderConfirmationChannels({
      member: { userId: "u1", email: "socio@example.test" },
      telegramLinked: true,
      pushActive: false,
    });
    expect(channels.map((channel) => [channel.key, channel.available])).toEqual([
      ["inapp", true],
      ["email", true],
      ["telegram", true],
      ["push", false],
    ]);
    expect(orderConfirmationChannels({ member: { email: "" } }).every((channel) => !channel.available)).toBe(true);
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

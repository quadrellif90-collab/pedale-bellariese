/**
 * Flusso ordini vestiario: funzioni pure condivise da area socio, gestione,
 * export, snapshot e notifiche. Nessun accesso a database o storage.
 *
 * Regole chiave:
 * - un ordine principale per socio/campagna, modificabile finché la campagna
 *   è aperta e l'ordine non è avanzato (pronto/consegnato/annullato);
 * - gli ordini storici multipli/secondi ordini restano leggibili: il socio
 *   modifica solo il principale, lo staff può correggere il singolo ordine;
 * - la variazione testuale è per riga; il supplemento è configurabile sulla
 *   campagna (`variationFeeCents`, predefinito 0: gli storici non cambiano).
 */
import { campaignEffectiveStatus, orderStage, orderStatusLabel, paymentStatusLabel } from "./domain";
import { euro, formatDateTime, fullName } from "./utils";

export type OrderSaveMode = "bozza" | "inviato";
export type OrderActorKind = "socio" | "staff";

export type OrderCatalogEntry = {
  campaignItem: any;
  garment: any;
  variants: any[];
};

export type OrderLineInput = {
  quantity?: any;
  variation?: any;
};

export type BuiltOrderLine = {
  campaignItemId: string;
  garmentId: string;
  variantId: string;
  nameSnapshot: string;
  variantLabel: string;
  size: string;
  baseUnitPriceCents: number;
  variation: string;
  variationFeeCents: number;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
  deliveredQty: number;
};

export function orderLineKey(campaignItemId: any, variantId: any): string {
  return `${String(campaignItemId || "")}|${String(variantId || "")}`;
}

export function variationFeeCents(campaign: any): number {
  const value = Number(campaign?.variationFeeCents || 0);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
}

export function orderIsDraft(order: any): boolean {
  return String(order?.status || "").trim().toLowerCase() === "bozza";
}

export function orderEditableStage(order: any): boolean {
  return orderIsDraft(order) || orderStage(order?.status) === "ordinato";
}

/** Il socio può modificare solo a campagna aperta e ordine non avanzato. */
export function memberCanEditOrder(campaign: any, order: any, member: any, now?: string): { ok: boolean; reason: string } {
  if (!member || member.status !== "attivo") return { ok: false, reason: "La tua iscrizione non è ancora attiva: contatta la segreteria." };
  if (!campaign) return { ok: false, reason: "Campagna ordini non trovata." };
  if (campaignEffectiveStatus(campaign, now) !== "open") return { ok: false, reason: "La campagna ordini non è aperta: l'ordine non è più modificabile." };
  if (order && !orderEditableStage(order)) return { ok: false, reason: "L'ordine è già in preparazione/consegnato o annullato: contatta la segreteria." };
  return { ok: true, reason: "" };
}

/** Lo staff corregge anche dopo chiusura, ma non ordini consegnati/annullati. */
export function staffCanEditOrder(order: any): { ok: boolean; reason: string } {
  if (!order) return { ok: true, reason: "" };
  const stage = orderStage(order.status);
  if (stage === "consegnato") return { ok: false, reason: "Ordine già consegnato: non è più correggibile." };
  if (stage === "annullato") return { ok: false, reason: "Ordine annullato: crea un nuovo ordine se serve." };
  return { ok: true, reason: "" };
}

function orderSortStamp(order: any): string {
  return String(order?.updatedAt || order?.submittedAt || order?.createdAt || "");
}

/**
 * Ordine principale del socio nella campagna: preferisce bozza/ordinato più
 * recente; se esistono solo ordini avanzati restituisce il più recente in
 * sola lettura. Gli altri restano storici/secondi ordini.
 */
export function primaryOrderForMember(orders: any[]): any | null {
  const rows = [...(orders || [])].filter(Boolean).sort((a, b) => orderSortStamp(b).localeCompare(orderSortStamp(a)));
  return rows.find((o) => orderEditableStage(o)) || rows.find((o) => orderStage(o.status) !== "annullato") || rows[0] || null;
}

export function unitPriceFor(campaignItem: any, garment: any, variant: any): number {
  const variantPrice = Number(variant?.priceCents || 0);
  if (variantPrice > 0) return Math.round(variantPrice);
  const campaignPrice = Number(campaignItem?.priceCents || 0);
  if (campaignPrice > 0) return Math.round(campaignPrice);
  return Math.max(0, Math.round(Number(garment?.basePriceCents || 0)));
}

/**
 * Costruisce le righe dai valori del form (`qty_<ci>_<variant>` e
 * `variation_<ci>_<variant>` letti dal chiamante in `inputs`).
 * Valida quantità intere e limite per socio; una variazione senza quantità
 * viene ignorata. Il supplemento variazione si applica per pezzo solo se la
 * campagna lo configura (>0).
 */
export function buildOrderLines(
  catalog: OrderCatalogEntry[],
  inputs: Record<string, OrderLineInput>,
  campaign: any,
  existingItems: any[] = [],
): { lines: BuiltOrderLine[]; totalCents: number; pieces: number } {
  const fee = variationFeeCents(campaign);
  const deliveredByKey = new Map<string, number>();
  for (const item of existingItems || []) {
    deliveredByKey.set(orderLineKey(item.campaignItemId, item.variantId), Number(item.deliveredQty || 0));
  }
  const lines: BuiltOrderLine[] = [];
  let totalCents = 0;
  let pieces = 0;
  for (const { campaignItem: ci, garment, variants } of catalog || []) {
    if (!ci || !garment || ci.active === false) continue;
    for (const variant of variants || []) {
      if (!variant || variant.active === false) continue;
      const input = inputs[orderLineKey(ci.id, variant.id)] || {};
      const rawQty = input.quantity;
      const qty = rawQty === undefined || rawQty === null || rawQty === "" ? 0 : Number(rawQty);
      if (!Number.isFinite(qty) || Math.floor(qty) !== qty || qty < 0 || qty > 99) {
        throw new Error(`Quantità non valida per ${garment.name || "capo"} (${variant.label || variant.size || ""}).`);
      }
      if (qty === 0) continue;
      const max = Number(ci.maxPerMember || 0);
      if (max > 0 && qty > max) {
        throw new Error(`Massimo ${max} pezzi per ${garment.name || "capo"} (${variant.label || variant.size || ""}).`);
      }
      const variation = String(input.variation || "").trim().slice(0, 240);
      const base = unitPriceFor(ci, garment, variant);
      const lineFee = variation ? fee : 0;
      const unit = base + lineFee;
      const line: BuiltOrderLine = {
        campaignItemId: String(ci.id),
        garmentId: String(garment.id),
        variantId: String(variant.id),
        nameSnapshot: String(garment.name || "Capo"),
        variantLabel: String(variant.label || [variant.size, variant.color].filter(Boolean).join(" · ")),
        size: String(variant.size || variant.label || ""),
        baseUnitPriceCents: base,
        variation,
        variationFeeCents: lineFee,
        unitPriceCents: unit,
        quantity: qty,
        lineTotalCents: unit * qty,
        deliveredQty: Math.min(qty, Math.max(0, deliveredByKey.get(orderLineKey(ci.id, variant.id)) || 0)),
      };
      lines.push(line);
      totalCents += line.lineTotalCents;
      pieces += qty;
    }
  }
  return { lines, totalCents, pieces };
}

export function orderPieces(items: any[]): number {
  return (items || []).reduce((sum, item) => sum + Math.max(0, Number(item?.quantity || 0)), 0);
}

export function orderLinesTotal(items: any[]): number {
  return (items || []).reduce((sum, item) => {
    const stored = Number(item?.lineTotalCents);
    if (Number.isFinite(stored)) return sum + stored;
    return sum + Number(item?.quantity || 0) * Number(item?.unitPriceCents || 0);
  }, 0);
}

export function orderVersionSnapshot(order: any, items: any[]): Record<string, any> {
  return {
    status: String(order?.status || ""),
    paymentStatus: String(order?.paymentStatus || ""),
    totalCents: Number(order?.totalCents || 0),
    pieces: orderPieces(items),
    notes: String(order?.notes || ""),
    lines: [...(items || [])]
      .map((item) => ({
        campaignItemId: String(item.campaignItemId || ""),
        garmentId: String(item.garmentId || ""),
        variantId: String(item.variantId || ""),
        nameSnapshot: String(item.nameSnapshot || ""),
        variantLabel: String(item.variantLabel || item.size || ""),
        quantity: Number(item.quantity || 0),
        baseUnitPriceCents: Number(item.baseUnitPriceCents ?? item.unitPriceCents ?? 0),
        variation: String(item.variation || ""),
        variationFeeCents: Number(item.variationFeeCents || 0),
        unitPriceCents: Number(item.unitPriceCents || 0),
        lineTotalCents: Number(item.lineTotalCents || 0),
      }))
      .sort((a, b) => `${a.nameSnapshot}|${a.variantLabel}`.localeCompare(`${b.nameSnapshot}|${b.variantLabel}`)),
  };
}

export function orderChangeSummary(before: any, after: any): string {
  if (!before) return `Ordine creato: ${after?.pieces || 0} pezzi, totale ${euro(after?.totalCents || 0)}`;
  const parts: string[] = [];
  if (before.status !== after.status) parts.push(`stato ${orderStatusLabel(before.status)} → ${orderStatusLabel(after.status)}`);
  if (Number(before.pieces || 0) !== Number(after.pieces || 0)) parts.push(`pezzi ${before.pieces || 0} → ${after.pieces || 0}`);
  if (Number(before.totalCents || 0) !== Number(after.totalCents || 0)) parts.push(`totale ${euro(before.totalCents || 0)} → ${euro(after.totalCents || 0)}`);
  const beforeLines = JSON.stringify(before.lines || []);
  const afterLines = JSON.stringify(after.lines || []);
  if (beforeLines !== afterLines && !parts.some((p) => p.startsWith("pezzi"))) parts.push("righe/taglie/variazioni aggiornate");
  if (String(before.notes || "") !== String(after.notes || "")) parts.push("note aggiornate");
  return parts.length ? parts.join("; ") : "Salvataggio senza variazioni";
}

export function orderSummaryLines(items: any[]): string[] {
  return [...(items || [])]
    .sort((a, b) => `${a.nameSnapshot || ""}|${a.variantLabel || ""}`.localeCompare(`${b.nameSnapshot || ""}|${b.variantLabel || ""}`))
    .map((item) => {
      const variation = String(item.variation || "").trim();
      const fee = Number(item.variationFeeCents || 0);
      return `${Number(item.quantity || 0)} × ${item.nameSnapshot || "Capo"}${item.variantLabel ? ` · ${item.variantLabel}` : ""}${variation ? ` · variazione: ${variation}${fee ? ` (+${euro(fee)}/pz)` : " (supplemento non applicato)"}` : ""} — ${euro(item.lineTotalCents)}`;
    });
}

export function orderNotificationText(input: {
  campaignName?: string;
  order: any;
  items: any[];
  actionLabel: string;
  link: string;
}): { title: string; bodyMd: string } {
  const order = input.order || {};
  const title = `${input.actionLabel} · ${order.orderNumber || "Ordine vestiario"}`;
  const lines = orderSummaryLines(input.items);
  const bodyMd = [
    `Campagna: **${input.campaignName || "Vestiario"}**`,
    `Stato: **${orderStatusLabel(order.status)}** · Pagamento: **${paymentStatusLabel(order.paymentStatus)}** · Versione: **${Number(order.version || 1)}**`,
    "",
    ...(lines.length ? lines.map((line) => `- ${line}`) : ["- Nessun capo selezionato"]),
    "",
    `**Totale: ${euro(order.totalCents)}** (${orderPieces(input.items)} pezzi)`,
    order.notes ? `Note: ${order.notes}` : "",
    "",
    `[Apri il tuo ordine](${input.link})`,
  ].filter(Boolean).join("\n");
  return { title, bodyMd };
}

export type OrderDocumentKind = "riepilogo" | "distributore" | "soci";

export const ORDER_DOCUMENT_LABELS: Record<OrderDocumentKind, string> = {
  riepilogo: "Riepilogo completo campagna",
  distributore: "Ordine distributore articolo/taglia",
  soci: "Ordini per socio",
};

function activeOrders(orders: any[]): any[] {
  return (orders || []).filter((order) => order && orderStage(order.status) !== "annullato" && !orderIsDraft(order));
}

export function campaignOrderTotals(orders: any[], items: any[]): { orders: number; members: number; pieces: number; totalCents: number; drafts: number; cancelled: number } {
  const valid = activeOrders(orders);
  const validIds = new Set(valid.map((o) => o.id));
  const validItems = (items || []).filter((item) => validIds.has(item.orderId));
  return {
    orders: valid.length,
    members: new Set(valid.map((o) => o.memberId).filter(Boolean)).size,
    pieces: orderPieces(validItems),
    totalCents: valid.reduce((sum, o) => sum + Number(o.totalCents || 0), 0),
    drafts: (orders || []).filter(orderIsDraft).length,
    cancelled: (orders || []).filter((o) => orderStage(o.status) === "annullato").length,
  };
}

export type OrderDocumentSection = {
  title: string;
  columns: Array<{ header: string; key: string; width?: number; money?: boolean }>;
  rows: Array<Record<string, string | number>>;
};

/** Sezioni documento generate dai dati correnti: riepilogo, distributore, soci. */
export function buildOrderDocumentSections(input: {
  campaign: any;
  orders: any[];
  items: any[];
  members: any[];
  generatedAt?: string;
}): Record<OrderDocumentKind, OrderDocumentSection[]> {
  const campaign = input.campaign || {};
  const membersById = new Map((input.members || []).map((m) => [m.id, m]));
  const valid = activeOrders(input.orders);
  const validIds = new Set(valid.map((o) => o.id));
  const items = (input.items || []).filter((item) => validIds.has(item.orderId));
  const totals = campaignOrderTotals(input.orders, input.items);
  const generatedAt = input.generatedAt || new Date().toISOString();

  const summaryRows: Array<Record<string, string | number>> = [
    { voce: "Campagna", valore: String(campaign.name || "Vestiario") },
    { voce: "Generato il", valore: formatDateTime(generatedAt) },
    { voce: "Stato campagna", valore: campaignEffectiveStatus(campaign) },
    { voce: "Ordini validi", valore: totals.orders },
    { voce: "Soci con ordine", valore: totals.members },
    { voce: "Pezzi", valore: totals.pieces },
    { voce: "Totale", valore: totals.totalCents / 100 },
    { voce: "Bozze escluse", valore: totals.drafts },
    { voce: "Annullati esclusi", valore: totals.cancelled },
    { voce: "Supplemento variazione configurato", valore: variationFeeCents(campaign) / 100 },
  ];

  const distributor = new Map<string, Record<string, string | number>>();
  for (const item of items) {
    const variation = String(item.variation || "").trim();
    const key = [item.nameSnapshot || "", item.variantLabel || item.size || "", variation, item.unitPriceCents || 0].join("|");
    const row = distributor.get(key) || {
      articolo: String(item.nameSnapshot || "Capo"),
      taglia: String(item.variantLabel || item.size || ""),
      variazione: variation,
      quantita: 0,
      prezzoUnitario: Number(item.unitPriceCents || 0) / 100,
      totale: 0,
    };
    row.quantita = Number(row.quantita) + Number(item.quantity || 0);
    row.totale = Number(row.totale) + Number(item.lineTotalCents || 0) / 100;
    distributor.set(key, row);
  }
  const distributorRows = [...distributor.values()].sort((a, b) =>
    `${a.articolo}|${a.taglia}|${a.variazione}`.localeCompare(`${b.articolo}|${b.taglia}|${b.variazione}`),
  );

  const itemsByOrder = new Map<string, any[]>();
  for (const item of items) {
    const list = itemsByOrder.get(item.orderId) || [];
    list.push(item);
    itemsByOrder.set(item.orderId, list);
  }
  const memberRows: Array<Record<string, string | number>> = [];
  const sortedOrders = [...valid].sort((a, b) =>
    fullName(membersById.get(a.memberId)).localeCompare(fullName(membersById.get(b.memberId))) ||
    String(a.orderNumber || "").localeCompare(String(b.orderNumber || "")),
  );
  for (const order of sortedOrders) {
    const member = membersById.get(order.memberId);
    for (const item of itemsByOrder.get(order.id) || []) {
      memberRows.push({
        socio: member ? fullName(member) : "Socio non trovato",
        ordine: String(order.orderNumber || order.id || ""),
        articolo: String(item.nameSnapshot || "Capo"),
        taglia: String(item.variantLabel || item.size || ""),
        variazione: String(item.variation || ""),
        quantita: Number(item.quantity || 0),
        prezzoUnitario: Number(item.unitPriceCents || 0) / 100,
        totale: Number(item.lineTotalCents || 0) / 100,
        stato: orderStatusLabel(order.status),
        pagamento: paymentStatusLabel(order.paymentStatus),
        versione: Number(order.version || 1),
        note: String(order.notes || ""),
      });
    }
  }

  const summarySection: OrderDocumentSection = {
    title: "Riepilogo",
    columns: [
      { header: "Voce", key: "voce", width: 38 },
      { header: "Valore", key: "valore", width: 30 },
    ],
    rows: summaryRows,
  };
  const distributorSection: OrderDocumentSection = {
    title: "Distributore",
    columns: [
      { header: "Articolo", key: "articolo", width: 36 },
      { header: "Taglia/Variante", key: "taglia", width: 18 },
      { header: "Variazione", key: "variazione", width: 28 },
      { header: "Quantità", key: "quantita", width: 12 },
      { header: "Prezzo unitario", key: "prezzoUnitario", width: 16, money: true },
      { header: "Totale", key: "totale", width: 14, money: true },
    ],
    rows: distributorRows,
  };
  const memberSection: OrderDocumentSection = {
    title: "Ordini per socio",
    columns: [
      { header: "Socio", key: "socio", width: 28 },
      { header: "Ordine", key: "ordine", width: 16 },
      { header: "Articolo", key: "articolo", width: 34 },
      { header: "Taglia/Variante", key: "taglia", width: 18 },
      { header: "Variazione", key: "variazione", width: 28 },
      { header: "Quantità", key: "quantita", width: 12 },
      { header: "Prezzo unitario", key: "prezzoUnitario", width: 16, money: true },
      { header: "Totale", key: "totale", width: 14, money: true },
      { header: "Stato", key: "stato", width: 16 },
      { header: "Pagamento", key: "pagamento", width: 16 },
      { header: "Versione", key: "versione", width: 10 },
      { header: "Note", key: "note", width: 30 },
    ],
    rows: memberRows,
  };
  return {
    riepilogo: [summarySection, distributorSection, memberSection],
    distributore: [summarySection, distributorSection],
    soci: [summarySection, memberSection],
  };
}

function pdfEscape(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, "?")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapPdfLine(line: string, max = 112): string[] {
  const words = String(line || "").split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const out: string[] = [];
  let current = "";
  for (const word of words) {
    if (current && `${current} ${word}`.length > max) {
      out.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) out.push(current);
  return out;
}

/** PDF testuale multipagina senza dipendenze aggiuntive (font Helvetica). */
export function buildOrderPdf(title: string, sections: OrderDocumentSection[]): Buffer {
  const lines: Array<{ text: string; size: number; gap: number }> = [
    { text: title, size: 18, gap: 26 },
    { text: "Pedale Bellariese - documento generato dai dati correnti", size: 10, gap: 22 },
  ];
  for (const section of sections || []) {
    lines.push({ text: section.title, size: 14, gap: 22 });
    lines.push({ text: section.columns.map((c) => c.header).join(" | "), size: 8, gap: 13 });
    for (const row of section.rows) {
      const text = section.columns.map((column) => {
        const value = row[column.key];
        if (typeof value === "number" && column.money) return euro(Math.round(value * 100));
        return String(value ?? "");
      }).join(" | ");
      for (const wrapped of wrapPdfLine(text)) lines.push({ text: wrapped, size: 8, gap: 12 });
    }
    if (!section.rows.length) lines.push({ text: "Nessuna riga.", size: 9, gap: 14 });
    lines.push({ text: "", size: 9, gap: 12 });
  }

  const pages: string[][] = [];
  let page: string[] = [];
  let y = 800;
  for (const line of lines) {
    if (y - line.gap < 42) {
      pages.push(page);
      page = [];
      y = 800;
    }
    y -= line.gap;
    if (line.text) page.push(`BT /F1 ${line.size} Tf 42 ${y} Td (${pdfEscape(line.text)}) Tj ET`);
  }
  pages.push(page);

  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };
  const fontId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const pageIds: number[] = [];
  for (const contentLines of pages) {
    const stream = contentLines.join("\n");
    const contentId = add(`<< /Length ${Buffer.byteLength(stream, "ascii")} >>\nstream\n${stream}\nendstream`);
    const pageId = add(`<< /Type /Page /Parent PAGES_ID 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    pageIds.push(pageId);
  }
  const pagesId = add(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`);
  for (const pageId of pageIds) objects[pageId - 1] = objects[pageId - 1].replace("PAGES_ID", String(pagesId));
  const catalogId = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(pdf, "ascii"));
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf, "ascii");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "ascii");
}

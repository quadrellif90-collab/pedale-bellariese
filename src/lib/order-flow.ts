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
  for (const [key, line] of matchedExistingOrderLines(catalog, existingItems)) {
    deliveredByKey.set(key, line.deliveredQty);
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
        nameSnapshot: String(garment.name || `Articolo ${garment.id || ""}`.trim()),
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


export type ExistingOrderLine = {
  quantity: number;
  variation: string;
  deliveredQty: number;
  sourceItems: any[];
};

function normalizeOrderSize(value: any): string {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Taglia base da righe storiche tipo "M + 2cm manica" / "L modello Aragon". */
export function historicalBaseSize(value: any): string {
  const text = normalizeOrderSize(value);
  const match = text.match(/^(2XS|XXS|XS|S-M|L-XL|S|M|L|XL|2XL|XXL|3XL|XXXL)(?:\b|\s|\+|-)/);
  if (match) return match[1] === "2XS" ? "XXS" : match[1] === "2XL" ? "XXL" : match[1] === "3XL" ? "XXXL" : match[1];
  return text;
}

function existingLineScore(campaignItem: any, garment: any, variant: any, item: any): number {
  if (!item || Number(item.quantity || 0) <= 0) return -1;
  const sameCampaignItem = item.campaignItemId && String(item.campaignItemId) === String(campaignItem?.id || "");
  const sameGarment = item.garmentId && String(item.garmentId) === String(garment?.id || campaignItem?.garmentId || "");
  const sameVariant = item.variantId && String(item.variantId) === String(variant?.id || "");
  if (sameCampaignItem && sameVariant) return 100;
  if (sameGarment && sameVariant) return 90;
  if (!sameGarment && !sameCampaignItem) return -1;
  const variantSizes = [variant?.label, variant?.size].map(normalizeOrderSize).filter(Boolean);
  const itemSizes = [item.variantLabel, item.size].map(normalizeOrderSize).filter(Boolean);
  if (itemSizes.some((size) => variantSizes.includes(size))) return 80;
  const itemBaseSizes = itemSizes.map(historicalBaseSize);
  const variantBaseSizes = variantSizes.map(historicalBaseSize);
  if (itemBaseSizes.some((size) => variantBaseSizes.includes(size))) return 70;
  return -1;
}

/**
 * Precompilazione robusta anche per ordini storici/importati senza
 * campaignItemId/nameSnapshot/variantLabel: aggancia per capo+variante,
 * poi per capo+taglia base. Ogni riga esistente viene assegnata una sola
 * volta alla variante con punteggio migliore.
 */
export function matchedExistingOrderLines(
  catalog: OrderCatalogEntry[],
  existingItems: any[] = [],
): Map<string, ExistingOrderLine> {
  const candidates: Array<{ score: number; key: string; item: any }> = [];
  for (const { campaignItem, garment, variants } of catalog || []) {
    for (const variant of variants || []) {
      for (const item of existingItems || []) {
        const score = existingLineScore(campaignItem, garment, variant, item);
        if (score >= 0) candidates.push({ score, key: orderLineKey(campaignItem.id, variant.id), item });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const assigned = new Set<any>();
  const result = new Map<string, ExistingOrderLine>();
  for (const candidate of candidates) {
    if (assigned.has(candidate.item)) continue;
    assigned.add(candidate.item);
    const current = result.get(candidate.key) || { quantity: 0, variation: "", deliveredQty: 0, sourceItems: [] };
    current.quantity += Math.max(0, Number(candidate.item.quantity || 0));
    current.deliveredQty += Math.max(0, Number(candidate.item.deliveredQty || 0));
    const variation = String(candidate.item.variation || "").trim();
    if (variation && !current.variation.split(" · ").includes(variation)) {
      current.variation = [current.variation, variation].filter(Boolean).join(" · ").slice(0, 240);
    }
    current.sourceItems.push(candidate.item);
    result.set(candidate.key, current);
  }
  return result;
}

export function unmatchedExistingOrderItems(catalog: OrderCatalogEntry[], existingItems: any[] = []): any[] {
  const matched = new Set<any>();
  for (const line of matchedExistingOrderLines(catalog, existingItems).values()) {
    for (const item of line.sourceItems) matched.add(item);
  }
  return (existingItems || []).filter((item) => Number(item?.quantity || 0) > 0 && !matched.has(item));
}

/** Arricchisce righe storiche con nome/taglia/totale per anteprima e conferma. */
export function enrichOrderItems(items: any[], catalog: OrderCatalogEntry[] = []): any[] {
  const byGarmentVariant = new Map<string, { garment: any; variant: any }>();
  const byGarment = new Map<string, any>();
  for (const { garment, variants } of catalog || []) {
    if (garment?.id) byGarment.set(String(garment.id), garment);
    for (const variant of variants || []) {
      byGarmentVariant.set(`${garment?.id || ""}|${variant?.id || ""}`, { garment, variant });
    }
  }
  return (items || []).map((item) => {
    const found = byGarmentVariant.get(`${item.garmentId || ""}|${item.variantId || ""}`);
    const garment = found?.garment || byGarment.get(String(item.garmentId || ""));
    const variant = found?.variant;
    const quantity = Math.max(0, Number(item.quantity || 0));
    const unitPriceCents = Math.max(0, Number(item.unitPriceCents || 0));
    return {
      ...item,
      nameSnapshot: item.nameSnapshot && item.nameSnapshot !== "Capo" ? item.nameSnapshot : garment?.name || `Articolo ${item.garmentId || ""}`.trim(),
      categorySnapshot: item.categorySnapshot || garment?.category || "",
      variantLabel: item.variantLabel || variant?.label || variant?.size || item.size || "",
      size: item.size || variant?.size || variant?.label || "",
      lineTotalCents: Number.isFinite(Number(item.lineTotalCents)) && Number(item.lineTotalCents) > 0
        ? Number(item.lineTotalCents)
        : quantity * unitPriceCents,
    };
  });
}

export function validateOrderEditSafety(input: {
  actorKind: OrderActorKind;
  existingItems?: any[];
  newPieces: number;
  reason?: string;
  confirmDiff?: boolean;
  confirmZero?: boolean;
}): void {
  const existingPieces = orderPieces(input.existingItems || []);
  if (!existingPieces) return;
  if (input.actorKind === "staff" && !input.confirmDiff) {
    throw new Error("Controlla le differenze rispetto all'ordine esistente e conferma prima di salvare la correzione.");
  }
  if (Number(input.newPieces || 0) <= 0) {
    const reason = String(input.reason || "").trim();
    if (reason.length < 8 || !input.confirmZero) {
      throw new Error("Azzeramento bloccato: per salvare un ordine vuoto indica un motivo esplicito e conferma l'azzeramento. Per annullare usa «Annulla ordine con motivo».");
    }
  }
}

export function orderConfirmationChannels(input: {
  member: any;
  telegramLinked?: boolean;
  pushActive?: boolean;
}): Array<{ key: string; label: string; available: boolean; detail: string }> {
  const member = input.member || {};
  return [
    { key: "inapp", label: "In-app", available: Boolean(member.userId), detail: member.userId ? "account socio collegato" : "account socio non collegato" },
    { key: "email", label: "Email", available: Boolean(String(member.email || "").includes("@")), detail: member.email || "email mancante" },
    { key: "telegram", label: "Telegram", available: Boolean(input.telegramLinked), detail: input.telegramLinked ? "bot collegato" : "bot non collegato" },
    { key: "push", label: "Push", available: Boolean(input.pushActive), detail: input.pushActive ? "notifiche attive" : "notifiche non attive" },
  ];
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
      return `${Number(item.quantity || 0)} × ${item.nameSnapshot && item.nameSnapshot !== "Capo" ? item.nameSnapshot : `Articolo ${item.garmentId || ""}`.trim()}${item.variantLabel ? ` · ${item.variantLabel}` : ""}${variation ? ` · variazione: ${variation}${fee ? ` (+${euro(fee)}/pz)` : " (supplemento non applicato)"}` : ""} — ${euro(item.lineTotalCents)}`;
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

export type OrderDocumentKind = "completo" | "riepilogo" | "distributore" | "soci";

export const ORDER_DOCUMENT_LABELS: Record<OrderDocumentKind, string> = {
  completo: "Ordini vestiario completi",
  riepilogo: "Ordini vestiario completi",
  distributore: "Ordine distributore articolo/taglia",
  soci: "Ordini per socio",
};

/** Email e snapshot: solo Excel + PDF completi. CSV resta download gestionale separato. */
export const ORDER_SNAPSHOT_FORMATS = ["xlsx", "pdf"] as const;
export const ORDER_COMPLETE_DOCUMENT = { kind: "completo" as const, formats: ORDER_SNAPSHOT_FORMATS };
export const ORDER_EMAIL_ATTACHMENTS = [
  { kind: "completo" as const, format: "xlsx" as const },
  { kind: "completo" as const, format: "pdf" as const },
];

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

export type OrderDocumentColumn = { header: string; key: string; width?: number; money?: boolean; align?: "left" | "center" | "right" };
export type OrderDocumentSection = {
  title: string;
  columns: OrderDocumentColumn[];
  rows: Array<Record<string, string | number>>;
  /** Layout PDF alternativo quando la matrice Excel sarebbe illeggibile in A4. */
  pdfTitle?: string;
  pdfColumns?: OrderDocumentColumn[];
  pdfRows?: Array<Record<string, string | number>>;
};

function productName(item: any): string {
  return item?.nameSnapshot && item.nameSnapshot !== "Capo"
    ? String(item.nameSnapshot)
    : `Articolo ${item?.garmentId || ""}`.trim();
}
function productType(item: any): string {
  return String(item?.categorySnapshot || item?.category || "");
}
function sizeLabel(item: any): string {
  return String(item?.variantLabel || item?.size || "");
}
function lineTotalCents(item: any): number {
  return Number(item?.lineTotalCents || 0) > 0
    ? Number(item.lineTotalCents)
    : Number(item?.quantity || 0) * Number(item?.unitPriceCents || 0);
}

/**
 * Documento completo ispirato al foglio originale, ma più leggibile:
 * Riepilogo KPI, Riepilogo articoli, Ordini soci a matrice articolo,
 * Distributore articolo/tipo/taglia, Variazioni, Chi manca.
 * Nomi/tipi/taglie sempre risolti da catalogo quando garmentId è noto.
 */
export function buildOrderDocumentSections(input: {
  campaign: any;
  orders: any[];
  items: any[];
  members: any[];
  catalog?: OrderCatalogEntry[];
  garments?: any[];
  variants?: any[];
  generatedAt?: string;
}): Record<OrderDocumentKind, OrderDocumentSection[]> {
  const campaign = input.campaign || {};
  const membersById = new Map((input.members || []).map((m) => [m.id, m]));
  const catalog: OrderCatalogEntry[] = input.catalog?.length
    ? input.catalog
    : (input.garments || []).map((garment) => ({
        campaignItem: { id: `catalogo-${garment.id}`, garmentId: garment.id },
        garment,
        variants: (input.variants || []).filter((variant) => variant.garmentId === garment.id),
      }));
  const valid = activeOrders(input.orders);
  const validIds = new Set(valid.map((o) => o.id));
  const enriched = enrichOrderItems(input.items || [], catalog);
  const items = enriched.filter((item) => validIds.has(item.orderId));
  const totals = campaignOrderTotals(input.orders, enriched);
  const generatedAt = input.generatedAt || new Date().toISOString();
  const itemsByOrder = new Map<string, any[]>();
  for (const item of items) {
    const list = itemsByOrder.get(item.orderId) || [];
    list.push(item);
    itemsByOrder.set(item.orderId, list);
  }
  const sortedOrders = [...valid].sort((a, b) =>
    fullName(membersById.get(a.memberId)).localeCompare(fullName(membersById.get(b.memberId))) ||
    String(a.orderNumber || "").localeCompare(String(b.orderNumber || "")),
  );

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
    { voce: "Legenda matrice Excel", valore: "* = variazione presente: testo completo nel foglio Variazioni e nel PDF dettaglio" },
  ];

  const articleAgg = new Map<string, Record<string, string | number>>();
  const distributorAgg = new Map<string, Record<string, string | number>>();
  for (const item of items) {
    const articolo = productName(item);
    const tipo = productType(item);
    const taglia = sizeLabel(item);
    const variazione = String(item.variation || "").trim();
    const articleKey = `${item.garmentId || articolo}|${articolo}|${tipo}`;
    const article = articleAgg.get(articleKey) || { articolo, tipo, pezzi: 0, totale: 0 };
    article.pezzi = Number(article.pezzi) + Number(item.quantity || 0);
    article.totale = Number(article.totale) + lineTotalCents(item) / 100;
    articleAgg.set(articleKey, article);

    const distributorKey = [item.garmentId || articolo, articolo, tipo, taglia, variazione, item.unitPriceCents || 0].join("|");
    const distributor = distributorAgg.get(distributorKey) || {
      articolo,
      tipo,
      taglia,
      variazione,
      quantita: 0,
      prezzoUnitario: Number(item.unitPriceCents || 0) / 100,
      totale: 0,
    };
    distributor.quantita = Number(distributor.quantita) + Number(item.quantity || 0);
    distributor.totale = Number(distributor.totale) + lineTotalCents(item) / 100;
    distributorAgg.set(distributorKey, distributor);
  }
  const articleRows = [...articleAgg.values()].sort((a, b) => String(a.articolo).localeCompare(String(b.articolo)));
  articleRows.push({ articolo: "TOTALE", tipo: "", pezzi: totals.pieces, totale: totals.totalCents / 100 });
  const distributorRows = [...distributorAgg.values()].sort((a, b) =>
    `${a.articolo}|${a.taglia}|${a.variazione}`.localeCompare(`${b.articolo}|${b.taglia}|${b.variazione}`),
  );
  distributorRows.push({
    articolo: "TOTALE",
    tipo: "",
    taglia: "",
    variazione: "",
    quantita: totals.pieces,
    prezzoUnitario: 0,
    totale: totals.totalCents / 100,
  });

  // Matrice soci x articolo, come Ordini Tesserati ma con una colonna per
  // articolo e cella compatta "taglia × quantità *": testo variazione completo
  // nel foglio Variazioni e nel dettaglio PDF, così la matrice resta leggibile.
  const products: Array<{ key: string; name: string; type: string }> = [];
  const productSeen = new Set<string>();
  for (const entry of catalog) {
    const garment = entry.garment;
    if (!garment?.id) continue;
    const key = `prod_${products.length}`;
    products.push({ key, name: String(garment.name || `Articolo ${garment.id}`), type: String(garment.category || "") });
    productSeen.add(String(garment.id));
  }
  for (const item of items) {
    const id = String(item.garmentId || productName(item));
    if (productSeen.has(id)) continue;
    productSeen.add(id);
    products.push({ key: `prod_${products.length}`, name: productName(item), type: productType(item) });
  }
  const productKeyByGarment = new Map<string, string>();
  catalog.forEach((entry, index) => {
    if (entry.garment?.id) productKeyByGarment.set(String(entry.garment.id), `prod_${index}`);
  });
  for (const item of items) {
    const id = String(item.garmentId || productName(item));
    if (!productKeyByGarment.has(id)) {
      const product = products.find((candidate) => candidate.name === productName(item));
      if (product) productKeyByGarment.set(id, product.key);
    }
  }
  const matrixRows: Array<Record<string, string | number>> = [];
  const productPieceTotals = new Map<string, number>();
  for (const order of sortedOrders) {
    const member = membersById.get(order.memberId);
    const row: Record<string, string | number> = {
      socio: member ? fullName(member) : "Socio non trovato",
      ordine: String(order.orderNumber || order.id || ""),
      stato: orderStatusLabel(order.status),
      pagamento: paymentStatusLabel(order.paymentStatus),
    };
    for (const product of products) row[product.key] = "";
    const cells = new Map<string, string[]>();
    for (const item of itemsByOrder.get(order.id) || []) {
      const key = productKeyByGarment.get(String(item.garmentId || productName(item)));
      if (!key) continue;
      const variation = String(item.variation || "").trim();
      const cell = `${sizeLabel(item) || "Taglia n.d."} ×${Number(item.quantity || 0)}${variation ? " *" : ""}`;
      cells.set(key, [...(cells.get(key) || []), cell]);
      productPieceTotals.set(key, (productPieceTotals.get(key) || 0) + Number(item.quantity || 0));
    }
    for (const [key, values] of cells) row[key] = values.join("; ");
    row.pezzi = orderPieces(itemsByOrder.get(order.id) || []);
    row.totale = Number(order.totalCents || 0) / 100;
    row.note = String(order.notes || "");
    matrixRows.push(row);
  }
  const matrixTotal: Record<string, string | number> = {
    socio: "TOTALE",
    ordine: `${totals.orders} ordini`,
    stato: "",
    pagamento: "",
    pezzi: totals.pieces,
    totale: totals.totalCents / 100,
    note: "",
  };
  for (const product of products) {
    const pieces = productPieceTotals.get(product.key) || 0;
    matrixTotal[product.key] = pieces ? `${pieces} pz` : "";
  }
  matrixRows.push(matrixTotal);

  // PDF: dettaglio leggibile per socio/articolo. La matrice completa resta
  // in Excel; in A4 34+ colonne venivano schiacciate e troncate.
  const memberDetailRows: Array<Record<string, string | number>> = [];
  for (const order of sortedOrders) {
    const member = membersById.get(order.memberId);
    const memberName = member ? fullName(member) : "Socio non trovato";
    const orderLabel = `${order.orderNumber || order.id || ""} · ${orderStatusLabel(order.status)} · ${paymentStatusLabel(order.paymentStatus)}`;
    const orderItems = itemsByOrder.get(order.id) || [];
    orderItems.forEach((item, itemIndex) => {
      memberDetailRows.push({
        socio: itemIndex === 0 ? memberName : "",
        ordine: itemIndex === 0 ? orderLabel : "",
        articolo: productType(item) ? `${productName(item)} (${productType(item)})` : productName(item),
        tipo: productType(item),
        taglia: sizeLabel(item),
        quantita: Number(item.quantity || 0),
        variazione: String(item.variation || ""),
        totale: lineTotalCents(item) / 100,
      });
    });
    if (String(order.notes || "").trim()) {
      memberDetailRows.push({
        socio: "",
        ordine: "",
        articolo: "Note ordine",
        tipo: "",
        taglia: "",
        quantita: "",
        variazione: String(order.notes || ""),
        totale: "",
      });
    }
    memberDetailRows.push({
      socio: "",
      ordine: "",
      articolo: "TOTALE ORDINE",
      tipo: "",
      taglia: "",
      quantita: orderPieces(orderItems),
      variazione: "",
      totale: Number(order.totalCents || 0) / 100,
    });
  }
  memberDetailRows.push({
    socio: "TOTALE",
    ordine: `${totals.orders} ordini`,
    articolo: "",
    tipo: "",
    taglia: "",
    quantita: totals.pieces,
    variazione: "",
    totale: totals.totalCents / 100,
  });

  const variationRows: Array<Record<string, string | number>> = [];
  for (const order of sortedOrders) {
    const member = membersById.get(order.memberId);
    for (const item of itemsByOrder.get(order.id) || []) {
      const variazione = String(item.variation || "").trim();
      if (!variazione) continue;
      variationRows.push({
        socio: member ? fullName(member) : "Socio non trovato",
        ordine: String(order.orderNumber || order.id || ""),
        articolo: productType(item) ? `${productName(item)} (${productType(item)})` : productName(item),
        tipo: productType(item),
        taglia: sizeLabel(item),
        variazione,
        quantita: Number(item.quantity || 0),
        supplemento: Number(item.variationFeeCents || 0) / 100,
      });
    }
  }

  const validMemberIds = new Set(valid.map((order) => order.memberId));
  const draftMemberIds = new Set((input.orders || []).filter(orderIsDraft).map((order) => order.memberId));
  const missingRows = (input.members || [])
    .filter((member) => member.status === "attivo" && !validMemberIds.has(member.id))
    .sort((a, b) => fullName(a).localeCompare(fullName(b)))
    .map((member) => ({
      socio: fullName(member),
      stato: draftMemberIds.has(member.id) ? "Solo bozza" : "Nessun ordine",
      email: String(member.email || ""),
    }));

  const summarySection: OrderDocumentSection = {
    title: "Riepilogo",
    columns: [
      { header: "Voce", key: "voce", width: 42 },
      { header: "Valore", key: "valore", width: 34 },
    ],
    rows: summaryRows,
  };
  const articleSection: OrderDocumentSection = {
    title: "Riepilogo articoli",
    columns: [
      { header: "Articolo", key: "articolo", width: 32 },
      { header: "Tipo prodotto", key: "tipo", width: 15 },
      { header: "Pezzi", key: "pezzi", width: 11, align: "right" },
      { header: "Totale", key: "totale", width: 14, money: true, align: "right" },
    ],
    rows: articleRows,
  };
  const matrixSection: OrderDocumentSection = {
    title: "Ordini soci",
    columns: [
      { header: "Socio", key: "socio", width: 25 },
      { header: "Ordine", key: "ordine", width: 15 },
      { header: "Stato", key: "stato", width: 14 },
      { header: "Pagamento", key: "pagamento", width: 14 },
      ...products.map((product) => ({
        header: product.type ? `${product.name} (${product.type})` : product.name,
        key: product.key,
        width: 19,
      })),
      { header: "Pezzi", key: "pezzi", width: 10, align: "right" },
      { header: "Totale", key: "totale", width: 14, money: true, align: "right" },
      { header: "Note", key: "note", width: 30 },
    ],
    rows: matrixRows,
    pdfTitle: "Ordini soci - dettaglio leggibile",
    pdfColumns: [
      { header: "Socio", key: "socio", width: 25 },
      { header: "Ordine / stato / pagamento", key: "ordine", width: 22 },
      { header: "Articolo (tipo prodotto)", key: "articolo", width: 44 },
      { header: "Taglia", key: "taglia", width: 11, align: "center" },
      { header: "Qtà", key: "quantita", width: 8, align: "right" },
      { header: "Variazione / note", key: "variazione", width: 38 },
      { header: "Totale riga", key: "totale", width: 15, money: true, align: "right" },
    ],
    pdfRows: memberDetailRows,
  };
  const distributorSection: OrderDocumentSection = {
    title: "Distributore",
    columns: [
      { header: "Articolo", key: "articolo", width: 32 },
      { header: "Tipo prodotto", key: "tipo", width: 15 },
      { header: "Taglia", key: "taglia", width: 12, align: "center" },
      { header: "Variazione", key: "variazione", width: 22 },
      { header: "Quantità", key: "quantita", width: 10, align: "right" },
      { header: "Prezzo unitario", key: "prezzoUnitario", width: 14, money: true, align: "right" },
      { header: "Totale", key: "totale", width: 14, money: true, align: "right" },
    ],
    rows: distributorRows,
  };
  const variationSection: OrderDocumentSection = {
    title: "Variazioni",
    columns: [
      { header: "Socio", key: "socio", width: 25 },
      { header: "Ordine", key: "ordine", width: 15 },
      { header: "Articolo", key: "articolo", width: 32 },
      { header: "Tipo prodotto", key: "tipo", width: 15 },
      { header: "Taglia", key: "taglia", width: 12, align: "center" },
      { header: "Variazione", key: "variazione", width: 22 },
      { header: "Quantità", key: "quantita", width: 10, align: "right" },
      { header: "Supplemento/pz", key: "supplemento", width: 14, money: true, align: "right" },
    ],
    rows: variationRows,
  };
  const missingSection: OrderDocumentSection = {
    title: "Chi manca",
    columns: [
      { header: "Socio", key: "socio", width: 34 },
      { header: "Stato ordine", key: "stato", width: 20 },
      { header: "Email", key: "email", width: 34 },
    ],
    rows: missingRows,
  };
  const completo = [summarySection, articleSection, matrixSection, distributorSection, variationSection, missingSection];
  return {
    completo,
    riepilogo: completo,
    distributore: [summarySection, distributorSection, variationSection],
    soci: [summarySection, matrixSection, variationSection, missingSection],
  };
}

function pdfEscape(value: string): string {
  return value
    .replace(/€/g, "EUR")
    .replace(/×/g, "x")
    .replace(/·/g, "-")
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

/** PDF A4 landscape leggibile: copertina KPI, sezioni a pagina nuova,
 * intestazioni ripetute, wrap completo senza troncamenti. */
export function buildOrderPdf(title: string, sections: OrderDocumentSection[]): Buffer {
  const pageWidth = 842;
  const pageHeight = 595;
  const margin = 34;
  const footerY = 22;
  const contentWidth = pageWidth - margin * 2;
  const contentBottom = margin + 16;
  type Draw = { text: string; x: number; y: number; size: number; bold?: boolean; color?: string };
  type Rect = { x: number; y: number; w: number; h: number; color: string };
  const pages: Array<{ draws: Draw[]; rects: Rect[] }> = [];
  let page = { draws: [] as Draw[], rects: [] as Rect[] };
  let y = pageHeight - margin;
  const newPage = () => {
    pages.push(page);
    page = { draws: [], rects: [] };
    y = pageHeight - margin;
  };
  const draw = (text: string, x: number, yy: number, size = 9, bold = false, color = "0.12 0.16 0.20") => {
    page.draws.push({ text: pdfEscape(text), x, y: yy, size, bold, color });
  };
  const rect = (x: number, yy: number, w: number, h: number, color: string) => {
    page.rects.push({ x, y: yy, w, h, color });
  };
  const textWidth = (text: string, size: number, bold = false) => pdfEscape(text).length * size * (bold ? 0.56 : 0.52);
  const wrapCell = (value: string, width: number, size = 8.5): string[] => {
    const maxChars = Math.max(3, Math.floor((width - 8) / (size * 0.52)));
    const paragraphs = String(value ?? "").split(/\r?\n/);
    const lines: string[] = [];
    for (const paragraph of paragraphs) {
      const words = paragraph.split(/\s+/).filter(Boolean);
      if (!words.length) { lines.push(""); continue; }
      let current = "";
      for (const word of words) {
        const chunks = word.length > maxChars ? word.match(new RegExp(`.{1,${maxChars}}`, "g")) || [word] : [word];
        for (const chunk of chunks) {
          if (!current) current = chunk;
          else if (`${current} ${chunk}`.length <= maxChars) current += ` ${chunk}`;
          else { lines.push(current); current = chunk; }
        }
      }
      if (current) lines.push(current);
    }
    return lines.length ? lines : [""];
  };
  const cellText = (column: OrderDocumentColumn, value: string | number | undefined) => {
    if (typeof value === "number" && column.money) return euro(Math.round(value * 100));
    return String(value ?? "");
  };
  const drawWrapped = (text: string, x: number, yy: number, width: number, size: number, bold = false, color?: string, lineHeight = size + 3) => {
    const lines = wrapCell(text, width, size);
    lines.forEach((line, index) => draw(line, x, yy - index * lineHeight, size, bold, color));
    return lines.length * lineHeight;
  };

  // Copertina
  rect(0, pageHeight - 122, pageWidth, 122, "0.06 0.16 0.26");
  draw("PEDALE BELLARIESE", margin, pageHeight - 44, 11, true, "0.35 0.85 0.95");
  drawWrapped(title, margin, pageHeight - 74, contentWidth, 23, true, "1 1 1", 27);
  draw("Documento completo generato dai dati correnti del gestionale", margin, pageHeight - 108, 10, false, "0.85 0.92 0.96");
  y = pageHeight - 158;
  const summary = (sections || []).find((section) => section.title === "Riepilogo");
  const summaryMap = new Map((summary?.rows || []).map((row) => [String(row.voce), row.valore]));
  const kpis = [
    ["Ordini validi", String(summaryMap.get("Ordini validi") ?? "-")],
    ["Soci con ordine", String(summaryMap.get("Soci con ordine") ?? "-")],
    ["Pezzi", String(summaryMap.get("Pezzi") ?? "-")],
    ["Totale", typeof summaryMap.get("Totale") === "number" ? euro(Math.round(Number(summaryMap.get("Totale")) * 100)) : String(summaryMap.get("Totale") ?? "-")],
  ];
  const kpiWidth = (contentWidth - 36) / 4;
  kpis.forEach(([label, value], index) => {
    const x = margin + index * (kpiWidth + 12);
    rect(x, y - 76, kpiWidth, 76, "0.93 0.97 0.98");
    draw(label.toUpperCase(), x + 14, y - 25, 8, true, "0.25 0.38 0.48");
    const size = textWidth(value, 20, true) > kpiWidth - 24 ? 16 : 20;
    draw(value, x + 14, y - 58, size, true, "0.06 0.16 0.26");
  });
  y -= 112;
  y -= drawWrapped(`Campagna: ${String(summaryMap.get("Campagna") || "")}`, margin, y, contentWidth, 12, true, undefined, 16) + 4;
  y -= drawWrapped(`Generato il: ${String(summaryMap.get("Generato il") || "")} · Stato: ${String(summaryMap.get("Stato campagna") || "")}`, margin, y, contentWidth, 9.5, false, undefined, 14) + 8;
  drawWrapped("Contenuto: riepilogo articoli; ordini soci in dettaglio leggibile per articolo/taglia; distributore articolo/tipo/taglia; variazioni; chi manca. La matrice completa resta nel foglio Excel Ordini soci.", margin, y, contentWidth, 9.5, false, undefined, 14);

  const visibleSections = (sections || []).filter((section) => section.title !== "Riepilogo" && (section.pdfColumns || section.columns)?.length);
  for (const section of visibleSections) {
    newPage();
    const columns = section.pdfColumns || section.columns;
    const rows = section.pdfRows || section.rows || [];
    const sectionTitle = section.pdfTitle || section.title;
    const fontSize = columns.length <= 4 ? 9.5 : columns.length <= 6 ? 9 : 8.5;
    const lineHeight = fontSize + 2.8;
    const totalWeight = columns.reduce((sum, column) => sum + Number(column.width || 16), 0) || 1;
    const widths = columns.map((column) => contentWidth * Number(column.width || 16) / totalWeight);
    const headerLines = columns.map((column, index) => wrapCell(column.header, widths[index], 8));
    const headerHeight = Math.max(28, Math.max(...headerLines.map((lines) => lines.length)) * 10 + 12);
    let firstPageOfSection = true;
    const drawHeader = () => {
      draw(firstPageOfSection ? sectionTitle : `${sectionTitle} (continua)`, margin, y, 17, true, "0.06 0.16 0.26");
      y -= 16;
      draw(`${rows.length} righe · Pedale Bellariese`, margin, y, 8.5, false, "0.35 0.42 0.48");
      y -= 14;
      rect(margin, y - headerHeight + 10, contentWidth, headerHeight, "0.06 0.16 0.26");
      let x = margin;
      columns.forEach((column, index) => {
        headerLines[index].forEach((line, lineIndex) => {
          const align = column.align || (column.money ? "right" : "left");
          const tx = align === "right" ? x + widths[index] - 5 - textWidth(line, 8, true)
            : align === "center" ? x + Math.max(4, (widths[index] - textWidth(line, 8, true)) / 2)
            : x + 5;
          draw(line, tx, y - 5 - lineIndex * 10, 8, true, "1 1 1");
        });
        x += widths[index];
      });
      y -= headerHeight + 2;
      firstPageOfSection = false;
    };
    drawHeader();
    if (!rows.length) {
      draw("Nessuna riga.", margin, y - 4, 9.5);
      y -= 24;
      continue;
    }
    rows.forEach((row, rowIndex) => {
      const wrapped = columns.map((column, index) => wrapCell(cellText(column, row[column.key]), widths[index], fontSize));
      const total = Object.values(row).some((value) => /^(TOTALE|TOTALE ORDINE)$/.test(String(value || "").trim().toUpperCase()));
      let offset = 0;
      const maxLines = Math.max(...wrapped.map((lines) => lines.length));
      while (offset < maxLines) {
        const availableLines = Math.max(1, Math.floor((y - contentBottom - 8) / lineHeight));
        const chunkLines = Math.min(maxLines - offset, availableLines);
        const rowHeight = Math.max(18, chunkLines * lineHeight + 7);
        if (y - rowHeight < contentBottom) {
          newPage();
          drawHeader();
          continue;
        }
        rect(margin, y - rowHeight + 5, contentWidth, rowHeight, total ? "0.85 0.95 0.97" : rowIndex % 2 ? "0.96 0.98 0.99" : "1 1 1");
        let x = margin;
        wrapped.forEach((lines, columnIndex) => {
          const column = columns[columnIndex];
          const align = column.align || (column.money || typeof row[column.key] === "number" ? "right" : "left");
          lines.slice(offset, offset + chunkLines).forEach((line, lineIndex) => {
            const tx = align === "right" ? x + widths[columnIndex] - 5 - textWidth(line, fontSize, total)
              : align === "center" ? x + Math.max(4, (widths[columnIndex] - textWidth(line, fontSize, total)) / 2)
              : x + 5;
            draw(line, tx, y - 8 - lineIndex * lineHeight, fontSize, total);
          });
          x += widths[columnIndex];
        });
        y -= rowHeight;
        offset += chunkLines;
        if (offset < maxLines) {
          newPage();
          drawHeader();
        }
      }
    });
  }
  pages.push(page);

  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };
  const fontId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const boldFontId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const pageIds: number[] = [];
  pages.forEach((currentPage, pageIndex) => {
    const streamLines: string[] = [];
    for (const item of currentPage.rects) {
      streamLines.push(`${item.color} rg ${item.x.toFixed(1)} ${item.y.toFixed(1)} ${item.w.toFixed(1)} ${item.h.toFixed(1)} re f`);
    }
    for (const item of currentPage.draws) {
      streamLines.push(`BT /${item.bold ? "F2" : "F1"} ${item.size} Tf ${item.color} rg ${item.x.toFixed(1)} ${item.y.toFixed(1)} Td (${item.text}) Tj ET`);
    }
    streamLines.push(`BT /F1 8 Tf 0.35 0.42 0.48 rg ${margin} 22 Td (${pdfEscape(`Pedale Bellariese · ${title} · Pagina ${pageIndex + 1} di ${pages.length}`)}) Tj ET`);
    const stream = streamLines.join("\n");
    const contentId = add(`<< /Length ${Buffer.byteLength(stream, "ascii")} >>\nstream\n${stream}\nendstream`);
    const pageId = add(`<< /Type /Page /Parent PAGES_ID 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${fontId} 0 R /F2 ${boldFontId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    pageIds.push(pageId);
  });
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

/**
 * Vestiario: consegne e ritiri. Funzioni pure su ordini, righe e giacenze
 * (nessun accesso a database): le usano le pagine e le Server Actions.
 */

import { orderStage } from "./domain";

export type DeliveryLine = { itemId: string; variantId: string; quantity: number };
export type DeliveryPlan = { ok: boolean; error: string; lines: DeliveryLine[]; complete: boolean };
export type PickupOrder = { order: any; items: any[] };

/** Giacenza di una variante a magazzino (mai negativa). */
export function variantStock(variant: any): number {
  return Math.max(0, Number(variant?.stockQty || 0));
}

/** Pezzi ancora da ritirare di una riga d'ordine. */
export function remainingToDeliver(item: any): number {
  return Math.max(0, Number(item?.quantity || 0) - Number(item?.deliveredQty || 0));
}

/** Pezzi già ritirati di una riga: per gli ordini legacy consegnati vale l'ordinato. */
export function deliveredQtyFor(order: any, item: any): number {
  const ordered = Math.max(0, Number(item?.quantity || 0));
  const stored = Number(item?.deliveredQty || 0);
  if (stored > 0) return Math.min(ordered, stored);
  return orderStage(order?.status) === "consegnato" ? ordered : 0;
}

function itemsByOrder(items: any[]): Record<string, any[]> {
  const map: Record<string, any[]> = {};
  for (const item of items || []) {
    const orderId = String(item?.orderId || "");
    if (!orderId) continue;
    (map[orderId] = map[orderId] || []).push(item);
  }
  return map;
}

/** Ordine ancora aperto (da preparare o da consegnare): ordinato o pronto per il ritiro. */
export function isOpenOrder(order: any): boolean {
  const stage = orderStage(order?.status);
  return stage === "ordinato" || stage === "pronto_ritiro";
}

/** Capi di un ordine ancora da ritirare (righe con quantità residua). */
export function pickableItems(order: any, items: any[]): any[] {
  if (["annullato", "bozza"].includes(orderStage(order?.status))) return [];
  return (items || []).filter((item) => remainingToDeliver(item) > 0);
}

/**
 * Controlla la consegna prima di salvarla: per ogni riga la quantità richiesta
 * (se manca, tutto il rimanente) non può superare i capi ordinati né quelli
 * ancora da ritirare. Dice anche se l'ordine resta completo.
 */
export function planDelivery(items: any[], requested: Record<string, any> = {}): DeliveryPlan {
  const rows = Array.isArray(items) ? items : [];
  if (!rows.length) return { ok: false, error: "L'ordine non ha capi da consegnare.", lines: [], complete: false };
  const lines: DeliveryLine[] = [];
  let error = "";
  let complete = true;
  for (const item of rows) {
    const ordered = Math.max(0, Number(item?.quantity || 0));
    const remaining = remainingToDeliver(item);
    const raw = requested ? requested[item.id] : undefined;
    const asked = raw === undefined || raw === null || raw === "" ? remaining : Number(raw);
    if (!Number.isFinite(asked) || asked < 0 || Math.floor(asked) !== asked) {
      error = `Quantità non valida per ${item?.nameSnapshot || "capo"}.`;
      break;
    }
    if (asked > ordered || asked > remaining) {
      error = `Puoi consegnare al massimo ${remaining} pezzi di ${item?.nameSnapshot || "capo"}.`;
      break;
    }
    if (asked > 0) lines.push({ itemId: String(item.id || ""), variantId: String(item.variantId || ""), quantity: asked });
    if (asked !== remaining) complete = false;
  }
  if (!error && !lines.length) error = "Indica almeno un capo da consegnare.";
  return { ok: !error, error, lines, complete: !error && complete };
}

/** Nuovi valori delle righe dopo la consegna: deliveredQty cresce, mai oltre l'ordinato. */
export function applyDeliveryToItems(items: any[], lines: DeliveryLine[]): any[] {
  const byId: Record<string, number> = {};
  for (const line of lines || []) byId[line.itemId] = (byId[line.itemId] || 0) + Math.max(0, Number(line.quantity || 0));
  return (items || []).map((item) => {
    const ordered = Math.max(0, Number(item?.quantity || 0));
    const add = byId[item.id] || 0;
    return { ...item, deliveredQty: Math.min(ordered, Math.max(0, Number(item?.deliveredQty || 0)) + add) };
  });
}

/** Nuove giacenze per variante dopo la consegna: ogni variante perde i pezzi ritirati (mai sotto zero). */
export function applyDeliveryToStock(stockByVariant: Record<string, any>, lines: DeliveryLine[]): Record<string, number> {
  const next: Record<string, number> = {};
  for (const [variantId, value] of Object.entries(stockByVariant || {})) next[variantId] = Math.max(0, Number(value || 0));
  for (const line of lines || []) {
    if (!line.variantId) continue;
    next[line.variantId] = Math.max(0, (next[line.variantId] || 0) - Math.max(0, Number(line.quantity || 0)));
  }
  return next;
}

/** Riepilogo ritiri di un socio: ordini con capi da ritirare e capi già consegnati. */
export function pickupSummary(orders: any[], items: any[]): { toPick: PickupOrder[]; delivered: PickupOrder[] } {
  const byOrder = itemsByOrder(items);
  const toPick: PickupOrder[] = [];
  const delivered: PickupOrder[] = [];
  for (const order of orders || []) {
    const stage = orderStage(order?.status);
    if (stage === "annullato" || stage === "bozza") continue;
    const rows = byOrder[order.id] || [];
    if (!rows.length) continue;
    if (stage === "consegnato") {
      delivered.push({ order, items: rows.map((item) => ({ ...item, deliveredQty: deliveredQtyFor(order, item) })) });
      continue;
    }
    const remaining = rows.filter((item) => remainingToDeliver(item) > 0);
    const done = rows.filter((item) => Number(item.deliveredQty || 0) > 0);
    if (remaining.length) toPick.push({ order, items: remaining });
    if (done.length) delivered.push({ order, items: done });
  }
  return { toPick, delivered };
}

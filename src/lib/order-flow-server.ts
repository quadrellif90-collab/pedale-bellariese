import "server-only";
import { createHash } from "node:crypto";
import { logAudit } from "./audit";
import {
  COLLECTIONS,
  createDoc,
  docRef,
  getBatch,
  getDoc,
  listAllDocs,
  listDocs,
  updateDoc,
  where,
} from "@/lib/data/db";
import { campaignEffectiveStatus, makeOrderNumber, orderStage } from "./domain";
import { toSectionedCsv } from "./exports";
import {
  emailLayout,
  memberRecipients,
  processQueue,
  queueBulkMessage,
  sendEmailNow,
  type ChannelKey,
  type Recipient,
} from "./notifications";
import {
  buildOrderDocumentSections,
  buildOrderLines,
  enrichOrderItems,
  buildOrderPdf,
  ORDER_SNAPSHOT_FORMATS,
  campaignOrderTotals,
  memberCanEditOrder,
  orderChangeSummary,
  orderIsDraft,
  orderLineKey,
  orderConfirmationChannels,
  orderNotificationText,
  orderPieces,
  orderVersionSnapshot,
  primaryOrderForMember,
  staffCanEditOrder,
  unmatchedExistingOrderItems,
  validateOrderEditSafety,
  ORDER_DOCUMENT_LABELS,
  type OrderActorKind,
  type OrderCatalogEntry,
  type OrderDocumentKind,
  type OrderLineInput,
  type OrderSaveMode,
} from "./order-flow";
import { uploadPrivateFile } from "./storage";
import { euro, fullName, getBaseUrl, getErrorMessage, markdownToText, normalizeEmail, slugify } from "./utils";
import { buildXlsxWorkbook } from "./xlsx-export";

export type OrderActor = { uid: string; displayName?: string; email?: string };

export async function loadOrderCatalog(campaignId: string): Promise<OrderCatalogEntry[]> {
  const campaignItems = (await listAllDocs(COLLECTIONS.campaignItems, [where("campaignId", "==", campaignId)], null, 500))
    .filter((item) => item.active !== false)
    .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0));
  const [garments, variants] = await Promise.all([
    listAllDocs(COLLECTIONS.garments, [], null, 1000),
    listAllDocs(COLLECTIONS.garmentVariants, [], null, 3000),
  ]);
  const garmentsById = new Map(garments.map((g) => [g.id, g]));
  const variantsByGarment = new Map<string, any[]>();
  for (const variant of variants) {
    const list = variantsByGarment.get(variant.garmentId) || [];
    list.push(variant);
    variantsByGarment.set(variant.garmentId, list);
  }
  return campaignItems
    .map((campaignItem) => ({
      campaignItem,
      garment: garmentsById.get(campaignItem.garmentId),
      variants: (variantsByGarment.get(campaignItem.garmentId) || [])
        .filter((v) => v.active !== false)
        .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0) || String(a.label || a.size || "").localeCompare(String(b.label || b.size || ""))),
    }))
    .filter((entry) => entry.garment);
}

export function parseOrderForm(fd: FormData, catalog: OrderCatalogEntry[]): Record<string, OrderLineInput> {
  const inputs: Record<string, OrderLineInput> = {};
  for (const { campaignItem, variants } of catalog) {
    for (const variant of variants) {
      inputs[orderLineKey(campaignItem.id, variant.id)] = {
        quantity: fd.get(`qty_${campaignItem.id}_${variant.id}`),
        variation: fd.get(`variation_${campaignItem.id}_${variant.id}`),
      };
    }
  }
  return inputs;
}

async function paidCentsForOrder(orderId: string): Promise<number> {
  if (!orderId) return 0;
  const payments = await listAllDocs(COLLECTIONS.payments, [where("targetId", "==", orderId)], null, 500).catch(() => []);
  return payments
    .filter((p) => p.targetType === "clothing_order" && p.status !== "annullato")
    .reduce((sum, p) => sum + Number(p.amountCents || 0), 0);
}

function paymentStatusFor(totalCents: number, paidCents: number, mode: OrderSaveMode): string {
  if (mode === "bozza") return paidCents > 0 ? "parziale" : "da_pagare";
  if (totalCents <= 0) return "esente";
  if (paidCents >= totalCents) return "pagato";
  if (paidCents > 0) return "parziale";
  return "da_pagare";
}

export async function saveClothingOrder(input: {
  actor: OrderActor;
  actorKind: OrderActorKind;
  member: any;
  campaign: any;
  existingOrder?: any | null;
  mode: OrderSaveMode;
  notes: string;
  inputs: Record<string, OrderLineInput>;
  reason?: string;
  expectedVersion?: number;
  confirmDiff?: boolean;
  confirmZero?: boolean;
}): Promise<{ order: any; items: any[]; created: boolean; summary: string }> {
  const { actor, actorKind, member, campaign, mode } = input;
  if (!member?.id) throw new Error("Socio non trovato.");
  if (!campaign?.id) throw new Error("Campagna ordini non trovata.");

  let existing = input.existingOrder || null;
  if (!existing) {
    const memberOrders = await listAllDocs(
      COLLECTIONS.clothingOrders,
      [where("campaignId", "==", campaign.id), where("memberId", "==", member.id)],
      null,
      200,
    );
    const primary = primaryOrderForMember(memberOrders);
    // Un ordine principale per socio/campagna: se è modificabile si riusa.
    // Se è avanzato, socio non crea duplicati; staff può creare secondo ordine esplicito
    // solo passando existingOrder=null con forceNew gestito dal chiamante tramite reason.
    if (primary && (actorKind === "socio" || primary.status === "bozza" || orderStage(primary.status) === "ordinato")) {
      existing = primary;
    }
  }
  if (existing && (existing.memberId !== member.id || existing.campaignId !== campaign.id)) {
    throw new Error("Ordine non coerente con socio/campagna selezionati.");
  }
  if (actorKind === "socio") {
    const check = memberCanEditOrder(campaign, existing, member);
    if (!check.ok) throw new Error(check.reason);
  } else {
    const check = staffCanEditOrder(existing);
    if (!check.ok) throw new Error(check.reason);
  }
  if (input.expectedVersion && existing && Number(existing.version || 1) !== input.expectedVersion) {
    throw new Error("L'ordine è stato modificato nel frattempo: ricarica la pagina e riprova.");
  }

  const catalog = await loadOrderCatalog(campaign.id);
  const existingItems = existing
    ? await listAllDocs(COLLECTIONS.orderItems, [where("orderId", "==", existing.id)], null, 1000)
    : [];
  const built = buildOrderLines(catalog, input.inputs, campaign, existingItems);
  validateOrderEditSafety({
    actorKind,
    existingItems,
    newPieces: built.pieces,
    reason: input.reason,
    confirmDiff: input.confirmDiff,
    confirmZero: input.confirmZero,
  });
  const unmatched = existing ? unmatchedExistingOrderItems(catalog, existingItems) : [];
  if (unmatched.length) {
    throw new Error("Alcune righe esistenti non sono agganciabili al catalogo corrente: salvataggio bloccato per non perderle. Contatta l'amministratore.");
  }
  if (mode === "inviato" && !built.lines.length) throw new Error("Seleziona almeno un capo e una quantità.");
  const deliveredTotal = existingItems.reduce((sum, item) => sum + Number(item.deliveredQty || 0), 0);
  if (deliveredTotal > built.pieces) throw new Error("Non puoi ridurre l'ordine sotto i capi già ritirati.");

  const now = new Date().toISOString();
  const orderId = existing?.id || docRef(COLLECTIONS.clothingOrders).id;
  const version = Number(existing?.version || 0) + 1;
  const paidCents = await paidCentsForOrder(existing?.id || "");
  const status = mode === "bozza" ? "bozza" : existing && orderStage(existing.status) === "pronto_ritiro" ? "pronto_ritiro" : "ordinato";
  const order: Record<string, any> = {
    ...(existing || {}),
    id: orderId,
    campaignId: campaign.id,
    memberId: member.id,
    orderNumber: existing?.orderNumber || makeOrderNumber(),
    status,
    paymentStatus: paymentStatusFor(built.totalCents, paidCents, mode),
    totalCents: built.totalCents,
    pieces: built.pieces,
    notes: String(input.notes || "").trim().slice(0, 2000),
    version,
    submittedAt: mode === "inviato" ? existing?.submittedAt || now : existing?.submittedAt || null,
    savedAt: now,
    updatedAt: now,
    createdAt: existing?.createdAt || now,
    createdByStaff: existing?.createdByStaff ?? actorKind === "staff",
    lastModifiedBy: actor.uid,
    lastModifiedByName: actor.displayName || actor.email || "",
    lastModifiedByKind: actorKind,
    ...(input.reason ? { lastChangeReason: String(input.reason).slice(0, 500) } : {}),
  };
  const items = built.lines.map((line) => ({ ...line, orderId, createdAt: now, updatedAt: now }));
  const before = existing ? orderVersionSnapshot(existing, existingItems) : null;
  const after = orderVersionSnapshot(order, items);
  const summary = orderChangeSummary(before, after);

  const batch = getBatch();
  const { id: _orderId, ...orderData } = order;
  batch.set(docRef(COLLECTIONS.clothingOrders, orderId), orderData, existing ? { guardUpdatedAt: existing.updatedAt || null } : undefined);
  for (const item of existingItems) batch.delete(docRef(COLLECTIONS.orderItems, item.id));
  for (const item of items) batch.set(docRef(COLLECTIONS.orderItems), item);
  batch.set(docRef(COLLECTIONS.orderVersions), {
    orderId,
    campaignId: campaign.id,
    memberId: member.id,
    version,
    actorUserId: actor.uid,
    actorName: actor.displayName || actor.email || "",
    actorKind,
    mode,
    reason: String(input.reason || "").slice(0, 500),
    summary,
    before,
    after,
    createdAt: now,
  });
  await batch.commit();

  await logAudit({
    actorUserId: actor.uid,
    actorName: actor.displayName || actor.email || "",
    action: existing ? "ordine.modifica" : "ordine.crea",
    entityType: "clothing_order",
    entityId: orderId,
    summary: `${existing ? "Modificato" : "Creato"} ordine ${order.orderNumber} v${version}: ${summary}`,
    metadata: { campaignId: campaign.id, memberId: member.id, version, mode, actorKind },
  });
  return { order, items, created: !existing, summary };
}

export async function cancelClothingOrder(input: {
  actor: OrderActor;
  order: any;
  reason: string;
}): Promise<{ order: any; items: any[]; summary: string }> {
  const reason = String(input.reason || "").trim();
  if (!reason) throw new Error("Indica il motivo dell'annullamento.");
  const check = staffCanEditOrder(input.order);
  if (!check.ok) throw new Error(check.reason);
  const items = await listAllDocs(COLLECTIONS.orderItems, [where("orderId", "==", input.order.id)], null, 1000);
  const now = new Date().toISOString();
  const version = Number(input.order.version || 1) + 1;
  const order = {
    ...input.order,
    status: "annullato",
    version,
    cancelledAt: now,
    cancelledBy: input.actor.uid,
    cancelReason: reason.slice(0, 500),
    updatedAt: now,
    lastModifiedBy: input.actor.uid,
    lastModifiedByName: input.actor.displayName || input.actor.email || "",
    lastModifiedByKind: "staff",
  };
  const before = orderVersionSnapshot(input.order, items);
  const after = orderVersionSnapshot(order, items);
  const summary = `Ordine annullato: ${reason}`;
  const batch = getBatch();
  const { id: _cancelOrderId, ...cancelOrderData } = order;
  batch.set(docRef(COLLECTIONS.clothingOrders, order.id), cancelOrderData, { guardUpdatedAt: input.order.updatedAt || null });
  batch.set(docRef(COLLECTIONS.orderVersions), {
    orderId: order.id,
    campaignId: order.campaignId,
    memberId: order.memberId,
    version,
    actorUserId: input.actor.uid,
    actorName: input.actor.displayName || input.actor.email || "",
    actorKind: "staff",
    mode: "annullato",
    reason: reason.slice(0, 500),
    summary,
    before,
    after,
    createdAt: now,
  });
  await batch.commit();
  await logAudit({
    actorUserId: input.actor.uid,
    actorName: input.actor.displayName || input.actor.email || "",
    action: "ordine.annulla",
    entityType: "clothing_order",
    entityId: order.id,
    summary: `Annullato ordine ${order.orderNumber || order.id}: ${reason}`,
    metadata: { campaignId: order.campaignId, memberId: order.memberId, version },
  });
  return { order, items, summary };
}

async function memberChannels(member: any): Promise<ChannelKey[]> {
  const channels: ChannelKey[] = ["inapp", "email"];
  if (!member?.userId) return ["email"];
  const [telegram, push] = await Promise.all([
    getDoc(COLLECTIONS.telegramLinks, member.userId).catch(() => null),
    listDocs(COLLECTIONS.pushSubscriptions, [where("userId", "==", member.userId), where("active", "==", true)], null, 5).catch(() => []),
  ]);
  if (telegram?.active && telegram?.chatId) channels.push("telegram");
  if (push.length) channels.push("push");
  return channels;
}

export async function clothingStaffRecipients(excludeUserId = ""): Promise<Recipient[]> {
  const [userRoles, rolePermissions, roles, users] = await Promise.all([
    listAllDocs(COLLECTIONS.userRoles, [], null, 2000).catch(() => []),
    listAllDocs(COLLECTIONS.rolePermissions, [], null, 3000).catch(() => []),
    listAllDocs(COLLECTIONS.roles, [], null, 500).catch(() => []),
    listAllDocs(COLLECTIONS.users, [], null, 2000).catch(() => []),
  ]);
  const configured = roles.length > 0 || rolePermissions.length > 0;
  const allowedRoles = new Set<string>(["admin"]);
  if (configured) {
    for (const row of rolePermissions) {
      if (row.permission === "clothing.manage" || row.permission === "*") allowedRoles.add(String(row.roleId));
    }
  } else {
    allowedRoles.add("vestiario");
  }
  const usersById = new Map(users.map((u) => [u.id, u]));
  const byUser = new Map<string, Recipient>();
  for (const row of userRoles) {
    if (!allowedRoles.has(String(row.roleId)) || !row.userId || row.userId === excludeUserId) continue;
    const user = usersById.get(row.userId);
    const email = normalizeEmail(row.userEmail || user?.email);
    byUser.set(String(row.userId), {
      type: "user",
      id: String(row.userId),
      userId: String(row.userId),
      name: row.userName || user?.displayName || email || "Staff vestiario",
      email,
    });
  }
  return [...byUser.values()];
}

async function deliveryStatus(messageId: string): Promise<{ status: string; queued: number; sent: number; failed: number; channels: string[] }> {
  const deliveries = await listAllDocs(COLLECTIONS.messageDeliveries, [where("messageId", "==", messageId)], null, 200).catch(() => []);
  const sent = deliveries.filter((d) => d.status === "inviata").length;
  const failed = deliveries.filter((d) => d.status === "fallita" || d.status === "saltata").length;
  const queued = deliveries.filter((d) => d.status === "in_coda" || d.status === "in_corso").length;
  return {
    status: !deliveries.length ? "non_configurata" : queued ? "in_coda" : failed && sent ? "parziale" : failed ? "fallita" : "inviata",
    queued,
    sent,
    failed,
    channels: [...new Set(deliveries.map((d) => String(d.channel)))],
  };
}

/**
 * Conferma personale al socio + avviso aggregato staff. Non lancia mai:
 * l'ordine resta salvato e lo stato notifica è visibile/riprovabile.
 */
export async function notifyClothingOrder(input: {
  actor: OrderActor;
  actorKind: OrderActorKind;
  member: any;
  campaign: any;
  order: any;
  items: any[];
  actionLabel: string;
  notifyStaff?: boolean;
  preserveOrderUpdatedAt?: boolean;
}): Promise<Record<string, any>> {
  const now = new Date().toISOString();
  try {
    const base = await getBaseUrl().catch(() => "");
    const link = `${base}/area/vestiario/${input.campaign.id}`;
    const catalog = await loadOrderCatalog(input.campaign.id).catch(() => []);
    const displayItems = enrichOrderItems(input.items, catalog);
    const text = orderNotificationText({
      campaignName: input.campaign.name,
      order: input.order,
      items: displayItems,
      actionLabel: input.actionLabel,
      link,
    });
    const channels = await memberChannels(input.member);
    const memberResult = await queueBulkMessage({
      title: text.title,
      subject: text.title,
      bodyMd: text.bodyMd,
      category: "servizio",
      channels,
      recipients: memberRecipients(input.member),
      audience: { kind: "clothing_order", orderId: input.order.id, memberId: input.member.id, campaignId: input.campaign.id },
      createdBy: input.actor.uid,
      processNow: true,
      link: `/area/vestiario/${input.campaign.id}`,
      entityType: "clothing_order",
      entityId: input.order.id,
    });

    let staffMessageId = "";
    let staffQueued = 0;
    if (input.notifyStaff !== false && !orderIsDraft(input.order)) {
      const staff = await clothingStaffRecipients(input.actor.uid);
      if (staff.length) {
        const totals = campaignOrderTotals([input.order], displayItems);
        const staffText = [
          `Campagna **${input.campaign.name || "Vestiario"}**: ordine ${input.order.orderNumber || ""} ${input.actionLabel.toLowerCase()}.`,
          `Socio: **${fullName(input.member)}** · ${totals.pieces} pezzi · totale ${euro(input.order.totalCents)} · versione ${Number(input.order.version || 1)}.`,
          "",
          `[Apri gestione vestiario](${base}/gestione/vestiario?campagna=${encodeURIComponent(input.campaign.id)})`,
        ].join("\n");
        const staffResult = await queueBulkMessage({
          title: `Vestiario · ${input.actionLabel}`,
          subject: `Vestiario · ${input.actionLabel} ${input.order.orderNumber || ""}`,
          bodyMd: staffText,
          category: "servizio",
          channels: ["inapp", "email"],
          recipients: staff,
          audience: { kind: "clothing_order_staff", orderId: input.order.id, campaignId: input.campaign.id },
          createdBy: input.actor.uid,
          processNow: true,
          link: `/gestione/vestiario?campagna=${encodeURIComponent(input.campaign.id)}`,
          entityType: "clothing_order",
          entityId: input.order.id,
        });
        staffMessageId = staffResult.messageId;
        staffQueued = staffResult.queued;
      }
    }

    const status = await deliveryStatus(memberResult.messageId);
    const notificationStatus = {
      status: status.status,
      messageId: memberResult.messageId,
      staffMessageId,
      queued: memberResult.queued + staffQueued,
      sent: status.sent,
      failed: status.failed,
      channels: status.channels,
      updatedAt: now,
      error: "",
    };
    await updateDoc(COLLECTIONS.clothingOrders, input.order.id, {
      notificationStatus,
      ...(input.preserveOrderUpdatedAt ? {} : { updatedAt: now }),
    }).catch(() => undefined);
    return notificationStatus;
  } catch (error) {
    const notificationStatus = {
      status: "fallita",
      messageId: input.order?.notificationStatus?.messageId || "",
      staffMessageId: input.order?.notificationStatus?.staffMessageId || "",
      queued: 0,
      sent: 0,
      failed: 1,
      channels: [],
      updatedAt: now,
      error: getErrorMessage(error).slice(0, 500),
    };
    await updateDoc(COLLECTIONS.clothingOrders, input.order.id, {
      notificationStatus,
      ...(input.preserveOrderUpdatedAt ? {} : { updatedAt: now }),
    }).catch(() => undefined);
    return notificationStatus;
  }
}

/** Anteprima canali conferma socio secondo collegamenti reali. */
export async function clothingOrderConfirmationPreview(member: any) {
  if (!member?.userId) return orderConfirmationChannels({ member });
  const [telegram, push] = await Promise.all([
    getDoc(COLLECTIONS.telegramLinks, member.userId).catch(() => null),
    listDocs(COLLECTIONS.pushSubscriptions, [where("userId", "==", member.userId), where("active", "==", true)], null, 5).catch(() => []),
  ]);
  return orderConfirmationChannels({
    member,
    telegramLinked: Boolean(telegram?.active && telegram?.chatId),
    pushActive: push.length > 0,
  });
}

/**
 * Invia/rinvia conferma al solo socio senza modificare righe, totale,
 * stato o versione dell'ordine. Audit dedicato; retry tramite stato
 * notifica esistente o nuovo invio manuale.
 */
export async function sendClothingOrderConfirmation(input: {
  actor: OrderActor;
  order: any;
}): Promise<Record<string, any>> {
  const order = input.order;
  if (!order?.id) throw new Error("Ordine non trovato.");
  if (orderIsDraft(order)) throw new Error("Ordine in bozza: invia prima l'ordine, poi la conferma al socio.");
  if (orderStage(order.status) === "annullato") throw new Error("Ordine annullato: conferma non inviabile.");
  const [member, campaign, items] = await Promise.all([
    getDoc(COLLECTIONS.members, order.memberId),
    getDoc(COLLECTIONS.orderCampaigns, order.campaignId),
    listAllDocs(COLLECTIONS.orderItems, [where("orderId", "==", order.id)], null, 1000),
  ]);
  if (!member) throw new Error("Socio non trovato.");
  if (!campaign) throw new Error("Campagna ordini non trovata.");
  if (!orderPieces(items)) throw new Error("Ordine senza righe: conferma non inviabile.");
  const channels = await clothingOrderConfirmationPreview(member);
  if (!channels.some((channel) => channel.available)) {
    throw new Error("Nessun canale disponibile per il socio: email mancante e account non collegato.");
  }
  const notification = await notifyClothingOrder({
    actor: input.actor,
    actorKind: "staff",
    member,
    campaign,
    order,
    items,
    actionLabel: "Conferma ordine vestiario",
    notifyStaff: false,
    preserveOrderUpdatedAt: true,
  });
  await logAudit({
    actorUserId: input.actor.uid,
    actorName: input.actor.displayName || input.actor.email || "",
    action: "ordine.conferma-inviata",
    entityType: "clothing_order",
    entityId: order.id,
    summary: `Conferma ordine ${order.orderNumber || order.id} inviata al socio: ${notification.status} (${(notification.channels || []).join(", ") || "nessun canale"})`,
    metadata: {
      campaignId: order.campaignId,
      memberId: order.memberId,
      notificationStatus: notification.status,
      channels: notification.channels || [],
      messageId: notification.messageId || "",
    },
  });
  return notification;
}

export async function retryClothingOrderNotification(order: any): Promise<Record<string, any>> {
  const messageIds = [order?.notificationStatus?.messageId, order?.notificationStatus?.staffMessageId].filter(Boolean);
  if (!messageIds.length) {
    const [member, campaign, items] = await Promise.all([
      getDoc(COLLECTIONS.members, order.memberId),
      getDoc(COLLECTIONS.orderCampaigns, order.campaignId),
      listAllDocs(COLLECTIONS.orderItems, [where("orderId", "==", order.id)], null, 500),
    ]);
    if (!member || !campaign) throw new Error("Socio o campagna non trovati per riprovare la notifica.");
    return notifyClothingOrder({
      actor: { uid: "sistema", displayName: "Sistema" },
      actorKind: "staff",
      member,
      campaign,
      order,
      items,
      actionLabel: "Conferma ordine vestiario",
      notifyStaff: false,
    });
  }
  for (const messageId of messageIds) {
    const deliveries = await listAllDocs(COLLECTIONS.messageDeliveries, [where("messageId", "==", messageId)], null, 200);
    for (const delivery of deliveries) {
      if (delivery.status === "fallita" || delivery.status === "saltata") {
        await updateDoc(COLLECTIONS.messageDeliveries, delivery.id, { status: "in_coda", attempts: 0, lastError: "" });
      }
    }
  }
  await processQueue(60).catch(() => undefined);
  const status = await deliveryStatus(messageIds[0]);
  const notificationStatus = {
    ...(order.notificationStatus || {}),
    status: status.status,
    sent: status.sent,
    failed: status.failed,
    channels: status.channels,
    updatedAt: new Date().toISOString(),
    error: "",
  };
  await updateDoc(COLLECTIONS.clothingOrders, order.id, { notificationStatus, updatedAt: notificationStatus.updatedAt });
  return notificationStatus;
}

export type OrderDocumentFormat = "xlsx" | "csv" | "pdf";
export type GeneratedOrderDocument = {
  kind: OrderDocumentKind;
  format: OrderDocumentFormat;
  name: string;
  contentType: string;
  buffer: Buffer;
  sizeBytes: number;
  sha256: string;
};

const FORMAT_META: Record<OrderDocumentFormat, { contentType: string; extension: string }> = {
  xlsx: { contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", extension: "xlsx" },
  csv: { contentType: "text/csv", extension: "csv" },
  pdf: { contentType: "application/pdf", extension: "pdf" },
};

export async function loadCampaignOrderData(campaignId: string) {
  const [campaign, orders, items, members, catalog] = await Promise.all([
    getDoc(COLLECTIONS.orderCampaigns, campaignId),
    listAllDocs(COLLECTIONS.clothingOrders, [where("campaignId", "==", campaignId)], null, 3000),
    listAllDocs(COLLECTIONS.orderItems, [], null, 10000),
    listAllDocs(COLLECTIONS.members, [], null, 5000),
    loadOrderCatalog(campaignId),
  ]);
  if (!campaign) throw new Error("Campagna ordini non trovata.");
  const orderIds = new Set(orders.map((o) => o.id));
  return { campaign, orders, items: items.filter((item) => orderIds.has(item.orderId)), members, catalog };
}

export async function generateOrderDocuments(input: {
  campaign: any;
  orders: any[];
  items: any[];
  members: any[];
  catalog?: OrderCatalogEntry[];
  kinds: OrderDocumentKind[];
  formats: OrderDocumentFormat[];
  generatedAt?: string;
}): Promise<GeneratedOrderDocument[]> {
  const generatedAt = input.generatedAt || new Date().toISOString();
  const sectionsByKind = buildOrderDocumentSections({ ...input, generatedAt });
  const stamp = generatedAt.replace(/[:.]/g, "-").slice(0, 19);
  const campaignSlug = slugify(input.campaign?.name || "vestiario") || "vestiario";
  const documents: GeneratedOrderDocument[] = [];
  for (const kind of input.kinds) {
    const sections = sectionsByKind[kind];
    for (const format of input.formats) {
      let buffer: Buffer;
      if (format === "xlsx") {
        buffer = await buildXlsxWorkbook(sections.map((section) => ({
          name: section.title.slice(0, 31),
          columns: section.columns,
          rows: section.rows,
        })));
      } else if (format === "csv") {
        buffer = Buffer.from(`\uFEFF${toSectionedCsv(sections)}`, "utf8");
      } else {
        buffer = buildOrderPdf(`${ORDER_DOCUMENT_LABELS[kind]} · ${input.campaign?.name || "Vestiario"}`, sections);
      }
      documents.push({
        kind,
        format,
        name: `${campaignSlug}-${kind}-${stamp}.${FORMAT_META[format].extension}`,
        contentType: FORMAT_META[format].contentType,
        buffer,
        sizeBytes: buffer.length,
        sha256: createHash("sha256").update(buffer).digest("hex"),
      });
    }
  }
  return documents;
}

/**
 * Snapshot privato versionato dei documenti campagna. Le sezioni restano nel
 * metadato: download protetto possibile anche se upload bucket fallisce/demo;
 * in produzione i file sono caricati nel bucket privato.
 */
export async function createOrderSnapshot(input: {
  actor: OrderActor;
  campaignId: string;
  reason: string;
  kinds?: OrderDocumentKind[];
  formats?: OrderDocumentFormat[];
  orderId?: string;
  prepared?: {
    data: Awaited<ReturnType<typeof loadCampaignOrderData>>;
    generatedAt: string;
    documents: GeneratedOrderDocument[];
  };
}): Promise<any> {
  const data = input.prepared?.data || await loadCampaignOrderData(input.campaignId);
  const generatedAt = input.prepared?.generatedAt || new Date().toISOString();
  const kinds = input.kinds?.length ? input.kinds : (["completo"] as OrderDocumentKind[]);
  // Decisione Filippo: snapshot solo Excel + PDF completi; mai CSV nello snapshot.
  const formats = [...ORDER_SNAPSHOT_FORMATS] as OrderDocumentFormat[];
  const preparedDocuments = input.prepared?.documents.filter((document) => formats.includes(document.format));
  const preparedFormats = new Set(preparedDocuments?.map((document) => document.format));
  const documents = preparedDocuments?.length && formats.every((format) => preparedFormats.has(format))
    ? preparedDocuments
    : await generateOrderDocuments({ ...data, kinds, formats, generatedAt });
  const sectionsByKind = buildOrderDocumentSections({ ...data, generatedAt });
  const totals = campaignOrderTotals(data.orders, data.items);
  const files: any[] = [];
  let uploadError = "";
  for (const document of documents) {
    let fileId = "";
    try {
      const uploaded = await uploadPrivateFile(document.buffer, document.name, document.contentType);
      fileId = uploaded.fileId;
    } catch (error) {
      uploadError = getErrorMessage(error).slice(0, 500);
    }
    files.push({
      kind: document.kind,
      format: document.format,
      name: document.name,
      contentType: document.contentType,
      sizeBytes: document.sizeBytes,
      sha256: document.sha256,
      fileId,
    });
  }
  const snapshotId = await createDoc(COLLECTIONS.orderSnapshots, {
    campaignId: input.campaignId,
    campaignName: data.campaign.name || "",
    reason: String(input.reason || "manuale").slice(0, 300),
    generatedAt,
    createdBy: input.actor.uid,
    createdByName: input.actor.displayName || input.actor.email || "",
    totals,
    files,
    sectionsByKind,
    status: uploadError ? "parziale" : "pronto",
    uploadError,
  });
  const snapshot = await getDoc(COLLECTIONS.orderSnapshots, snapshotId);
  await updateDoc(COLLECTIONS.orderCampaigns, input.campaignId, {
    lastSnapshotId: snapshotId,
    lastSnapshotAt: generatedAt,
    lastSnapshotReason: String(input.reason || "manuale").slice(0, 300),
    updatedAt: generatedAt,
  }).catch(() => undefined);
  if (input.orderId) {
    await updateDoc(COLLECTIONS.clothingOrders, input.orderId, {
      snapshotStatus: { status: uploadError ? "parziale" : "pronto", snapshotId, updatedAt: generatedAt, error: uploadError },
      updatedAt: generatedAt,
    }).catch(() => undefined);
  }
  await logAudit({
    actorUserId: input.actor.uid,
    actorName: input.actor.displayName || input.actor.email || "",
    action: "vestiario.snapshot",
    entityType: "order_campaign",
    entityId: input.campaignId,
    summary: `Snapshot documenti ${data.campaign.name || input.campaignId}: ${totals.orders} ordini, ${totals.pieces} pezzi, ${euro(totals.totalCents)} (${input.reason})`,
    metadata: { snapshotId, files: files.length, status: uploadError ? "parziale" : "pronto" },
  });
  return snapshot;
}

export async function safeOrderSnapshot(input: Parameters<typeof createOrderSnapshot>[0]): Promise<any | null> {
  try {
    return await createOrderSnapshot(input);
  } catch (error) {
    console.warn("[vestiario] snapshot:", getErrorMessage(error));
    if (input.orderId) {
      await updateDoc(COLLECTIONS.clothingOrders, input.orderId, {
        snapshotStatus: { status: "fallita", updatedAt: new Date().toISOString(), error: getErrorMessage(error).slice(0, 500) },
      }).catch(() => undefined);
    }
    return null;
  }
}

/** Snapshot automatico una sola volta quando la campagna risulta chiusa. */
export async function snapshotClosedCampaigns(): Promise<{ checked: number; created: number; errors: string[] }> {
  const campaigns = await listAllDocs(COLLECTIONS.orderCampaigns, [], null, 500).catch(() => []);
  let created = 0;
  const errors: string[] = [];
  for (const campaign of campaigns) {
    const status = campaignEffectiveStatus(campaign);
    if (!["closed", "completed"].includes(status) || campaign.closedSnapshotId) continue;
    try {
      const snapshot = await createOrderSnapshot({
        actor: { uid: "sistema", displayName: "Sistema" },
        campaignId: campaign.id,
        reason: "chiusura campagna",
      });
      await updateDoc(COLLECTIONS.orderCampaigns, campaign.id, {
        closedSnapshotId: snapshot.id,
        closedSnapshotAt: snapshot.generatedAt,
        updatedAt: new Date().toISOString(),
      });
      created++;
    } catch (error) {
      errors.push(getErrorMessage(error).slice(0, 300));
    }
  }
  return { checked: campaigns.length, created, errors };
}

export async function emailOrderDocuments(input: {
  actor: OrderActor;
  campaignId: string;
  to: string;
  recipientName?: string;
  subject: string;
  bodyMd: string;
  kinds: OrderDocumentKind[];
  formats: OrderDocumentFormat[];
}): Promise<{ snapshot: any; documents: GeneratedOrderDocument[] }> {
  const to = normalizeEmail(input.to);
  if (!to || !to.includes("@")) throw new Error("Indirizzo email destinatario non valido.");
  const data = await loadCampaignOrderData(input.campaignId);
  const generatedAt = new Date().toISOString();
  // Privacy: completo solo all'operatore che invia; a qualsiasi altro
  // destinatario (distributore/esterno) solo aggregato senza nomi soci.
  const actorEmail = normalizeEmail(input.actor.email || "");
  const completeForActor = Boolean(actorEmail && to === actorEmail);
  const kinds = [completeForActor ? "completo" : "distributore"] as OrderDocumentKind[];
  const formats = ["xlsx", "pdf"] as OrderDocumentFormat[];
  const documents = await generateOrderDocuments({
    ...data,
    kinds,
    formats,
    generatedAt,
  });
  const snapshot = await createOrderSnapshot({
    actor: input.actor,
    campaignId: input.campaignId,
    reason: `invio email a ${to}`,
    kinds,
    formats,
    prepared: { data, generatedAt, documents },
  });
  const base = await getBaseUrl().catch(() => "");
  const bodyMd = `${input.bodyMd.trim()}\n\nDocumenti allegati: ${documents.map((d) => d.name).join(", ")}.\nSnapshot: ${snapshot.id} · generato ${snapshot.generatedAt}.`;
  await sendEmailNow({
    to,
    name: input.recipientName || to,
    subject: input.subject.trim().slice(0, 180) || `Ordini vestiario · ${data.campaign.name || "Pedale Bellariese"}`,
    html: emailLayout({ title: input.subject.trim() || "Ordini vestiario", bodyMd, baseUrl: base }),
    text: markdownToText(bodyMd),
    fileAttachments: documents.map((document) => ({
      name: document.name,
      contentBase64: document.buffer.toString("base64"),
      contentType: document.contentType,
    })),
  });
  await updateDoc(COLLECTIONS.orderSnapshots, snapshot.id, {
    emailedTo: to,
    emailedAt: new Date().toISOString(),
    emailedBy: input.actor.uid,
    emailSubject: input.subject.trim().slice(0, 180),
  }).catch(() => undefined);
  await logAudit({
    actorUserId: input.actor.uid,
    actorName: input.actor.displayName || input.actor.email || "",
    action: "vestiario.documenti-email",
    entityType: "order_campaign",
    entityId: input.campaignId,
    summary: `Inviati ${documents.length} documenti vestiario a ${to} (snapshot ${snapshot.id})`,
    metadata: { snapshotId: snapshot.id, kinds, formats, attachments: documents.length, recipientScope: completeForActor ? "operatore" : "esterno-aggregato" },
  });
  return { snapshot, documents };
}

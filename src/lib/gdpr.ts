import "server-only";
import {
  getDoc,
  listAllDocs,
  where,
  orderBy,
  updateDoc,
  deleteDoc,
  COLLECTIONS,
} from "@/lib/data/db";
import { deleteStoredFile } from "@/lib/storage";
import { deleteAuthUser } from "@/lib/data/auth";
import { logAudit } from "./audit";
import { normalizeEmail } from "./utils";

export type MemberExport = {
  exported_at: string;
  member: Record<string, any>;
  memberships: any[];
  payments: any[];
  medical_certificates: any[];
  member_documents: any[];
  clothing_orders: any[];
  order_items: any[];
  event_registrations: any[];
  notifications: any[];
  telegram_link: Record<string, any> | null;
};

function safeRow(row: Record<string, any> | null | undefined): Record<string, any> | null {
  if (!row) return null;
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(row)) {
    if (key.startsWith("_") && key !== "id") continue;
    if (/fileId|userId|chatId|linkCode|invite|token|secret|password|recovery|endpoint|p256dh|auth/i.test(key)) continue;
    out[key] = value;
  }
  return out;
}

/** Esporta tutti i dati personali collegati a una scheda socio (diritto di accesso GDPR). */
export async function buildMemberExport(memberId: string): Promise<MemberExport> {
  const member = await getDoc(COLLECTIONS.members, memberId);
  if (!member) throw new Error("Socio non trovato.");
  const [memberships, payments, certs, docs, orders, registrations, notifications] = await Promise.all([
    listAllDocs(COLLECTIONS.memberships, [where("memberId", "==", memberId)], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.payments, [where("memberId", "==", memberId)], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.medicalCertificates, [where("memberId", "==", memberId)], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.memberDocuments, [where("memberId", "==", memberId)], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.clothingOrders, [where("memberId", "==", memberId)], null, 2000).catch(() => []),
    listAllDocs(COLLECTIONS.eventRegistrations, [where("memberId", "==", memberId)], null, 2000).catch(() => []),
    member.userId
      ? listAllDocs(COLLECTIONS.notifications, [where("userId", "==", member.userId)], null, 5000).catch(() => [])
      : Promise.resolve([]),
  ]);
  const orderItems: any[] = [];
  for (const order of orders) {
    const rows = await listAllDocs(COLLECTIONS.orderItems, [where("orderId", "==", order.id)], null, 500).catch(() => []);
    orderItems.push(...rows.map((r) => ({ ...safeRow(r), orderNumber: order.orderNumber || "" })));
  }
  const telegram = member.userId ? await getDoc(COLLECTIONS.telegramLinks, member.userId).catch(() => null) : null;
  return {
    exported_at: new Date().toISOString(),
    member: safeRow(member) || {},
    memberships: memberships.map(safeRow),
    payments: payments.map(safeRow),
    medical_certificates: certs.map((c) => ({
      ...safeRow(c),
      file_url_note: c.fileId ? "File disponibile su richiesta tramite la segreteria" : "",
    })),
    member_documents: docs.map((d) => ({
      ...safeRow(d),
      file_url_note: d.fileId ? "File disponibile su richiesta tramite la segreteria" : "",
    })),
    clothing_orders: orders.map(safeRow),
    order_items: orderItems,
    event_registrations: registrations.map(safeRow),
    notifications: notifications.map(safeRow),
    telegram_link: telegram ? safeRow(telegram) : null,
  };
}

/**
 * Anonimizza una scheda socio su richiesta di cancellazione (GDPR).
 * Rimuove dati anagrafici, file sanitari/documenti, account di accesso e
 * collegamenti; conserva solo i record contabili/associativi non identificativi.
 */
export async function anonymizeMember(
  memberId: string,
  actor: { userId?: string; name?: string },
): Promise<{ memberId: string; filesDeleted: number; accountDeleted: boolean }> {
  const member = await getDoc(COLLECTIONS.members, memberId);
  if (!member) throw new Error("Socio non trovato.");
  const oldEmail = normalizeEmail(member.email);
  const oldUserId = String(member.userId || "");
  const certs = await listAllDocs(COLLECTIONS.medicalCertificates, [where("memberId", "==", memberId)], null, 5000).catch(() => []);
  const docs = await listAllDocs(COLLECTIONS.memberDocuments, [where("memberId", "==", memberId)], null, 5000).catch(() => []);
  let filesDeleted = 0;
  for (const row of [...certs, ...docs]) {
    if (!row.fileId) continue;
    try {
      await deleteStoredFile(row.fileId);
      filesDeleted++;
    } catch (error) {
      console.warn("[gdpr] file:", error);
    }
  }
  for (const row of certs) {
    await deleteDoc(COLLECTIONS.medicalCertificates, row.id).catch(() => undefined);
  }
  for (const row of docs) {
    await deleteDoc(COLLECTIONS.memberDocuments, row.id).catch(() => undefined);
  }
  if (oldEmail) {
    const subs = await listAllDocs(COLLECTIONS.mailingSubscribers, [where("email", "==", oldEmail)], null, 100).catch(() => []);
    for (const sub of subs) {
      await updateDoc(COLLECTIONS.mailingSubscribers, sub.id, {
        email: `anonimo-${sub.id}@example.invalid`,
        firstName: "",
        lastName: "",
        status: "disiscritto",
        consent: false,
        unsubscribedAt: new Date().toISOString(),
      }).catch(() => undefined);
    }
  }
  let accountDeleted = false;
  if (oldUserId) {
    await deleteDoc(COLLECTIONS.telegramLinks, oldUserId).catch(() => undefined);
    const roleRows = await listAllDocs(COLLECTIONS.userRoles, [where("userId", "==", oldUserId)], null, 100).catch(() => []);
    for (const row of roleRows) {
      await deleteDoc(COLLECTIONS.userRoles, row.id).catch(() => undefined);
    }
    const pushes = await listAllDocs(COLLECTIONS.pushSubscriptions, [where("userId", "==", oldUserId)], null, 100).catch(() => []);
    for (const row of pushes) {
      await deleteDoc(COLLECTIONS.pushSubscriptions, row.id).catch(() => undefined);
    }
    try {
      await deleteAuthUser(oldUserId);
      accountDeleted = true;
    } catch (error: any) {
      if (error?.code === "auth/user-not-found") accountDeleted = true;
      else console.warn("[gdpr] account:", error);
    }
  }
  const suffix = memberId.replace(/[^a-zA-Z0-9]/g, "").slice(-6) || "000000";
  await updateDoc(COLLECTIONS.members, memberId, {
    userId: "",
    firstName: "Socio",
    lastName: `Anonimizzato ${suffix}`,
    fiscalCode: "",
    birthDate: "",
    gender: "",
    email: "",
    phone: "",
    address: "",
    city: "",
    province: "",
    postalCode: "",
    country: "",
    guardianName: "",
    guardianFiscalCode: "",
    guardianPhone: "",
    guardianEmail: "",
    guardians: [],
    emergencyName: "",
    emergencyPhone: "",
    jerseySize: "",
    tags: ["anonimizzato"],
    notes: "",
    socialFollows: {},
    prefs: JSON.stringify({ email_service: false, email_marketing: false, telegram: false, push: false, inapp: false }),
    status: "cessato",
    updatedAt: new Date().toISOString(),
  });
  await logAudit({
    actorUserId: actor.userId,
    actorName: actor.name || "Sistema",
    action: "socio.anonimizza",
    entityType: "member",
    entityId: memberId,
    summary: `Anonimizzato socio (${filesDeleted} file eliminati${accountDeleted ? ", account rimosso" : ""})`,
  });
  return { memberId, filesDeleted, accountDeleted };
}

/** Trova una scheda socio per email (utile per webhook email). */
export async function findMembersByEmail(email: string): Promise<Array<Record<string, any>>> {
  const normalized = normalizeEmail(email);
  if (!normalized) return [];
  return listAllDocs(COLLECTIONS.members, [where("email", "==", normalized)], null, 5).catch(() => []);
}

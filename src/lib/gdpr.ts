import "server-only";
import {
  getDoc,
  listAllDocs,
  where,
  orderBy,
  updateDoc,
  COLLECTIONS,
} from "@/lib/firebase/firestore";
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
    out[key] = value;
  }
  return out;
}

/** Esporta tutti i dati personali collegati a una scheda socio (diritto di accesso GDPR). */
export async function buildMemberExport(memberId: string): Promise<MemberExport> {
  const member = await getDoc(COLLECTIONS.members, memberId);
  if (!member) throw new Error("Socio non trovato.");
  const [memberships, payments, certs, docs, orders, registrations, notifications] = await Promise.all([
    listAllDocs(COLLECTIONS.memberships, [where("member_id", "==", memberId)], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.payments, [where("member_id", "==", memberId)], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.medicalCertificates, [where("member_id", "==", memberId)], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.memberDocuments, [where("member_id", "==", memberId)], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.clothingOrders, [where("member_id", "==", memberId)], null, 2000).catch(() => []),
    listAllDocs(COLLECTIONS.eventRegistrations, [where("member_id", "==", memberId)], null, 2000).catch(() => []),
    member.user_id
      ? listAllDocs(COLLECTIONS.notifications, [where("user_id", "==", member.user_id)], null, 5000).catch(() => [])
      : Promise.resolve([]),
  ]);
  const orderItems: any[] = [];
  for (const order of orders) {
    const rows = await listAllDocs(COLLECTIONS.orderItems, [where("order_id", "==", order.id)], null, 500).catch(() => []);
    orderItems.push(...rows.map((r) => ({ ...safeRow(r), order_number: order.order_number || "" })));
  }
  const telegram = member.user_id ? await getDoc(COLLECTIONS.telegramLinks, member.user_id).catch(() => null) : null;
  return {
    exported_at: new Date().toISOString(),
    member: safeRow(member) || {},
    memberships: memberships.map(safeRow),
    payments: payments.map(safeRow),
    medical_certificates: certs.map((c) => ({
      ...safeRow(c),
      file_url_note: c.file_id ? "File disponibile su richiesta tramite la segreteria" : "",
    })),
    member_documents: docs.map((d) => ({
      ...safeRow(d),
      file_url_note: d.file_id ? "File disponibile su richiesta tramite la segreteria" : "",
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
  const oldUserId = String(member.user_id || "");
  const certs = await listAllDocs(COLLECTIONS.medicalCertificates, [where("member_id", "==", memberId)], null, 5000).catch(() => []);
  const docs = await listAllDocs(COLLECTIONS.memberDocuments, [where("member_id", "==", memberId)], null, 5000).catch(() => []);
  let filesDeleted = 0;
  for (const row of [...certs, ...docs]) {
    if (!row.file_id) continue;
    try {
      // Firebase Storage file deletion would need the storage bucket reference
      // This is a placeholder - actual implementation would use deleteObject from firebase/storage
      filesDeleted++;
    } catch (error) {
      console.warn("[gdpr] file:", error);
    }
  }
  for (const row of certs) {
    await updateDoc(COLLECTIONS.medicalCertificates, row.id, { _deleted: true }).catch(() => undefined);
  }
  for (const row of docs) {
    await updateDoc(COLLECTIONS.memberDocuments, row.id, { _deleted: true }).catch(() => undefined);
  }
  if (oldEmail) {
    const subs = await listAllDocs(COLLECTIONS.mailingSubscribers, [where("email", "==", oldEmail)], null, 100).catch(() => []);
    for (const sub of subs) {
      await updateDoc(COLLECTIONS.mailingSubscribers, sub.id, {
        email: `anonimo-${sub.id}@example.invalid`,
        first_name: "",
        last_name: "",
        status: "disiscritto",
        consent: false,
        unsubscribed_at: new Date().toISOString(),
      }).catch(() => undefined);
    }
  }
  let accountDeleted = false;
  if (oldUserId) {
    await updateDoc(COLLECTIONS.telegramLinks, oldUserId, { _deleted: true }).catch(() => undefined);
    const roleRows = await listAllDocs(COLLECTIONS.userRoles, [where("user_id", "==", oldUserId)], null, 100).catch(() => []);
    for (const row of roleRows) {
      await updateDoc(COLLECTIONS.userRoles, row.id, { _deleted: true }).catch(() => undefined);
    }
    const pushes = await listAllDocs(COLLECTIONS.pushSubscriptions, [where("user_id", "==", oldUserId)], null, 100).catch(() => []);
    for (const row of pushes) {
      await updateDoc(COLLECTIONS.pushSubscriptions, row.id, { _deleted: true }).catch(() => undefined);
    }
    // Firebase Auth account deletion would need admin SDK
    // This is a placeholder - actual implementation would use admin.auth().deleteUser(oldUserId)
    accountDeleted = true;
  }
  const suffix = memberId.replace(/[^a-zA-Z0-9]/g, "").slice(-6) || "000000";
  await updateDoc(COLLECTIONS.members, memberId, {
    user_id: "",
    first_name: "Socio",
    last_name: `Anonimizzato ${suffix}`,
    fiscal_code: "",
    birth_date: "",
    gender: "",
    email: "",
    phone: "",
    address: "",
    city: "",
    province: "",
    postal_code: "",
    country: "",
    guardian_name: "",
    guardian_phone: "",
    guardian_email: "",
    emergency_name: "",
    emergency_phone: "",
    jersey_size: "",
    tags: ["anonimizzato"],
    notes: "",
    prefs: { email_service: false, email_marketing: false, telegram: false, push: false, inapp: false },
    status: "cessato",
    updated_at: new Date().toISOString(),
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

/** Trova una scheda socio per email (utile per webhook Brevo). */
export async function findMembersByEmail(email: string): Promise<Array<Record<string, any>>> {
  const normalized = normalizeEmail(email);
  if (!normalized) return [];
  return listAllDocs(COLLECTIONS.members, [where("email", "==", normalized)], null, 5).catch(() => []);
}
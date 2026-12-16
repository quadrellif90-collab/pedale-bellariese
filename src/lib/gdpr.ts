import "server-only";
import { Query } from "node-appwrite";
import {
  BUCKETS,
  adminUsers,
  deleteFileFromBucket,
  deleteRowSafe,
  getRowSafe,
  listAllRows,
  listRows,
  updateRow,
} from "./appwrite/server";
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
    if (key.startsWith("$") && key !== "$id" && key !== "$createdAt" && key !== "$updatedAt") continue;
    out[key] = value;
  }
  return out;
}

/** Esporta tutti i dati personali collegati a una scheda socio (diritto di accesso GDPR). */
export async function buildMemberExport(memberId: string): Promise<MemberExport> {
  const member = await getRowSafe("members", memberId);
  if (!member) throw new Error("Socio non trovato.");
  const [memberships, payments, certs, docs, orders, registrations, notifications] = await Promise.all([
    listAllRows("memberships", [Query.equal("member_id", [memberId])], 5000).catch(() => []),
    listAllRows("payments", [Query.equal("member_id", [memberId])], 5000).catch(() => []),
    listAllRows("medical_certificates", [Query.equal("member_id", [memberId])], 5000).catch(() => []),
    listAllRows("member_documents", [Query.equal("member_id", [memberId])], 5000).catch(() => []),
    listAllRows("clothing_orders", [Query.equal("member_id", [memberId])], 2000).catch(() => []),
    listAllRows("event_registrations", [Query.equal("member_id", [memberId])], 2000).catch(() => []),
    member.user_id ? listAllRows("notifications", [Query.equal("user_id", [member.user_id])], 5000).catch(() => []) : Promise.resolve([]),
  ]);
  const orderItems: any[] = [];
  for (const order of orders) {
    const rows = await listAllRows("order_items", [Query.equal("order_id", [order.$id])], 500).catch(() => []);
    orderItems.push(...rows.map((r) => ({ ...safeRow(r), order_number: order.order_number || "" })));
  }
  const telegram = member.user_id ? await getRowSafe("telegram_links", member.user_id).catch(() => null) : null;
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
  const member = await getRowSafe("members", memberId);
  if (!member) throw new Error("Socio non trovato.");
  const oldEmail = normalizeEmail(member.email);
  const oldUserId = String(member.user_id || "");
  const certs = await listAllRows("medical_certificates", [Query.equal("member_id", [memberId])], 5000).catch(() => []);
  const docs = await listAllRows("member_documents", [Query.equal("member_id", [memberId])], 5000).catch(() => []);
  let filesDeleted = 0;
  for (const row of [...certs, ...docs]) {
    if (!row.file_id) continue;
    try {
      await deleteFileFromBucket(BUCKETS.documents, row.file_id);
      filesDeleted++;
    } catch (error) {
      console.warn("[gdpr] file:", error);
    }
  }
  for (const row of certs) {
    await deleteRowSafe("medical_certificates", row.$id).catch(() => undefined);
  }
  for (const row of docs) {
    await deleteRowSafe("member_documents", row.$id).catch(() => undefined);
  }
  if (oldEmail) {
    const subs = await listAllRows("mailing_subscribers", [Query.equal("email", [oldEmail])], 100).catch(() => []);
    for (const sub of subs) {
      await updateRow("mailing_subscribers", sub.$id, {
        email: `anonimo-${sub.$id}@example.invalid`,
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
    await deleteRowSafe("telegram_links", oldUserId).catch(() => undefined);
    const roleRows = await listAllRows("user_roles", [Query.equal("user_id", [oldUserId])], 100).catch(() => []);
    for (const row of roleRows) await deleteRowSafe("user_roles", row.$id).catch(() => undefined);
    const pushes = await listAllRows("push_subscriptions", [Query.equal("user_id", [oldUserId])], 100).catch(() => []);
    for (const row of pushes) await deleteRowSafe("push_subscriptions", row.$id).catch(() => undefined);
    try {
      await adminUsers().delete(oldUserId);
      accountDeleted = true;
    } catch (error) {
      console.warn("[gdpr] eliminazione account:", error);
    }
  }
  const suffix = memberId.replace(/[^a-zA-Z0-9]/g, "").slice(-6) || "000000";
  await updateRow("members", memberId, {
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
    prefs: JSON.stringify({ email_service: false, email_marketing: false, telegram: false, push: false, inapp: false }),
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
  return listRows("members", [Query.equal("email", [normalized])], 5).catch(() => []);
}


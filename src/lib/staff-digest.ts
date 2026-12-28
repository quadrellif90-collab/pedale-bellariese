/**
 * Digest settimanale per lo staff: impostazioni, raccolta delle scadenze
 * (certificati, tesseramenti, quote, iscrizioni eventi, ordini vestiario),
 * scelta dei destinatari in base ai permessi e composizione del messaggio.
 * Funzioni pure senza accesso a Firestore: le usano il ciclo cron, la pagina
 * Comunicazioni (anteprima) e i test unitari.
 */

import { isOpenOrder } from "./clothing";
import { orderStage, orderStatusLabel } from "./domain";
import { membershipHasUnpaidBalance, summarizeMembershipInstallments } from "./membership-installments";
import { resolveRolePermissions } from "./role-permissions";
import {
  addDays,
  asDate,
  diffDays,
  euro,
  formatDate,
  formatDateTime,
  fullName,
  isValidEmail,
  normalizeEmail,
  todayInRome,
} from "./utils";

export const STAFF_DIGEST_RULE = "staff_weekly_digest";
export const STAFF_DIGEST_WINDOW_DAYS = 30;
export const STAFF_DIGEST_MAX_ITEMS = 10;

export const STAFF_DIGEST_SECTION_KEYS = ["certificates", "memberships", "dues", "events", "clothing"] as const;
export type StaffDigestSectionKey = (typeof STAFF_DIGEST_SECTION_KEYS)[number];

export const STAFF_DIGEST_SECTION_LABELS: Record<StaffDigestSectionKey, string> = {
  certificates: "Certificati in scadenza",
  memberships: "Tesseramenti in scadenza",
  dues: "Quote in scadenza",
  events: "Iscrizioni eventi",
  clothing: "Ordini vestiario",
};

/** Permessi pertinenti per ciascuna sezione del digest (almeno uno). */
export const STAFF_DIGEST_SECTION_PERMISSIONS: Record<StaffDigestSectionKey, string[]> = {
  certificates: ["certificates.verify"],
  memberships: ["memberships.manage"],
  dues: ["memberships.manage", "payments.manage"],
  events: ["events.manage"],
  clothing: ["clothing.manage"],
};

export type StaffDigestFrequency = "off" | "weekly";
export type StaffDigestSettings = { frequency: StaffDigestFrequency; day: number };

export const DEFAULT_STAFF_DIGEST_SETTINGS: StaffDigestSettings = { frequency: "off", day: 1 };

export const STAFF_DIGEST_WEEKDAYS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 1, label: "Lunedì" },
  { value: 2, label: "Martedì" },
  { value: 3, label: "Mercoledì" },
  { value: 4, label: "Giovedì" },
  { value: 5, label: "Venerdì" },
  { value: 6, label: "Sabato" },
  { value: 7, label: "Domenica" },
];

/** Normalizza le impostazioni del digest: frequenza `off`/`weekly` e giorno 1–7 (predefinito lunedì). */
export function normalizeStaffDigestSettings(raw: any = {}): StaffDigestSettings {
  const source = raw && typeof raw === "object" ? raw : {};
  const rawFrequency = String(source.staff_digest_frequency ?? source.frequency ?? "off").trim().toLowerCase();
  const frequency: StaffDigestFrequency = rawFrequency === "weekly" ? "weekly" : "off";
  const parsedDay = Math.trunc(Number(source.staff_digest_day ?? source.day ?? 1));
  const day = Number.isFinite(parsedDay) && parsedDay >= 1 && parsedDay <= 7 ? parsedDay : DEFAULT_STAFF_DIGEST_SETTINGS.day;
  return { frequency, day };
}

function cleanYmd(value: any): string {
  const raw = String(value ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "";
  const [y, m, d] = raw.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "";
  return raw;
}

/** Giorno della settimana ISO (1 lunedì – 7 domenica) per una data `YYYY-MM-DD`. */
export function isoWeekday(ymd: string): number {
  const day = cleanYmd(ymd);
  if (!day) return 0;
  const jsDay = new Date(`${day}T00:00:00Z`).getUTCDay();
  return jsDay === 0 ? 7 : jsDay;
}

/** Chiave della settimana ISO (`AAAA-Www`) per una data `YYYY-MM-DD`: usata per la deduplica settimanale. */
export function isoWeekKey(ymd: string): string {
  const day = cleanYmd(ymd);
  if (!day) return "";
  const date = new Date(`${day}T00:00:00Z`);
  const weekday = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - weekday);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** Vero se il digest è dovuto oggi: frequenza settimanale e giorno configurato. */
export function staffDigestDue(settings: StaffDigestSettings, today = todayInRome()): boolean {
  if (settings.frequency !== "weekly") return false;
  return isoWeekday(today) === settings.day;
}

export type StaffDigestCertificateItem = {
  memberId: string;
  memberName: string;
  expiresOn: string;
  daysLeft: number;
};

export type StaffDigestMembershipItem = {
  membershipId: string;
  memberId: string;
  memberName: string;
  seasonYear: string;
  membershipTypeName: string;
  validUntil: string;
  daysLeft: number;
};

export type StaffDigestDueItem = {
  membershipId: string;
  memberId: string;
  memberName: string;
  seasonYear: string;
  label: string;
  amountCents: number;
  dueDate: string;
  daysLeft: number;
};

export type StaffDigestEventItem = {
  eventId: string;
  title: string;
  startAt: string;
  confirmed: number;
  waitlist: number;
  unpaid: number;
};

export type StaffDigestClothingItem = {
  orderId: string;
  orderNumber: string;
  memberName: string;
  stage: "ordinato" | "pronto_ritiro";
  submittedAt: string;
  totalCents: number;
};

export type StaffDigestCounts = Record<StaffDigestSectionKey, number>;

export type StaffDigestData = {
  today: string;
  weekKey: string;
  windowEnd: string;
  counts: StaffDigestCounts;
  total: number;
  items: {
    certificates: StaffDigestCertificateItem[];
    memberships: StaffDigestMembershipItem[];
    dues: StaffDigestDueItem[];
    events: StaffDigestEventItem[];
    clothing: StaffDigestClothingItem[];
  };
};

export function emptyStaffDigestCounts(): StaffDigestCounts {
  return { certificates: 0, memberships: 0, dues: 0, events: 0, clothing: 0 };
}

export type BuildStaffDigestInput = {
  members?: any[];
  certificates?: any[];
  memberships?: any[];
  events?: any[];
  registrations?: any[];
  clothingOrders?: any[];
  today?: string;
};

function memberLabel(member: any, fallback = ""): string {
  const name = fullName(member || {}).trim();
  if (name) return name;
  const email = normalizeEmail(member?.email);
  return email || fallback || "Socio";
}

function inWindow(date: string, today: string, windowEnd: string): boolean {
  return Boolean(date) && date >= today && date <= windowEnd;
}

/** Raccoglie le voci del digest entro i prossimi 30 giorni (o da gestire) senza inviare nulla. */
export function buildStaffDigest(input: BuildStaffDigestInput = {}): StaffDigestData {
  const today = cleanYmd(input.today) || todayInRome();
  const windowEnd = addDays(today, STAFF_DIGEST_WINDOW_DAYS);
  const membersById: Record<string, any> = {};
  for (const member of input.members || []) {
    if (member?.id) membersById[String(member.id)] = member;
  }

  // Certificati: ultimo certificato approvato per socio, in scadenza nei prossimi 30 giorni.
  const latestApproved: Record<string, any> = {};
  for (const cert of input.certificates || []) {
    if (!cert || String(cert.reviewStatus ?? cert.review_status ?? "") !== "approvato") continue;
    const memberId = String(cert.memberId ?? cert.member_id ?? "").trim();
    const expiresOn = cleanYmd(cert.expiresOn ?? cert.expires_on);
    if (!memberId || !expiresOn) continue;
    const current = latestApproved[memberId];
    if (!current || expiresOn > cleanYmd(current.expiresOn ?? current.expires_on)) {
      latestApproved[memberId] = cert;
    }
  }
  const certificates: StaffDigestCertificateItem[] = [];
  for (const [memberId, cert] of Object.entries(latestApproved)) {
    const member = membersById[memberId];
    if (!member) continue;
    const expiresOn = cleanYmd(cert.expiresOn ?? cert.expires_on);
    if (!inWindow(expiresOn, today, windowEnd)) continue;
    certificates.push({
      memberId,
      memberName: memberLabel(member, memberId),
      expiresOn,
      daysLeft: diffDays(today, expiresOn),
    });
  }
  certificates.sort((a, b) => a.expiresOn.localeCompare(b.expiresOn) || a.memberName.localeCompare(b.memberName, "it"));

  // Tesseramenti attivi in scadenza nei prossimi 30 giorni.
  const memberships: StaffDigestMembershipItem[] = [];
  const dues: StaffDigestDueItem[] = [];
  for (const membership of input.memberships || []) {
    if (!membership || !membership.id) continue;
    const memberId = String(membership.memberId ?? membership.member_id ?? "").trim();
    const member = membersById[memberId];
    if (!member) continue;
    const memberName = memberLabel(member, memberId);
    const seasonYear = String(membership.seasonYear ?? membership.season_year ?? "").trim();
    const validUntil = cleanYmd(membership.validUntil ?? membership.valid_until);
    const status = String(membership.status || "").trim().toLowerCase();
    if (status === "attiva" && inWindow(validUntil, today, windowEnd)) {
      memberships.push({
        membershipId: String(membership.id),
        memberId,
        memberName,
        seasonYear,
        membershipTypeName: String(membership.membershipTypeName ?? membership.membership_type_name ?? "Tesseramento").trim() || "Tesseramento",
        validUntil,
        daysLeft: diffDays(today, validUntil),
      });
    }

    const summary = summarizeMembershipInstallments(membership, today);
    if (summary.hasPlan) {
      for (const row of summary.installments) {
        if (row.isPaid) continue;
        const dueDate = cleanYmd(row.dueDate);
        if (!inWindow(dueDate, today, windowEnd)) continue;
        dues.push({
          membershipId: String(membership.id),
          memberId,
          memberName,
          seasonYear,
          label: `Rata ${row.number}`,
          amountCents: row.amountCents,
          dueDate,
          daysLeft: diffDays(today, dueDate),
        });
      }
    } else if (membershipHasUnpaidBalance(membership, today) && inWindow(validUntil, today, windowEnd)) {
      const amountCents = Math.max(0, Math.round(Number(membership.feeCents ?? membership.fee_cents ?? 0) || 0));
      if (amountCents > 0) {
        dues.push({
          membershipId: String(membership.id),
          memberId,
          memberName,
          seasonYear,
          label: "Quota",
          amountCents,
          dueDate: validUntil,
          daysLeft: diffDays(today, validUntil),
        });
      }
    }
  }
  memberships.sort((a, b) => a.validUntil.localeCompare(b.validUntil) || a.memberName.localeCompare(b.memberName, "it"));
  dues.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.memberName.localeCompare(b.memberName, "it"));

  // Iscrizioni a eventi in programma nei prossimi 30 giorni con iscritti da gestire.
  const regsByEvent: Record<string, any[]> = {};
  for (const registration of input.registrations || []) {
    const eventId = String(registration?.eventId ?? registration?.event_id ?? "").trim();
    if (!eventId) continue;
    (regsByEvent[eventId] = regsByEvent[eventId] || []).push(registration);
  }
  const events: StaffDigestEventItem[] = [];
  for (const event of input.events || []) {
    if (!event || !event.id) continue;
    if (String(event.status || "").trim().toLowerCase() === "cancelled") continue;
    const startDate = asDate(event.startAt ?? event.start_at);
    if (!startDate) continue;
    const eventDay = todayInRome(startDate);
    if (!inWindow(eventDay, today, windowEnd)) continue;
    const feeCents = Math.max(0, Number(event.feeCents ?? event.fee_cents ?? 0) || 0);
    let confirmed = 0;
    let waitlist = 0;
    let unpaid = 0;
    for (const registration of regsByEvent[String(event.id)] || []) {
      const status = String(registration?.status || "").trim().toLowerCase();
      if (status === "annullata") continue;
      if (status === "lista_attesa") {
        waitlist++;
      } else if (status === "confermata") {
        confirmed++;
        const paymentStatus = String(registration?.paymentStatus ?? registration?.payment_status ?? "da_pagare").trim().toLowerCase();
        if (feeCents > 0 && paymentStatus !== "pagato" && paymentStatus !== "esente") unpaid++;
      }
    }
    if (confirmed + waitlist === 0) continue;
    events.push({
      eventId: String(event.id),
      title: String(event.title || "Evento"),
      startAt: String(event.startAt ?? event.start_at ?? ""),
      confirmed,
      waitlist,
      unpaid,
    });
  }
  events.sort((a, b) => a.startAt.localeCompare(b.startAt) || a.title.localeCompare(b.title, "it"));

  // Ordini di vestiario ancora da preparare o da consegnare.
  const clothing: StaffDigestClothingItem[] = [];
  for (const order of input.clothingOrders || []) {
    if (!order || !order.id || !isOpenOrder(order)) continue;
    const stage = orderStage(order.status);
    if (stage !== "ordinato" && stage !== "pronto_ritiro") continue;
    const memberId = String(order.memberId ?? order.member_id ?? "").trim();
    clothing.push({
      orderId: String(order.id),
      orderNumber: String(order.orderNumber ?? order.order_number ?? "").trim(),
      memberName: memberId ? memberLabel(membersById[memberId], memberId) : "Socio",
      stage,
      submittedAt: String(order.submittedAt ?? order.submitted_at ?? order.createdAt ?? ""),
      totalCents: Math.max(0, Math.round(Number(order.totalCents ?? order.total_cents ?? 0) || 0)),
    });
  }
  clothing.sort((a, b) => {
    const priority = (stage: string) => (stage === "pronto_ritiro" ? 0 : 1);
    return priority(a.stage) - priority(b.stage) || a.submittedAt.localeCompare(b.submittedAt) || a.orderNumber.localeCompare(b.orderNumber);
  });

  const counts: StaffDigestCounts = {
    certificates: certificates.length,
    memberships: memberships.length,
    dues: dues.length,
    events: events.length,
    clothing: clothing.length,
  };
  const total = STAFF_DIGEST_SECTION_KEYS.reduce((sum, key) => sum + counts[key], 0);
  return {
    today,
    weekKey: isoWeekKey(today),
    windowEnd,
    counts,
    total,
    items: { certificates, memberships, dues, events, clothing },
  };
}

/* ------------------------------ Destinatari staff ------------------------------ */

export type StaffDigestRecipient = {
  userId: string;
  name: string;
  email: string;
  sections: StaffDigestSectionKey[];
};

/** Sezioni del digest consentite dai permessi effettivi (l'amministratore le vede tutte). */
export function digestSectionsForPermissions(permissions: string[] = [], isAdmin = false): StaffDigestSectionKey[] {
  if (isAdmin) return [...STAFF_DIGEST_SECTION_KEYS];
  const granted = new Set((permissions || []).map((permission) => String(permission || "").trim()).filter(Boolean));
  return STAFF_DIGEST_SECTION_KEYS.filter((section) =>
    STAFF_DIGEST_SECTION_PERMISSIONS[section].some((permission) => granted.has(permission)),
  );
}

export type ResolveStaffDigestRecipientsInput = {
  userRoles?: any[];
  users?: any[];
  roleDefinitions?: any[] | null;
  rolePermissionRows?: any[] | null;
  bootstrapExpected?: boolean;
  readError?: any;
};

/**
 * Utenti staff con almeno un permesso pertinente al digest, deduplicati per email.
 * In caso di errore di lettura della configurazione restituisce nessun destinatario
 * (fail-closed); i preset valgono solo quando la configurazione è assente e il
 * bootstrap è previsto, come per i permessi di sessione.
 */
export function resolveStaffDigestRecipients(input: ResolveStaffDigestRecipientsInput = {}): StaffDigestRecipient[] {
  if (input.readError) return [];
  const usersById: Record<string, any> = {};
  for (const user of input.users || []) {
    if (user?.id) usersById[String(user.id)] = user;
  }
  const grouped = new Map<string, { userId: string; roles: Set<string>; email: string; name: string }>();
  for (const row of input.userRoles || []) {
    const userId = String(row?.userId ?? row?.user_id ?? "").trim();
    if (!userId) continue;
    let group = grouped.get(userId);
    if (!group) {
      group = { userId, roles: new Set<string>(), email: "", name: "" };
      grouped.set(userId, group);
    }
    const roleId = String(row?.roleId ?? row?.role_id ?? "").trim();
    if (roleId) group.roles.add(roleId);
    if (!group.email) group.email = normalizeEmail(row?.userEmail ?? row?.user_email);
    if (!group.name) group.name = String(row?.userName ?? row?.user_name ?? "").trim();
  }

  const recipients: StaffDigestRecipient[] = [];
  const byEmail = new Map<string, StaffDigestRecipient>();
  for (const group of grouped.values()) {
    const roles = Array.from(group.roles);
    const resolution = resolveRolePermissions({
      roles,
      roleDefinitions: input.roleDefinitions,
      rolePermissionRows: input.rolePermissionRows,
      bootstrapExpected: Boolean(input.bootstrapExpected),
    });
    if (resolution.error) continue;
    const userDoc = usersById[group.userId];
    const email = normalizeEmail(group.email || userDoc?.email);
    if (!isValidEmail(email)) continue;
    const name = group.name || String(userDoc?.displayName ?? "").trim() || email;
    const sections = digestSectionsForPermissions(resolution.permissions, roles.includes("admin"));
    if (!sections.length) continue;
    const existing = byEmail.get(email);
    if (existing) {
      existing.sections = STAFF_DIGEST_SECTION_KEYS.filter((key) => existing.sections.includes(key) || sections.includes(key));
      if (!existing.name || existing.name === existing.email) existing.name = name;
      continue;
    }
    const recipient: StaffDigestRecipient = { userId: group.userId, name, email, sections };
    byEmail.set(email, recipient);
    recipients.push(recipient);
  }
  return recipients.sort((a, b) => a.name.localeCompare(b.name, "it") || a.email.localeCompare(b.email));
}

/* ------------------------------- Composizione ------------------------------- */

export type StaffDigestMessage = {
  title: string;
  subject: string;
  bodyMd: string;
  sections: StaffDigestSectionKey[];
  totalItems: number;
};

function dueDateText(date: string, daysLeft: number): string {
  if (daysLeft === 0) return "oggi";
  if (daysLeft === 1) return "domani";
  return `il **${formatDate(date)}** (tra ${daysLeft} giorni)`;
}

function sectionBlock(section: StaffDigestSectionKey, data: StaffDigestData): string {
  const limit = STAFF_DIGEST_MAX_ITEMS;
  if (section === "certificates") {
    const items = data.items.certificates;
    const lines = items.slice(0, limit).map((item) => `- **${item.memberName}** — scade ${dueDateText(item.expiresOn, item.daysLeft)}`);
    if (items.length > limit) lines.push(`- …e altri ${items.length - limit} certificati in scadenza`);
    return `## Certificati in scadenza (prossimi ${STAFF_DIGEST_WINDOW_DAYS} giorni)\n\n${lines.join("\n")}\n\n[Apri Certificati](/gestione/certificati)`;
  }
  if (section === "memberships") {
    const items = data.items.memberships;
    const lines = items.slice(0, limit).map(
      (item) =>
        `- **${item.memberName}** — ${item.membershipTypeName}${item.seasonYear ? ` (${item.seasonYear})` : ""}, scade ${dueDateText(item.validUntil, item.daysLeft)}`,
    );
    if (items.length > limit) lines.push(`- …e altri ${items.length - limit} tesseramenti in scadenza`);
    return `## Tesseramenti in scadenza (prossimi ${STAFF_DIGEST_WINDOW_DAYS} giorni)\n\n${lines.join("\n")}\n\n[Apri Tesseramenti](/gestione/tesseramenti)`;
  }
  if (section === "dues") {
    const items = data.items.dues;
    const lines = items.slice(0, limit).map(
      (item) =>
        `- **${item.memberName}** — ${item.label}${item.seasonYear ? ` stagione ${item.seasonYear}` : ""} · ${euro(item.amountCents)} entro ${dueDateText(item.dueDate, item.daysLeft)}`,
    );
    if (items.length > limit) lines.push(`- …e altre ${items.length - limit} quote in scadenza`);
    return `## Quote in scadenza (prossimi ${STAFF_DIGEST_WINDOW_DAYS} giorni)\n\n${lines.join("\n")}\n\n[Apri Tesseramenti](/gestione/tesseramenti)`;
  }
  if (section === "events") {
    const items = data.items.events;
    const lines = items.slice(0, limit).map((item) => {
      const details = [`${item.confirmed} confermati`];
      if (item.waitlist) details.push(`${item.waitlist} in lista d'attesa`);
      if (item.unpaid) details.push(`${item.unpaid} quote da incassare`);
      return `- **${item.title}** — ${formatDateTime(item.startAt)} · ${details.join(", ")}`;
    });
    if (items.length > limit) lines.push(`- …e altri ${items.length - limit} eventi con iscrizioni`);
    return `## Iscrizioni eventi da gestire\n\n${lines.join("\n")}\n\n[Apri Eventi](/gestione/eventi)`;
  }
  const items = data.items.clothing;
  const ready = items.filter((item) => item.stage === "pronto_ritiro").length;
  const ordered = items.filter((item) => item.stage === "ordinato").length;
  const lines = items.slice(0, limit).map((item) => {
    const label = item.orderNumber || `Ordine ${item.orderId}`;
    const details = [item.memberName, orderStatusLabel(item.stage)];
    if (item.totalCents > 0) details.push(euro(item.totalCents));
    return `- **${label}** — ${details.join(" · ")}`;
  });
  if (items.length > limit) lines.push(`- …e altri ${items.length - limit} ordini da gestire`);
  return `## Ordini vestiario da gestire\n\n${items.length} ordini aperti: ${ready} pronti per il ritiro, ${ordered} da preparare.\n\n${lines.join("\n")}\n\n[Apri Vestiario](/gestione/vestiario)`;
}

/** Compone titolo, oggetto e testo Markdown del digest per le sezioni richieste. */
export function buildStaffDigestMessage(input: {
  data: StaffDigestData;
  sections?: StaffDigestSectionKey[];
  today?: string;
}): StaffDigestMessage {
  const data = input.data;
  const wanted = input.sections && input.sections.length ? input.sections : [...STAFF_DIGEST_SECTION_KEYS];
  const sections = STAFF_DIGEST_SECTION_KEYS.filter((key) => wanted.includes(key) && data.counts[key] > 0);
  const title = "Riepilogo settimanale dello staff";
  const subject = "Pedale Bellariese · riepilogo settimanale staff";
  const parts: string[] = [`Ecco il riepilogo settimanale del club al **${formatDate(input.today || data.today)}**.`];
  for (const section of sections) parts.push(sectionBlock(section, data));
  if (!sections.length) parts.push("Nessuna scadenza o attività da segnalare questa settimana.");
  const totalItems = sections.reduce((sum, key) => sum + data.counts[key], 0);
  return { title, subject, bodyMd: parts.join("\n\n"), sections, totalItems };
}

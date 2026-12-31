/**
 * Ricerca globale del gestionale: normalizzazione della query, filtro dei
 * risultati per sezione (soci, tesseramenti, eventi, iscrizioni eventi,
 * ordini, pagamenti, spese, fornitori, rimborsi, news, messaggi dal sito,
 * verbali, comunicazioni), limiti e permessi. Funzioni pure senza accesso a Firestore.
 */

import { registrationStatusLabel } from "./domain";
import { paymentReasonLabel } from "./exports";
import { meetingMinutesTypeLabel } from "./meeting-minutes";
import { normalizeReimbursement, reimbursementStatusLabel } from "./reimbursements";
import { normalizeSupplier } from "./suppliers";
import { fullName } from "./utils";

export const GLOBAL_SEARCH_LIMIT = 10;
export const GLOBAL_SEARCH_QUERY_MAX = 120;

export type GlobalSearchSectionKey =
  | "members"
  | "memberships"
  | "events"
  | "eventRegistrations"
  | "orders"
  | "payments"
  | "expenses"
  | "suppliers"
  | "reimbursements"
  | "news"
  | "contactMessages"
  | "meetingMinutes"
  | "communications";

export const GLOBAL_SEARCH_SECTIONS: ReadonlyArray<{
  key: GlobalSearchSectionKey;
  label: string;
  permission: string;
}> = [
  { key: "members", label: "Soci", permission: "members.read" },
  { key: "memberships", label: "Tesseramenti", permission: "memberships.manage" },
  { key: "events", label: "Eventi", permission: "events.manage" },
  { key: "eventRegistrations", label: "Iscrizioni eventi", permission: "events.manage" },
  { key: "orders", label: "Ordini", permission: "clothing.manage" },
  { key: "payments", label: "Pagamenti", permission: "payments.manage" },
  { key: "expenses", label: "Spese", permission: "payments.manage" },
  { key: "suppliers", label: "Fornitori", permission: "payments.manage" },
  { key: "reimbursements", label: "Rimborsi", permission: "payments.manage" },
  { key: "news", label: "News", permission: "content.manage" },
  { key: "contactMessages", label: "Messaggi dal sito", permission: "content.manage" },
  { key: "meetingMinutes", label: "Verbali", permission: "members.read" },
  { key: "communications", label: "Comunicazioni", permission: "communications.send" },
];

export type GlobalSearchMatches = {
  items: any[];
  total: number;
};

export type GlobalSearchSectionResult = {
  key: GlobalSearchSectionKey;
  label: string;
  items: any[];
  total: number;
};

export type GlobalSearchInput = {
  query?: any;
  permissions?: string[];
  isAdmin?: boolean;
  members?: any[];
  memberships?: any[];
  events?: any[];
  eventRegistrations?: any[];
  orders?: any[];
  payments?: any[];
  expenses?: any[];
  suppliers?: any[];
  reimbursements?: any[];
  news?: any[];
  contactMessages?: any[];
  meetingMinutes?: any[];
  communications?: any[];
  limit?: number;
};

export type GlobalSearchResult = {
  query: string;
  sections: GlobalSearchSectionResult[];
  total: number;
};

function normalizeText(value: any): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Normalizza la query di ricerca: minuscole, senza accenti, spazi compattati, lunghezza massima. */
export function normalizeSearchQuery(value: any): string {
  return normalizeText(value).slice(0, GLOBAL_SEARCH_QUERY_MAX).trim();
}

function queryTokens(query: string): string[] {
  const normalized = normalizeSearchQuery(query);
  return normalized ? normalized.split(" ").filter(Boolean) : [];
}

function matchesQuery(values: any[], query: string): boolean {
  const tokens = queryTokens(query);
  if (!tokens.length) return false;
  const haystack = normalizeText(values.filter((value) => value !== undefined && value !== null).join(" "));
  if (!haystack) return false;
  return tokens.every((token) => haystack.includes(token));
}

function cleanLimit(limit: any): number {
  const parsed = Math.trunc(Number(limit));
  if (!Number.isFinite(parsed) || parsed <= 0) return GLOBAL_SEARCH_LIMIT;
  return Math.min(50, parsed);
}

function sliceMatches<T>(rows: T[], limit: any): { items: T[]; total: number } {
  return { items: rows.slice(0, cleanLimit(limit)), total: rows.length };
}

function membersById(members: any[] = []): Record<string, any> {
  const map: Record<string, any> = {};
  for (const member of members || []) {
    if (member?.id) map[String(member.id)] = member;
  }
  return map;
}

/** Cerca soci per nome, cognome, codice fiscale o email. */
export function searchMembers(members: any[] = [], query: any, limit: any = GLOBAL_SEARCH_LIMIT): GlobalSearchMatches {
  if (!normalizeSearchQuery(query)) return { items: [], total: 0 };
  const matched = (members || [])
    .filter(
      (member) =>
        member?.id &&
        matchesQuery(
          [
            member.firstName,
            member.first_name,
            member.lastName,
            member.last_name,
            fullName(member),
            member.fiscalCode,
            member.fiscal_code,
            member.email,
          ],
          normalizeSearchQuery(query),
        ),
    )
    .sort((a, b) => fullName(a).localeCompare(fullName(b), "it"));
  return sliceMatches(matched, limit);
}

/** Cerca eventi per titolo o luogo (nome e indirizzo). */
export function searchEvents(events: any[] = [], query: any, limit: any = GLOBAL_SEARCH_LIMIT): GlobalSearchMatches {
  if (!normalizeSearchQuery(query)) return { items: [], total: 0 };
  const matched = (events || [])
    .filter(
      (event) =>
        event?.id &&
        matchesQuery([event.title, event.locationName, event.address], normalizeSearchQuery(query)),
    )
    .sort(
      (a, b) =>
        String(b.startAt || b.start_at || "").localeCompare(String(a.startAt || a.start_at || "")) ||
        String(a.title || "").localeCompare(String(b.title || ""), "it"),
    );
  return sliceMatches(matched, limit);
}

/** Cerca iscrizioni eventi per titolo dell'evento, nome del socio o stato dell'iscrizione. */
export function searchEventRegistrations(
  registrations: any[] = [],
  events: any[] = [],
  members: any[] = [],
  query: any,
  limit: any = GLOBAL_SEARCH_LIMIT,
): GlobalSearchMatches {
  if (!normalizeSearchQuery(query)) return { items: [], total: 0 };
  const eventsById: Record<string, any> = {};
  for (const event of events || []) {
    if (event?.id) eventsById[String(event.id)] = event;
  }
  const byId = membersById(members);
  const matched = (registrations || [])
    .filter((registration) => {
      if (!registration?.id) return false;
      const event = eventsById[String(registration.eventId ?? registration.event_id ?? "")];
      const member = byId[String(registration.memberId ?? registration.member_id ?? "")];
      return matchesQuery(
        [
          event?.title,
          registration.eventTitle,
          member ? fullName(member) : "",
          registration.memberName,
          registration.status,
          registrationStatusLabel(registration.status),
        ],
        normalizeSearchQuery(query),
      );
    })
    .sort(
      (a, b) =>
        String(b.registeredAt || b.registered_at || b.createdAt || b.created_at || "").localeCompare(
          String(a.registeredAt || a.registered_at || a.createdAt || a.created_at || ""),
        ) || String(a.id || "").localeCompare(String(b.id || "")),
    );
  return sliceMatches(matched, limit);
}

/** Cerca tesseramenti per stagione, tipo di tesseramento, numero tessera o nome del socio. */
export function searchMemberships(
  memberships: any[] = [],
  members: any[] = [],
  query: any,
  limit: any = GLOBAL_SEARCH_LIMIT,
): GlobalSearchMatches {
  if (!normalizeSearchQuery(query)) return { items: [], total: 0 };
  const byId = membersById(members);
  const matched = (memberships || [])
    .filter((membership) => {
      if (!membership?.id) return false;
      const member = byId[String(membership.memberId ?? membership.member_id ?? "")];
      return matchesQuery(
        [
          membership.seasonYear,
          membership.season_year,
          membership.membershipTypeName,
          membership.membership_type_name,
          membership.cardNumber,
          membership.card_number,
          member ? fullName(member) : "",
        ],
        normalizeSearchQuery(query),
      );
    })
    .sort((a, b) => {
      const seasonCmp = String(b.seasonYear ?? b.season_year ?? "").localeCompare(
        String(a.seasonYear ?? a.season_year ?? ""),
      );
      if (seasonCmp) return seasonCmp;
      const memberA = byId[String(a.memberId ?? a.member_id ?? "")];
      const memberB = byId[String(b.memberId ?? b.member_id ?? "")];
      return (
        (memberA ? fullName(memberA) : "").localeCompare(memberB ? fullName(memberB) : "", "it") ||
        String(a.id || "").localeCompare(String(b.id || ""))
      );
    });
  return sliceMatches(matched, limit);
}

/** Cerca ordini per numero ordine o socio. */
export function searchOrders(
  orders: any[] = [],
  members: any[] = [],
  query: any,
  limit: any = GLOBAL_SEARCH_LIMIT,
): GlobalSearchMatches {
  if (!normalizeSearchQuery(query)) return { items: [], total: 0 };
  const byId = membersById(members);
  const matched = (orders || [])
    .filter((order) => {
      if (!order?.id) return false;
      const member = byId[String(order.memberId ?? order.member_id ?? "")];
      return matchesQuery(
        [order.orderNumber, order.order_number, member ? fullName(member) : ""],
        normalizeSearchQuery(query),
      );
    })
    .sort((a, b) => String(b.submittedAt || b.created_at || "").localeCompare(String(a.submittedAt || a.created_at || "")));
  return sliceMatches(matched, limit);
}

/** Cerca pagamenti per causale o numero ricevuta. */
export function searchPayments(payments: any[] = [], query: any, limit: any = GLOBAL_SEARCH_LIMIT): GlobalSearchMatches {
  if (!normalizeSearchQuery(query)) return { items: [], total: 0 };
  const matched = (payments || [])
    .filter(
      (payment) =>
        payment?.id &&
        matchesQuery(
          [paymentReasonLabel(payment), payment.reason, payment.causale, payment.receiptNo, payment.receipt_no],
          normalizeSearchQuery(query),
        ),
    )
    .sort((a, b) => String(b.paidOn || b.paid_on || "").localeCompare(String(a.paidOn || a.paid_on || "")));
  return sliceMatches(matched, limit);
}

/** Cerca spese per descrizione, fornitore o numero documento. */
export function searchExpenses(expenses: any[] = [], query: any, limit: any = GLOBAL_SEARCH_LIMIT): GlobalSearchMatches {
  if (!normalizeSearchQuery(query)) return { items: [], total: 0 };
  const matched = (expenses || [])
    .filter(
      (expense) =>
        expense?.id &&
        matchesQuery(
          [expense.description, expense.supplier, expense.documentNumber, expense.document_number],
          normalizeSearchQuery(query),
        ),
    )
    .sort(
      (a, b) =>
        String(b.date || "").localeCompare(String(a.date || "")) ||
        String(b.createdAt || b.created_at || "").localeCompare(String(a.createdAt || a.created_at || "")) ||
        String(a.id || "").localeCompare(String(b.id || "")),
    );
  return sliceMatches(matched, limit);
}

/** Cerca fornitori per ragione sociale, referente o P.IVA/CF. */
export function searchSuppliers(suppliers: any[] = [], query: any, limit: any = GLOBAL_SEARCH_LIMIT): GlobalSearchMatches {
  if (!normalizeSearchQuery(query)) return { items: [], total: 0 };
  const matched = (suppliers || [])
    .filter((supplier) => {
      if (!supplier?.id) return false;
      const normalized = normalizeSupplier(supplier);
      return matchesQuery(
        [normalized.name, normalized.contactName, normalized.taxId],
        normalizeSearchQuery(query),
      );
    })
    .sort((a, b) => {
      const nameA = normalizeSupplier(a).name;
      const nameB = normalizeSupplier(b).name;
      return nameA.localeCompare(nameB, "it") || String(a.id || "").localeCompare(String(b.id || ""));
    });
  return sliceMatches(matched, limit);
}

/** Cerca rimborsi per socio, causale, note, metodo o stato. */
export function searchReimbursements(
  reimbursements: any[] = [],
  members: any[] = [],
  query: any,
  limit: any = GLOBAL_SEARCH_LIMIT,
): GlobalSearchMatches {
  if (!normalizeSearchQuery(query)) return { items: [], total: 0 };
  const byId = membersById(members);
  const matched = (reimbursements || [])
    .filter((reimbursement) => {
      if (!reimbursement?.id) return false;
      const row = normalizeReimbursement(reimbursement);
      const member = byId[String(row.memberId || "")];
      return matchesQuery(
        [
          row.memberName,
          member ? fullName(member) : "",
          row.description,
          row.notes,
          row.method,
          row.status,
          reimbursementStatusLabel(row.status),
        ],
        normalizeSearchQuery(query),
      );
    })
    .sort(
      (a, b) =>
        String(b.date || b.data || "").localeCompare(String(a.date || a.data || "")) ||
        String(b.createdAt || b.created_at || "").localeCompare(String(a.createdAt || a.created_at || "")) ||
        String(a.id || "").localeCompare(String(b.id || "")),
    );
  return sliceMatches(matched, limit);
}

/** Cerca comunicazioni per titolo, oggetto o testo. */
export function searchCommunications(
  communications: any[] = [],
  query: any,
  limit: any = GLOBAL_SEARCH_LIMIT,
): GlobalSearchMatches {
  if (!normalizeSearchQuery(query)) return { items: [], total: 0 };
  const matched = (communications || [])
    .filter(
      (communication) =>
        communication?.id &&
        matchesQuery(
          [communication.title, communication.subject, communication.bodyMd, communication.body_md],
          normalizeSearchQuery(query),
        ),
    )
    .sort(
      (a, b) =>
        String(b.createdAt || b.created_at || "").localeCompare(String(a.createdAt || a.created_at || "")) ||
        String(a.id || "").localeCompare(String(b.id || "")),
    );
  return sliceMatches(matched, limit);
}

/** Cerca messaggi dal sito per nome, email, oggetto o testo del messaggio. */
export function searchContactMessages(
  messages: any[] = [],
  query: any,
  limit: any = GLOBAL_SEARCH_LIMIT,
): GlobalSearchMatches {
  if (!normalizeSearchQuery(query)) return { items: [], total: 0 };
  const matched = (messages || [])
    .filter(
      (message) =>
        message?.id &&
        matchesQuery(
          [message.name, message.email, message.subject, message.message],
          normalizeSearchQuery(query),
        ),
    )
    .sort(
      (a, b) =>
        String(b.createdAt || b.created_at || "").localeCompare(String(a.createdAt || a.created_at || "")) ||
        String(a.id || "").localeCompare(String(b.id || "")),
    );
  return sliceMatches(matched, limit);
}

/** Cerca news per titolo. */
export function searchNews(posts: any[] = [], query: any, limit: any = GLOBAL_SEARCH_LIMIT): GlobalSearchMatches {
  if (!normalizeSearchQuery(query)) return { items: [], total: 0 };
  const matched = (posts || [])
    .filter((post) => post?.id && matchesQuery([post.title], normalizeSearchQuery(query)))
    .sort((a, b) =>
      String(b.publishedAt || b.createdAt || "").localeCompare(String(a.publishedAt || a.createdAt || "")),
    );
  return sliceMatches(matched, limit);
}

/** Cerca verbali per titolo, tipo e ordine del giorno o testo. */
export function searchMeetingMinutes(
  minutes: any[] = [],
  query: any,
  limit: any = GLOBAL_SEARCH_LIMIT,
): GlobalSearchMatches {
  if (!normalizeSearchQuery(query)) return { items: [], total: 0 };
  const matched = (minutes || [])
    .filter(
      (minute) =>
        minute?.id &&
        matchesQuery(
          [
            minute.title,
            minute.titolo,
            minute.type,
            minute.tipo,
            meetingMinutesTypeLabel(minute.type ?? minute.tipo),
            minute.agenda,
            minute.ordineDelGiorno,
            minute.ordine_giorno,
            minute.body,
            minute.text,
            minute.testo,
            minute.content,
          ],
          normalizeSearchQuery(query),
        ),
    )
    .sort((a, b) => {
      const dateCmp = String(b.date ?? b.data ?? "").localeCompare(String(a.date ?? a.data ?? ""));
      if (dateCmp) return dateCmp;
      const createdCmp = String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
      if (createdCmp) return createdCmp;
      return String(a.title ?? a.titolo ?? "").localeCompare(String(b.title ?? b.titolo ?? ""), "it");
    });
  return sliceMatches(matched, limit);
}

function hasSectionPermission(key: GlobalSearchSectionKey, permissions: Set<string>, isAdmin: boolean): boolean {
  if (isAdmin) return true;
  const section = GLOBAL_SEARCH_SECTIONS.find((item) => item.key === key);
  return Boolean(section && permissions.has(section.permission));
}

/** Esegue la ricerca nelle sezioni consentite dai permessi, con al massimo il limite per sezione. */
export function buildGlobalSearchResults(input: GlobalSearchInput = {}): GlobalSearchResult {
  const query = normalizeSearchQuery(input.query);
  if (!query) return { query, sections: [], total: 0 };
  const permissions = new Set((input.permissions || []).map((permission) => String(permission || "").trim()).filter(Boolean));
  const isAdmin = input.isAdmin === true;
  const sections: GlobalSearchSectionResult[] = [];
  const add = (key: GlobalSearchSectionKey, matches: GlobalSearchMatches) => {
    if (!matches.total) return;
    const meta = GLOBAL_SEARCH_SECTIONS.find((item) => item.key === key);
    sections.push({ key, label: meta?.label || key, items: matches.items, total: matches.total });
  };
  if (hasSectionPermission("members", permissions, isAdmin)) {
    add("members", searchMembers(input.members || [], query, input.limit));
  }
  if (hasSectionPermission("memberships", permissions, isAdmin)) {
    add("memberships", searchMemberships(input.memberships || [], input.members || [], query, input.limit));
  }
  if (hasSectionPermission("events", permissions, isAdmin)) {
    add("events", searchEvents(input.events || [], query, input.limit));
  }
  if (hasSectionPermission("eventRegistrations", permissions, isAdmin)) {
    add(
      "eventRegistrations",
      searchEventRegistrations(
        input.eventRegistrations || [],
        input.events || [],
        input.members || [],
        query,
        input.limit,
      ),
    );
  }
  if (hasSectionPermission("orders", permissions, isAdmin)) {
    add("orders", searchOrders(input.orders || [], input.members || [], query, input.limit));
  }
  if (hasSectionPermission("payments", permissions, isAdmin)) {
    add("payments", searchPayments(input.payments || [], query, input.limit));
  }
  if (hasSectionPermission("expenses", permissions, isAdmin)) {
    add("expenses", searchExpenses(input.expenses || [], query, input.limit));
  }
  if (hasSectionPermission("suppliers", permissions, isAdmin)) {
    add("suppliers", searchSuppliers(input.suppliers || [], query, input.limit));
  }
  if (hasSectionPermission("reimbursements", permissions, isAdmin)) {
    add(
      "reimbursements",
      searchReimbursements(input.reimbursements || [], input.members || [], query, input.limit),
    );
  }
  if (hasSectionPermission("news", permissions, isAdmin)) {
    add("news", searchNews(input.news || [], query, input.limit));
  }
  if (hasSectionPermission("contactMessages", permissions, isAdmin)) {
    add("contactMessages", searchContactMessages(input.contactMessages || [], query, input.limit));
  }
  if (hasSectionPermission("meetingMinutes", permissions, isAdmin)) {
    add("meetingMinutes", searchMeetingMinutes(input.meetingMinutes || [], query, input.limit));
  }
  if (hasSectionPermission("communications", permissions, isAdmin)) {
    add("communications", searchCommunications(input.communications || [], query, input.limit));
  }
  const total = sections.reduce((sum, section) => sum + section.total, 0);
  return { query, sections, total };
}

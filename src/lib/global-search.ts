/**
 * Ricerca globale del gestionale: normalizzazione della query, filtro dei
 * risultati per sezione (soci, eventi, ordini, pagamenti, spese, fornitori,
 * news), limiti e permessi. Funzioni pure senza accesso a Firestore.
 */

import { paymentReasonLabel } from "./exports";
import { normalizeSupplier } from "./suppliers";
import { fullName } from "./utils";

export const GLOBAL_SEARCH_LIMIT = 10;
export const GLOBAL_SEARCH_QUERY_MAX = 120;

export type GlobalSearchSectionKey =
  | "members"
  | "events"
  | "orders"
  | "payments"
  | "expenses"
  | "suppliers"
  | "news";

export const GLOBAL_SEARCH_SECTIONS: ReadonlyArray<{
  key: GlobalSearchSectionKey;
  label: string;
  permission: string;
}> = [
  { key: "members", label: "Soci", permission: "members.read" },
  { key: "events", label: "Eventi", permission: "events.manage" },
  { key: "orders", label: "Ordini", permission: "clothing.manage" },
  { key: "payments", label: "Pagamenti", permission: "payments.manage" },
  { key: "expenses", label: "Spese", permission: "payments.manage" },
  { key: "suppliers", label: "Fornitori", permission: "payments.manage" },
  { key: "news", label: "News", permission: "content.manage" },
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
  events?: any[];
  orders?: any[];
  payments?: any[];
  expenses?: any[];
  suppliers?: any[];
  news?: any[];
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
  if (hasSectionPermission("events", permissions, isAdmin)) {
    add("events", searchEvents(input.events || [], query, input.limit));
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
  if (hasSectionPermission("news", permissions, isAdmin)) {
    add("news", searchNews(input.news || [], query, input.limit));
  }
  const total = sections.reduce((sum, section) => sum + section.total, 0);
  return { query, sections, total };
}

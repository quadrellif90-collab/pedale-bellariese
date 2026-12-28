/**
 * Stagioni del club e archivio storico: funzioni pure per l'anno attivo,
 * la cronologia delle stagioni aperte, i conteggi per stagione (soci,
 * tesseramenti, eventi e ordini), i filtri di archivio e la copia dei tipi
 * di tesseramento da una stagione alla successiva. Nessun accesso a Firestore.
 */

import { asDate, slugify, todayInRome } from "./utils";

export const MIN_SEASON_YEAR = 2000;
export const MAX_SEASON_YEAR = 2100;

export type SeasonClosureSummary = {
  membersActive: number;
  membershipsPaid: number;
  membershipsUnpaid: number;
  collectedCents: number;
  events: number;
  orders: number;
};

export type SeasonHistoryEntry = {
  year: number;
  openedAt: string;
  openedBy: string;
  openedByName: string;
  closedAt?: string;
  closedBy?: string;
  closedByName?: string;
  closureSummary?: SeasonClosureSummary | null;
};

export type SeasonSettings = {
  activeYear: number;
  seasons: SeasonHistoryEntry[];
};

export type SeasonStatus = "attiva" | "chiusa" | "passata" | "futura";

export type SeasonCounts = {
  members: number;
  memberships: number;
  events: number;
  orders: number;
};

export type SeasonSummary = SeasonCounts & {
  year: number;
  status: SeasonStatus;
  openedAt: string;
  openedBy: string;
  openedByName: string;
  closedAt: string;
  closedBy: string;
  closedByName: string;
  closureSummary: SeasonClosureSummary | null;
};

export type SeasonDataInput = {
  activeYear?: any;
  history?: any[];
  memberships?: any[];
  events?: any[];
  orders?: any[];
  campaigns?: any[];
};

export function isValidSeasonYear(value: any): boolean {
  const year = Number(value);
  return Number.isInteger(year) && year >= MIN_SEASON_YEAR && year <= MAX_SEASON_YEAR;
}

function cleanYear(value: any): number {
  return isValidSeasonYear(value) ? Math.trunc(Number(value)) : 0;
}

/** Anno della stagione da una data (giorno a Roma); 0 se non valida. */
export function seasonYearFromDate(value: any): number {
  const date = asDate(value);
  if (!date) return 0;
  return cleanYear(todayInRome(date).slice(0, 4));
}

export function membershipSeasonYear(membership: any): number {
  return cleanYear(membership?.seasonYear ?? membership?.season_year);
}

export function eventSeasonYear(event: any): number {
  const explicit = cleanYear(event?.seasonYear ?? event?.season_year);
  if (explicit) return explicit;
  return seasonYearFromDate(event?.startAt ?? event?.start_at);
}

export function campaignSeasonYear(campaign: any): number {
  const seasonText = String(campaign?.season ?? "").trim();
  const match = seasonText.match(/(?:19|20)\d{2}/);
  if (match) {
    const year = cleanYear(match[0]);
    if (year) return year;
  }
  return seasonYearFromDate(campaign?.opensAt ?? campaign?.closesAt);
}

export function orderSeasonYear(order: any, campaignsById: Record<string, any> = {}): number {
  const explicit = cleanYear(order?.seasonYear ?? order?.season_year);
  if (explicit) return explicit;
  const campaign = campaignsById[String(order?.campaignId || "")];
  const fromCampaign = campaign ? campaignSeasonYear(campaign) : 0;
  if (fromCampaign) return fromCampaign;
  return seasonYearFromDate(order?.submittedAt ?? order?.createdAt);
}

export function indexCampaigns(campaigns: any[] = []): Record<string, any> {
  const map: Record<string, any> = {};
  for (const campaign of campaigns || []) {
    if (campaign?.id) map[String(campaign.id)] = campaign;
  }
  return map;
}

function normalizeClosureSummary(raw: any): SeasonClosureSummary | null {
  if (!raw || typeof raw !== "object") return null;
  const count = (value: any) => Math.max(0, Math.trunc(Number(value) || 0));
  return {
    membersActive: count(raw?.membersActive ?? raw?.members_active),
    membershipsPaid: count(raw?.membershipsPaid ?? raw?.memberships_paid),
    membershipsUnpaid: count(raw?.membershipsUnpaid ?? raw?.memberships_unpaid),
    collectedCents: count(raw?.collectedCents ?? raw?.collected_cents),
    events: count(raw?.events),
    orders: count(raw?.orders),
  };
}

/** Normalizza `settings/seasons`: anno attivo valido e cronologia ordinata senza duplicati. */
export function normalizeSeasonSettings(raw: any, fallbackYear: any = todayInRome().slice(0, 4)): SeasonSettings {
  const fallback = cleanYear(fallbackYear) || cleanYear(todayInRome().slice(0, 4));
  const activeYear = cleanYear(raw?.activeYear ?? raw?.active_year) || fallback;
  const entries = new Map<number, SeasonHistoryEntry>();
  for (const item of Array.isArray(raw?.seasons) ? raw.seasons : []) {
    const year = cleanYear(item?.year);
    if (!year || entries.has(year)) continue;
    const entry: SeasonHistoryEntry = {
      year,
      openedAt: String(item?.openedAt ?? item?.opened_at ?? ""),
      openedBy: String(item?.openedBy ?? item?.opened_by ?? ""),
      openedByName: String(item?.openedByName ?? item?.opened_by_name ?? ""),
    };
    const closedAt = String(item?.closedAt ?? item?.closed_at ?? "").trim();
    if (closedAt) {
      entry.closedAt = closedAt;
      entry.closedBy = String(item?.closedBy ?? item?.closed_by ?? "");
      entry.closedByName = String(item?.closedByName ?? item?.closed_by_name ?? "");
      const closureSummary = normalizeClosureSummary(item?.closureSummary ?? item?.closure_summary);
      if (closureSummary) entry.closureSummary = closureSummary;
    }
    entries.set(year, entry);
  }
  if (!entries.has(activeYear)) {
    entries.set(activeYear, { year: activeYear, openedAt: "", openedBy: "", openedByName: "" });
  }
  return {
    activeYear,
    seasons: [...entries.values()].sort((a, b) => b.year - a.year),
  };
}

/** Anno successivo per «Apri nuova stagione». */
export function nextSeasonYear(activeYear: any): number {
  const active = cleanYear(activeYear) || cleanYear(todayInRome().slice(0, 4));
  return Math.min(MAX_SEASON_YEAR, active + 1);
}

export function seasonStatus(year: any, activeYear: any, closed = false): SeasonStatus {
  if (closed) return "chiusa";
  const y = Number(year);
  const active = Number(activeYear);
  if (Number.isFinite(active) && y === active) return "attiva";
  if (Number.isFinite(active) && y < active) return "passata";
  return "futura";
}

export function seasonStatusLabel(status: SeasonStatus | any): string {
  switch (status) {
    case "attiva":
      return "Attiva";
    case "chiusa":
      return "Chiusa";
    case "passata":
      return "Passata";
    default:
      return "Futura";
  }
}

/** Anni delle stagioni da mostrare: anno attivo, cronologia e anni presenti nei dati. */
export function collectSeasonYears(input: SeasonDataInput = {}): number[] {
  const settings = normalizeSeasonSettings({ activeYear: input.activeYear, seasons: input.history || [] });
  const years = new Set<number>([settings.activeYear]);
  for (const entry of settings.seasons) years.add(entry.year);
  for (const membership of input.memberships || []) {
    const year = membershipSeasonYear(membership);
    if (year) years.add(year);
  }
  for (const event of input.events || []) {
    const year = eventSeasonYear(event);
    if (year) years.add(year);
  }
  const campaignsById = indexCampaigns(input.campaigns || []);
  for (const order of input.orders || []) {
    const year = orderSeasonYear(order, campaignsById);
    if (year) years.add(year);
  }
  return [...years].sort((a, b) => b - a);
}

/** Conteggi di una stagione: soci con tesseramento, tesseramenti, eventi e ordini. */
export function countSeason(input: {
  year?: any;
  memberships?: any[];
  events?: any[];
  orders?: any[];
  campaigns?: any[];
} = {}): SeasonCounts {
  const year = cleanYear(input.year);
  if (!year) return { members: 0, memberships: 0, events: 0, orders: 0 };
  const seasonMemberships = (input.memberships || []).filter((membership) => membershipSeasonYear(membership) === year);
  const memberIds = new Set(
    seasonMemberships.map((membership) => String(membership?.memberId ?? membership?.member_id ?? "").trim()).filter(Boolean),
  );
  const campaignsById = indexCampaigns(input.campaigns || []);
  const events = (input.events || []).filter((event) => eventSeasonYear(event) === year);
  const orders = (input.orders || []).filter((order) => orderSeasonYear(order, campaignsById) === year);
  return {
    members: memberIds.size,
    memberships: seasonMemberships.length,
    events: events.length,
    orders: orders.length,
  };
}

/** Elenco completo delle stagioni con stato, conteggi e apertura, dalla più recente. */
export function buildSeasonSummaries(input: SeasonDataInput = {}): SeasonSummary[] {
  const settings = normalizeSeasonSettings({ activeYear: input.activeYear, seasons: input.history || [] });
  const historyByYear = new Map(settings.seasons.map((entry) => [entry.year, entry]));
  const years = collectSeasonYears({ ...input, activeYear: settings.activeYear, history: settings.seasons });
  return years.map((year) => {
    const entry = historyByYear.get(year);
    const counts = countSeason({
      year,
      memberships: input.memberships,
      events: input.events,
      orders: input.orders,
      campaigns: input.campaigns,
    });
    return {
      year,
      status: seasonStatus(year, settings.activeYear, Boolean(entry?.closedAt)),
      ...counts,
      openedAt: entry?.openedAt || "",
      openedBy: entry?.openedBy || "",
      openedByName: entry?.openedByName || "",
      closedAt: entry?.closedAt || "",
      closedBy: entry?.closedBy || "",
      closedByName: entry?.closedByName || "",
      closureSummary: entry?.closureSummary || null,
    };
  });
}

/* ------------------------------- Archivi in sola lettura ------------------------------- */

export function seasonMemberships(memberships: any[] = [], year: any = 0): any[] {
  const target = cleanYear(year);
  if (!target) return [];
  return (memberships || []).filter((membership) => membershipSeasonYear(membership) === target);
}

export function seasonEvents(events: any[] = [], year: any = 0): any[] {
  const target = cleanYear(year);
  if (!target) return [];
  return (events || [])
    .filter((event) => eventSeasonYear(event) === target)
    .sort((a, b) => String(a?.startAt || "").localeCompare(String(b?.startAt || "")));
}

export function seasonOrders(orders: any[] = [], campaigns: any[] = [], year: any = 0): any[] {
  const target = cleanYear(year);
  if (!target) return [];
  const campaignsById = indexCampaigns(campaigns);
  return (orders || [])
    .filter((order) => orderSeasonYear(order, campaignsById) === target)
    .sort((a, b) => String(b?.submittedAt || "").localeCompare(String(a?.submittedAt || "")));
}

export function seasonMembers(members: any[] = [], memberships: any[] = [], year: any = 0): any[] {
  const memberIds = new Set(
    seasonMemberships(memberships, year)
      .map((membership) => String(membership?.memberId ?? membership?.member_id ?? "").trim())
      .filter(Boolean),
  );
  return (members || []).filter((member) => memberIds.has(String(member?.id || "")));
}

/* --------------------------- Tipi di tesseramento per stagione --------------------------- */

function membershipTypeSeasonYear(type: any): number {
  return cleanYear(type?.seasonYear ?? type?.season_year);
}

function typeIdentity(type: any): string {
  const code = String(type?.code || "").trim().toLowerCase();
  if (code) return `code:${code}`;
  return `name:${String(type?.name || "").trim().toLowerCase()}`;
}

/**
 * Tipi di tesseramento validi per una stagione: quelli della stagione più i
 * tipi legacy senza `seasonYear`, senza duplicati per codice o nome. Se una
 * stagione non ha tipi propri restano disponibili i tipi legacy esistenti.
 */
export function membershipTypesForSeason(types: any[] = [], year: any = 0): any[] {
  const target = cleanYear(year);
  const own = (types || []).filter((type) => target && membershipTypeSeasonYear(type) === target);
  const legacy = (types || []).filter((type) => !membershipTypeSeasonYear(type));
  const seen = new Set(own.map(typeIdentity));
  const merged = [...own];
  for (const type of legacy) {
    const key = typeIdentity(type);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(type);
  }
  return merged.sort(
    (a, b) =>
      Number(a?.sortOrder ?? 0) - Number(b?.sortOrder ?? 0) ||
      String(a?.name || "").localeCompare(String(b?.name || ""), "it", { sensitivity: "base" }),
  );
}

/**
 * Compone i tipi da copiare nella nuova stagione: usa i tipi della stagione
 * di partenza se ne ha di propri, altrimenti quelli legacy senza stagione,
 * saltando i tipi già presenti nella stagione di destinazione.
 */
export function planSeasonTypeCopies(input: { types?: any[]; fromYear?: any; toYear?: any } = {}): {
  sourceYear: number;
  copiedFromLegacy: boolean;
  copies: any[];
} {
  const fromYear = cleanYear(input.fromYear);
  const toYear = cleanYear(input.toYear);
  if (!fromYear || !toYear || fromYear === toYear) {
    return { sourceYear: 0, copiedFromLegacy: false, copies: [] };
  }
  const types = input.types || [];
  const sourceOwn = types.filter((type) => membershipTypeSeasonYear(type) === fromYear);
  const copiedFromLegacy = sourceOwn.length === 0;
  const source = membershipTypesForSeason(types, fromYear);
  const destinationOwn = types.filter((type) => membershipTypeSeasonYear(type) === toYear);
  const keys = new Set(destinationOwn.map(typeIdentity));
  const copies: any[] = [];
  for (const type of source) {
    const key = typeIdentity(type);
    if (keys.has(key)) continue;
    keys.add(key);
    const name = String(type?.name || "").trim() || "Tipo";
    const code = String(type?.code || "").trim() || slugify(name) || `tipo-${copies.length + 1}`;
    copies.push({
      name,
      code,
      defaultFeeCents: Math.max(0, Math.round(Number(type?.defaultFeeCents ?? type?.default_fee_cents ?? 0) || 0)),
      active: type?.active !== false,
      sortOrder: Number(type?.sortOrder ?? type?.sort_order ?? 0) || 0,
      seasonYear: toYear,
      copiedFromSeason: fromYear,
    });
  }
  return { sourceYear: fromYear, copiedFromLegacy, copies };
}

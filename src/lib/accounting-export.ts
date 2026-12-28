/**
 * Prima nota contabile per il commercialista: funzioni pure che costruiscono le
 * righe dell'export contabile dai pagamenti registrati (data, stagione, tipo
 * incasso, causale, socio/ordine, conto, importo lordo e netto, metodo,
 * ricevuta e riferimento Stripe), applicano i filtri per stagione e periodo e
 * calcolano il riepilogo per conto. Nessun accesso a Firestore.
 */

import { paymentReasonLabel, type ExportColumn, type ExportRow, type ExportSection } from "./exports";
import {
  collectSeasonYears,
  eventSeasonYear,
  membershipSeasonYear,
  orderSeasonYear,
  seasonYearFromDate,
} from "./seasons";
import { formatDate, fullName, todayInRome } from "./utils";

export const PRIMA_NOTA_ACCOUNT_KEYS = ["cassa", "banca", "pos", "stripe", "altro"] as const;
export type PrimaNotaAccountKey = (typeof PRIMA_NOTA_ACCOUNT_KEYS)[number];

export const PRIMA_NOTA_ACCOUNT_LABELS: Record<PrimaNotaAccountKey, string> = {
  cassa: "Cassa (contanti)",
  banca: "Banca (bonifico/assegno)",
  pos: "POS / carta",
  stripe: "Stripe",
  altro: "Altro / non indicato",
};

export const PRIMA_NOTA_INCOME_TYPE_LABELS: Record<string, string> = {
  membership: "Quota tesseramento",
  clothing_order: "Ordine vestiario",
  event_registration: "Iscrizione evento",
};

export type PrimaNotaFilters = { stagione?: string; dal?: string; al?: string; season?: string; from?: string; to?: string };
export type NormalizedPrimaNotaFilters = { season: string; from: string; to: string };

export type PrimaNotaRow = {
  paymentId: string;
  date: string;
  dateLabel: string;
  season: string;
  incomeType: string;
  incomeTypeLabel: string;
  reason: string;
  subject: string;
  account: PrimaNotaAccountKey;
  accountLabel: string;
  grossCents: number;
  netCents: number;
  method: string;
  receiptNo: string;
  stripeReference: string;
};

export type PrimaNotaAccountSummary = {
  account: PrimaNotaAccountKey;
  label: string;
  count: number;
  grossCents: number;
  netCents: number;
};

export type PrimaNotaSummary = {
  count: number;
  totalGrossCents: number;
  totalNetCents: number;
  accounts: PrimaNotaAccountSummary[];
};

export type PrimaNota = {
  generatedOn: string;
  filters: NormalizedPrimaNotaFilters;
  rows: PrimaNotaRow[];
  summary: PrimaNotaSummary;
};

export type PrimaNotaInput = {
  payments?: any[];
  members?: any[];
  memberships?: any[];
  clothingOrders?: any[];
  orderCampaigns?: any[];
  eventRegistrations?: any[];
  events?: any[];
  filters?: PrimaNotaFilters & Record<string, any>;
  today?: string;
};

function cleanYmd(value: any): string {
  const raw = String(value ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "";
  const [y, m, d] = raw.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "";
  return raw;
}

function cleanSeason(value: any): string {
  const raw = String(value ?? "").trim();
  return /^\d{4}$/.test(raw) && Number(raw) >= 2000 && Number(raw) <= 2100 ? raw : "";
}

/** Normalizza i filtri della prima nota: stagione `AAAA` e periodo `dal`/`al` inclusivo. */
export function normalizePrimaNotaFilters(input: Record<string, any> = {}): NormalizedPrimaNotaFilters {
  return {
    season: cleanSeason(input?.stagione ?? input?.season),
    from: cleanYmd(input?.dal ?? input?.from),
    to: cleanYmd(input?.al ?? input?.to),
  };
}

/** Etichetta del tipo di incasso (quota, ordine vestiario, iscrizione evento). */
export function primaNotaIncomeTypeLabel(type: any): string {
  const raw = String(type ?? "").trim();
  if (!raw) return "Altro";
  return PRIMA_NOTA_INCOME_TYPE_LABELS[raw] || raw;
}

/** Conto di incasso ricavato dal metodo di pagamento (Cassa, Banca, POS, Stripe, Altro). */
export function primaNotaAccountKey(method: any): PrimaNotaAccountKey {
  const raw = String(method ?? "").trim().toLowerCase();
  if (raw === "contanti" || raw === "contante" || raw === "cassa") return "cassa";
  if (raw === "bonifico" || raw === "assegno") return "banca";
  if (raw === "pos" || raw === "carta") return "pos";
  if (raw === "stripe") return "stripe";
  return "altro";
}

/**
 * Importi della riga: lordo = importo registrato sul pagamento (`amountCents`);
 * il netto, se il documento riporta `netCents` oppure `feeCents`, è quello
 * indicato o il lordo meno le commissioni; altrimenti coincide con il lordo.
 */
export function primaNotaAmounts(payment: any): { grossCents: number; netCents: number } {
  const grossRaw = Number(payment?.amountCents ?? payment?.amount_cents ?? 0);
  const grossCents = Number.isFinite(grossRaw) ? Math.max(0, Math.round(grossRaw)) : 0;
  let netCents = grossCents;
  const explicitNet = payment?.netCents ?? payment?.net_cents;
  if (explicitNet !== undefined && explicitNet !== null && String(explicitNet).trim() !== "") {
    const parsed = Number(explicitNet);
    if (Number.isFinite(parsed)) netCents = Math.max(0, Math.round(parsed));
  } else {
    const rawFee = payment?.feeCents ?? payment?.fee_cents;
    if (rawFee !== undefined && rawFee !== null && String(rawFee).trim() !== "") {
      const parsedFee = Number(rawFee);
      if (Number.isFinite(parsedFee)) netCents = Math.max(0, grossCents - Math.max(0, Math.round(parsedFee)));
    }
  }
  return { grossCents, netCents };
}

type PrimaNotaMaps = {
  membersById: Record<string, any>;
  membershipsById: Record<string, any>;
  ordersById: Record<string, any>;
  campaignsById: Record<string, any>;
  registrationsById: Record<string, any>;
  eventsById: Record<string, any>;
};

function buildMaps(input: PrimaNotaInput): PrimaNotaMaps {
  const maps: PrimaNotaMaps = {
    membersById: {},
    membershipsById: {},
    ordersById: {},
    campaignsById: {},
    registrationsById: {},
    eventsById: {},
  };
  for (const row of input.members || []) if (row?.id) maps.membersById[String(row.id)] = row;
  for (const row of input.memberships || []) if (row?.id) maps.membershipsById[String(row.id)] = row;
  for (const row of input.clothingOrders || []) if (row?.id) maps.ordersById[String(row.id)] = row;
  for (const row of input.orderCampaigns || []) if (row?.id) maps.campaignsById[String(row.id)] = row;
  for (const row of input.eventRegistrations || []) if (row?.id) maps.registrationsById[String(row.id)] = row;
  for (const row of input.events || []) if (row?.id) maps.eventsById[String(row.id)] = row;
  return maps;
}

function paymentTargetType(payment: any): string {
  return String(payment?.targetType ?? payment?.target_type ?? "").trim();
}

function paymentTargetId(payment: any): string {
  return String(payment?.targetId ?? payment?.target_id ?? "").trim();
}

/** Stagione della riga: quella esplicita o del documento collegato; ripiego sull'anno della data. */
function resolvePaymentSeason(payment: any, maps: PrimaNotaMaps): string {
  const explicit = cleanSeason(payment?.seasonYear ?? payment?.season_year);
  if (explicit) return explicit;
  const type = paymentTargetType(payment);
  const targetId = paymentTargetId(payment);
  if (type === "membership") {
    const membership = maps.membershipsById[targetId];
    const year = membership ? membershipSeasonYear(membership) : 0;
    if (year) return String(year);
  } else if (type === "clothing_order") {
    const order = maps.ordersById[targetId];
    const year = order ? orderSeasonYear(order, maps.campaignsById) : 0;
    if (year) return String(year);
  } else if (type === "event_registration") {
    const registration = maps.registrationsById[targetId];
    const eventId = String(registration?.eventId ?? registration?.event_id ?? "").trim();
    const event = eventId ? maps.eventsById[eventId] : null;
    const year = event ? eventSeasonYear(event) : 0;
    if (year) return String(year);
  }
  const fallback = seasonYearFromDate(cleanYmd(payment?.paidOn ?? payment?.paid_on));
  return fallback ? String(fallback) : "";
}

function resolveSubject(payment: any, maps: PrimaNotaMaps): string {
  const type = paymentTargetType(payment);
  const targetId = paymentTargetId(payment);
  const memberId = String(payment?.memberId ?? payment?.member_id ?? "").trim();
  const member = memberId ? maps.membersById[memberId] : null;
  const memberName = member ? fullName(member) : "";
  if (type === "clothing_order") {
    const order = maps.ordersById[targetId];
    const orderNumber = String(order?.orderNumber ?? order?.order_number ?? "").trim();
    if (orderNumber && memberName) return `${orderNumber} · ${memberName}`;
    return orderNumber || memberName || "Ordine non trovato";
  }
  if (type === "event_registration") {
    const registration = maps.registrationsById[targetId];
    const eventId = String(registration?.eventId ?? registration?.event_id ?? "").trim();
    const event = eventId ? maps.eventsById[eventId] : null;
    const eventTitle = String(event?.title || "").trim();
    const name = memberName || "Socio non trovato";
    return eventTitle ? `${name} · ${eventTitle}` : name;
  }
  return memberName || "Socio non trovato";
}

function resolveStripeReference(payment: any): string {
  const explicit = String(payment?.stripeSessionId ?? payment?.stripe_session_id ?? "").trim();
  if (explicit) return explicit;
  if (primaNotaAccountKey(payment?.method) === "stripe") {
    return String(payment?.reference ?? "").trim();
  }
  return "";
}

function summarizePrimaNota(rows: PrimaNotaRow[]): PrimaNotaSummary {
  const byAccount = new Map<PrimaNotaAccountKey, PrimaNotaAccountSummary>();
  let totalGrossCents = 0;
  let totalNetCents = 0;
  for (const row of rows) {
    totalGrossCents += row.grossCents;
    totalNetCents += row.netCents;
    const current = byAccount.get(row.account) || {
      account: row.account,
      label: row.accountLabel,
      count: 0,
      grossCents: 0,
      netCents: 0,
    };
    current.count += 1;
    current.grossCents += row.grossCents;
    current.netCents += row.netCents;
    byAccount.set(row.account, current);
  }
  const accounts = PRIMA_NOTA_ACCOUNT_KEYS.map((key) => byAccount.get(key)).filter(
    (item): item is PrimaNotaAccountSummary => Boolean(item),
  );
  return { count: rows.length, totalGrossCents, totalNetCents, accounts };
}

/** Costruisce la prima nota filtrata per stagione e periodo, con totali e riepilogo per conto. */
export function buildPrimaNota(input: PrimaNotaInput = {}): PrimaNota {
  const today = cleanYmd(input?.today) || todayInRome();
  const filters = normalizePrimaNotaFilters(input?.filters || {});
  const maps = buildMaps(input);
  const rows: PrimaNotaRow[] = [];
  for (const payment of input.payments || []) {
    if (!payment) continue;
    const date = cleanYmd(payment.paidOn ?? payment.paid_on);
    if (!date) continue;
    if (filters.from && date < filters.from) continue;
    if (filters.to && date > filters.to) continue;
    const season = resolvePaymentSeason(payment, maps);
    if (filters.season && season !== filters.season) continue;
    const incomeType = paymentTargetType(payment);
    const account = primaNotaAccountKey(payment.method);
    const { grossCents, netCents } = primaNotaAmounts(payment);
    rows.push({
      paymentId: String(payment.id || ""),
      date,
      dateLabel: formatDate(date),
      season,
      incomeType,
      incomeTypeLabel: primaNotaIncomeTypeLabel(incomeType),
      reason: paymentReasonLabel(payment),
      subject: resolveSubject(payment, maps),
      account,
      accountLabel: PRIMA_NOTA_ACCOUNT_LABELS[account],
      grossCents,
      netCents,
      method: String(payment.method ?? "").trim(),
      receiptNo: String(payment.receiptNo ?? payment.receipt_no ?? "").trim(),
      stripeReference: resolveStripeReference(payment),
    });
  }
  rows.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.receiptNo.localeCompare(b.receiptNo) ||
      a.paymentId.localeCompare(b.paymentId),
  );
  return { generatedOn: today, filters, rows, summary: summarizePrimaNota(rows) };
}

export const PRIMA_NOTA_COLUMNS: ExportColumn[] = [
  { header: "Data", key: "date", width: 12 },
  { header: "Stagione", key: "season", width: 10 },
  { header: "Tipo incasso", key: "incomeType", width: 22 },
  { header: "Causale", key: "reason", width: 30 },
  { header: "Socio / ordine", key: "subject", width: 34 },
  { header: "Conto", key: "account", width: 24 },
  { header: "Importo lordo", key: "grossAmount", width: 14, money: true },
  { header: "Importo netto", key: "netAmount", width: 14, money: true },
  { header: "Metodo", key: "method", width: 14 },
  { header: "Numero ricevuta", key: "receiptNo", width: 16 },
  { header: "Riferimento Stripe", key: "stripeReference", width: 28 },
];

export const PRIMA_NOTA_SUMMARY_COLUMNS: ExportColumn[] = [
  { header: "Conto", key: "account", width: 26 },
  { header: "Movimenti", key: "count", width: 12 },
  { header: "Totale lordo", key: "grossAmount", width: 14, money: true },
  { header: "Totale netto", key: "netAmount", width: 14, money: true },
];

/** Righe dell'export prima nota: importi in euro, data in formato italiano. */
export function buildPrimaNotaExportRows(primaNota: PrimaNota): ExportRow[] {
  return (primaNota?.rows || []).map((row) => ({
    date: row.dateLabel,
    season: row.season,
    incomeType: row.incomeTypeLabel,
    reason: row.reason,
    subject: row.subject,
    account: row.accountLabel,
    grossAmount: row.grossCents / 100,
    netAmount: row.netCents / 100,
    method: row.method,
    receiptNo: row.receiptNo,
    stripeReference: row.stripeReference,
  }));
}

/** Righe del riepilogo per conto: totali di movimenti, lordo e netto per ciascun conto. */
export function buildPrimaNotaSummaryExportRows(summary: PrimaNotaSummary): ExportRow[] {
  return (summary?.accounts || []).map((item) => ({
    account: item.label,
    count: item.count,
    grossAmount: item.grossCents / 100,
    netAmount: item.netCents / 100,
  }));
}

/** Sezioni CSV/XLSX della prima nota: movimenti e riepilogo per conto. */
export function buildPrimaNotaSections(primaNota: PrimaNota): ExportSection[] {
  return [
    { title: "Prima nota", columns: PRIMA_NOTA_COLUMNS, rows: buildPrimaNotaExportRows(primaNota) },
    { title: "Riepilogo per conto", columns: PRIMA_NOTA_SUMMARY_COLUMNS, rows: buildPrimaNotaSummaryExportRows(primaNota.summary) },
  ];
}

/** Anni di stagione disponibili nel filtro: stagione attiva, cronologia e dati presenti. */
export function primaNotaSeasonOptions(input: {
  activeYear?: any;
  seasons?: any[];
  memberships?: any[];
  events?: any[];
  orders?: any[];
  campaigns?: any[];
  payments?: any[];
} = {}): string[] {
  const years = new Set<number>();
  const active = cleanSeason(input?.activeYear);
  if (active) years.add(Number(active));
  for (const year of collectSeasonYears({
    activeYear: input?.activeYear,
    history: input?.seasons || [],
    memberships: input?.memberships || [],
    events: input?.events || [],
    orders: input?.orders || [],
    campaigns: input?.campaigns || [],
  })) {
    if (Number.isInteger(year) && year >= 2000 && year <= 2100) years.add(year);
  }
  for (const payment of input?.payments || []) {
    const raw = cleanYmd(payment?.paidOn ?? payment?.paid_on);
    const year = Number(raw.slice(0, 4));
    if (Number.isInteger(year) && year >= 2000 && year <= 2100) years.add(year);
  }
  return [...years].sort((a, b) => b - a).map(String);
}

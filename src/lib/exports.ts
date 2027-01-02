import { enrichOrderItems, type OrderCatalogEntry } from "./order-flow";
import {
  certificateStatus,
  latestCertificateByMember,
  memberStatusLabel,
  membershipStatusLabel,
  orderStage,
  orderStatusLabel,
  paymentStatusLabel,
  registrationStatusLabel,
} from "./domain";
import { formatDate, formatDateTime, formatTime, fullName, parseDateFlexible, todayInRome } from "./utils";
import { formatAnswer, parseAnswers, type EventCustomField } from "./event-custom-fields";
import { filterMembershipsForList, type MembershipFilters } from "./membership-filters";
import { filterOrdersForList, type OrderFilters } from "./order-filters";
import { effectiveMembershipPaymentStatus, summarizeMembershipInstallments } from "./membership-installments";
import { guardianFamilyLabel, memberGuardians, primaryGuardian } from "./guardians";

/** Elenchi del gestionale che si possono scaricare in CSV/XLSX. */
export type ExportList = "soci" | "tesseramenti" | "ordini" | "campagna-vestiario" | "iscrizioni" | "presenze" | "pagamenti" | "primanota" | "socio" | "riepilogo" | "bilancio" | "audit" | "certificazione730" | "miaasd" | "librosoci" | "famiglie" | "spese" | "fornitori" | "rimborsi" | "comunicazioni" | "messaggi" | "distributore";
export type ExportFormat = "csv" | "xlsx" | "pdf";

export type ExportColumn = { header: string; key: string; width?: number; money?: boolean };
export type ExportRow = Record<string, string | number>;
export type ExportSection = { title: string; columns: ExportColumn[]; rows: ExportRow[] };

/** Permesso e nome file di ogni elenco: gli stessi permessi della pagina che lo offre. */
export const EXPORT_LISTS: Record<ExportList, { permission: string; filename: string; sheet: string }> = {
  soci: { permission: "members.write", filename: "soci", sheet: "Soci" },
  tesseramenti: { permission: "memberships.manage", filename: "tesseramenti", sheet: "Tesseramenti" },
  ordini: { permission: "clothing.manage", filename: "ordini-vestiario", sheet: "Ordini" },
  iscrizioni: { permission: "events.manage", filename: "iscrizioni", sheet: "Iscrizioni" },
  presenze: { permission: "events.manage", filename: "presenze", sheet: "Presenze" },
  pagamenti: { permission: "finance.manage", filename: "pagamenti", sheet: "Pagamenti" },
  primanota: { permission: "finance.manage", filename: "prima-nota", sheet: "Prima nota" },
  riepilogo: { permission: "finance.manage", filename: "riepilogo-incassi", sheet: "Riepilogo incassi" },
  bilancio: { permission: "finance.manage", filename: "bilancio", sheet: "Bilancio" },
  socio: { permission: "members.write", filename: "scheda-socio", sheet: "Scheda socio" },
  audit: { permission: "audit.read", filename: "registro-attivita", sheet: "Registro attività" },
  certificazione730: { permission: "finance.manage", filename: "certificazione-730", sheet: "Certificazione 730" },
  miaasd: { permission: "members.write", filename: "soci-miaasd", sheet: "Soci MiaASD" },
  librosoci: { permission: "members.write", filename: "libro-soci", sheet: "Libro soci" },
  famiglie: { permission: "members.write", filename: "famiglie", sheet: "Famiglie" },
  spese: { permission: "finance.manage", filename: "spese", sheet: "Spese" },
  fornitori: { permission: "finance.manage", filename: "fornitori", sheet: "Fornitori" },
  rimborsi: { permission: "finance.manage", filename: "rimborsi", sheet: "Rimborsi" },
  comunicazioni: { permission: "communications.send", filename: "comunicazioni", sheet: "Comunicazioni" },
  messaggi: { permission: "content.manage", filename: "messaggi", sheet: "Messaggi" },
  distributore: { permission: "clothing.manage", filename: "ordine-distributore", sheet: "Ordine distributore" },
  "campagna-vestiario": { permission: "clothing.manage", filename: "campagna-vestiario-completa", sheet: "Riepilogo" },
};

export function isExportList(value: string): value is ExportList {
  return Object.prototype.hasOwnProperty.call(EXPORT_LISTS, value);
}

/** Link di download dell'elenco in CSV o XLSX, con i filtri correnti della pagina. */
export function exportUrl(
  list: ExportList,
  format: ExportFormat,
  params: Record<string, string | number | undefined> = {},
): string {
  const query = new URLSearchParams();
  query.set("formato", format);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || String(value) === "") continue;
    query.set(key, String(value));
  }
  return `/api/export/${list}?${query.toString()}`;
}

/** Nome del file scaricato: elenco, eventuale suffisso (per esempio l'evento) e data di oggi. */
export function exportFilename(list: ExportList, format: ExportFormat, suffix = "", date = todayInRome()): string {
  const extra = suffix ? `-${suffix}` : "";
  return `${EXPORT_LISTS[list].filename}${extra}-${date}.${format}`;
}

/* ------------------------------ Filtri e ordinamento delle pagine ------------------------------ */

/** Filtro e ordinamento dell'elenco soci: la pagina Soci e l'export guardano le stesse righe. */
export function filterMembersForList(members: any[], opts: { q?: string; stato?: string } = {}): any[] {
  const q = String(opts.q || "").trim().toLowerCase();
  const stato = String(opts.stato || "");
  let filtered = members;
  if (q) {
    filtered = filtered.filter((m) =>
      [m.firstName, m.lastName, m.email, m.fiscalCode, m.city, fullName(m)].some((v) => String(v || "").toLowerCase().includes(q)),
    );
  }
  if (stato) filtered = filtered.filter((m) => m.status === stato);
  return [...filtered].sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`));
}

/** Ordinamento dell'elenco tesseramenti: dalla stagione più recente. */
export function sortMembershipsForList(memberships: any[]): any[] {
  return [...memberships].sort((a, b) => Number(b.seasonYear || 0) - Number(a.seasonYear || 0));
}

/** Ordinamento dell'elenco ordini vestiario: dal più recente inviato. */
export function sortOrdersForList(orders: any[]): any[] {
  return [...orders].sort((a, b) => String(b.submittedAt || "").localeCompare(String(a.submittedAt || "")));
}

/** Iscrizioni dell'evento in ordine di iscrizione, divise come nella pagina dell'evento. */
export function groupEventRegistrations(registrations: any[]): { confirmed: any[]; waitlist: any[]; cancelled: any[] } {
  const sorted = [...registrations].sort((a, b) => String(a.registeredAt || "").localeCompare(String(b.registeredAt || "")));
  return {
    confirmed: sorted.filter((r) => r.status === "confermata"),
    waitlist: sorted.filter((r) => r.status === "lista_attesa"),
    cancelled: sorted.filter((r) => r.status === "annullata"),
  };
}

/* --------------------------------------- Colonne e righe -------------------------------------- */

export const MEMBER_COLUMNS: ExportColumn[] = [
  { header: "Nome", key: "firstName", width: 18 },
  { header: "Cognome", key: "lastName", width: 18 },
  { header: "Codice fiscale", key: "fiscalCode", width: 20 },
  { header: "Email", key: "email", width: 28 },
  { header: "Telefono", key: "phone", width: 16 },
  { header: "Stato", key: "status", width: 14 },
  { header: "Stato certificato", key: "certificate", width: 24 },
  { header: "Stato quota", key: "fee", width: 20 },
];

/** Tesseramento della stagione in corso per socio: il primo in ordine di stagione. */
function currentMembershipByMember(memberships: any[], year: number): Record<string, any> {
  const map: Record<string, any> = {};
  for (const ms of sortMembershipsForList(memberships)) {
    if (Number(ms.seasonYear) !== year || !ms.memberId) continue;
    if (!map[ms.memberId]) map[ms.memberId] = ms;
  }
  return map;
}

/**
 * Righe dell'export soci: stesse righe della pagina (filtri e ordinamento compresi),
 * con stato del certificato e stato della quota della stagione in corso.
 */
export function buildMembersExport(
  members: any[],
  certs: any[],
  memberships: any[],
  opts: { q?: string; stato?: string; year?: number } = {},
): ExportRow[] {
  const year = opts.year ?? Number(todayInRome().slice(0, 4));
  const latest = latestCertificateByMember(certs);
  const feeByMember = currentMembershipByMember(memberships, year);
  return filterMembersForList(members, opts).map((m) => {
    const membership = feeByMember[m.id];
    return {
      firstName: String(m.firstName || ""),
      lastName: String(m.lastName || ""),
      fiscalCode: String(m.fiscalCode || ""),
      email: String(m.email || ""),
      phone: String(m.phone || ""),
      status: memberStatusLabel(m.status),
      certificate: certificateStatus(latest[m.id] || null).label,
      fee: membership ? paymentStatusLabel(membership.paymentStatus) : "Nessun tesseramento",
    };
  });
}

/** Colonne dell'export soci compatibile con l'importatore generico di MiaASD. */
export const MIAASD_MEMBER_COLUMNS: ExportColumn[] = [
  { header: "first_name", key: "first_name", width: 18 },
  { header: "last_name", key: "last_name", width: 18 },
  { header: "fiscal_code", key: "fiscal_code", width: 20 },
  { header: "birth_date", key: "birth_date", width: 12 },
  { header: "email", key: "email", width: 28 },
  { header: "phone", key: "phone", width: 16 },
  { header: "guardian_name", key: "guardian_name", width: 24 },
  { header: "guardian_email", key: "guardian_email", width: 28 },
  { header: "guardian_fiscal_code", key: "guardian_fiscal_code", width: 20 },
  { header: "medical_cert_expiry", key: "medical_cert_expiry", width: 14 },
  { header: "federation_card_number", key: "federation_card_number", width: 18 },
];

/**
 * Righe dell'export soci per MiaASD: una riga per socio, stessi filtri e
 * ordinamento della pagina Soci, con ultima scadenza del certificato e numero
 * tessera del tesseramento più recente (preferendo la stagione corrente).
 */
export function buildMiaasdMembersExport(
  members: any[],
  certs: any[],
  memberships: any[],
  opts: { q?: string; stato?: string; year?: number } = {},
): ExportRow[] {
  const year = opts.year ?? Number(todayInRome().slice(0, 4));
  const latest = latestCertificateByMember(certs);
  const membershipsByMember: Record<string, any[]> = {};
  for (const ms of memberships || []) {
    const memberId = String(ms?.memberId || "");
    if (!memberId) continue;
    (membershipsByMember[memberId] = membershipsByMember[memberId] || []).push(ms);
  }
  return filterMembersForList(members, opts).map((member) => {
    const memberId = String(member.id || "");
    const cert = latest[memberId] || null;
    const certExpiry = parseDateFlexible(cert?.expiresOn || cert?.expires_on || "");
    const rows = sortMembershipsForList(membershipsByMember[memberId] || []);
    const cardMembership =
      rows.find((ms) => Number(ms.seasonYear) === year && String(ms.cardNumber || "").trim()) ||
      rows.find((ms) => String(ms.cardNumber || "").trim());
    const primary = primaryGuardian(memberGuardians(member));
    return {
      first_name: String(member.firstName || ""),
      last_name: String(member.lastName || ""),
      fiscal_code: String(member.fiscalCode || ""),
      birth_date: parseDateFlexible(member.birthDate || member.birth_date),
      email: String(member.email || ""),
      phone: String(member.phone || ""),
      guardian_name: primary?.name || "",
      guardian_email: primary?.email || "",
      guardian_fiscal_code: primary?.fiscalCode || "",
      medical_cert_expiry: certExpiry,
      federation_card_number: String(cardMembership?.cardNumber || "").trim(),
    };
  });
}

export const MEMBERSHIP_COLUMNS: ExportColumn[] = [
  { header: "Socio", key: "member", width: 28 },
  { header: "Email", key: "email", width: 28 },
  { header: "Stagione", key: "seasonYear", width: 10 },
  { header: "Tipo", key: "type", width: 24 },
  { header: "Federazione", key: "federation", width: 16 },
  { header: "Tessera", key: "cardNumber", width: 16 },
  { header: "Dal", key: "validFrom", width: 12 },
  { header: "Al", key: "validUntil", width: 12 },
  { header: "Quota", key: "fee", width: 12, money: true },
  { header: "Stato", key: "status", width: 14 },
  { header: "Pagamento", key: "payment", width: 14 },
  { header: "Pagato il", key: "paidOn", width: 12 },
  { header: "Metodo", key: "method", width: 14 },
  { header: "Rate", key: "installments", width: 16 },
  { header: "Saldo", key: "balance", width: 12, money: true },
];

/** Righe dell'export tesseramenti e quote: stessi filtri e ordinamento della pagina. */
export function buildMembershipsExport(
  memberships: any[],
  members: any[],
  filters: MembershipFilters = {},
): ExportRow[] {
  const membersById: Record<string, any> = {};
  for (const m of members) membersById[m.id] = m;
  return filterMembershipsForList(sortMembershipsForList(memberships), filters).map((ms) => {
    const member = membersById[ms.memberId];
    const installments = summarizeMembershipInstallments(ms);
    return {
      member: member ? fullName(member) : "Socio non trovato",
      email: String(member?.email || ""),
      seasonYear: Number(ms.seasonYear || 0),
      type: String(ms.membershipTypeName || ""),
      federation: String(ms.federation || ""),
      cardNumber: String(ms.cardNumber || ""),
      validFrom: ms.validFrom ? formatDate(ms.validFrom) : "",
      validUntil: ms.validUntil ? formatDate(ms.validUntil) : "",
      fee: Number(ms.feeCents || 0) / 100,
      status: membershipStatusLabel(ms.status),
      payment: paymentStatusLabel(effectiveMembershipPaymentStatus(ms)),
      paidOn: ms.paidOn ? formatDate(ms.paidOn) : "",
      method: String(ms.paymentMethod || ""),
      installments: installments.hasPlan ? `${installments.paidCount}/${installments.totalCount} pagate` : "",
      balance: installments.hasPlan ? installments.remainingCents / 100 : 0,
    };
  });
}

export const ORDER_COLUMNS: ExportColumn[] = [
  { header: "Socio", key: "member", width: 28 },
  { header: "Ordine", key: "orderNumber", width: 16 },
  { header: "Campagna", key: "campaign", width: 24 },
  { header: "Articolo", key: "garment", width: 36 },
  { header: "Tipo prodotto", key: "garmentType", width: 22 },
  { header: "Variante", key: "variant", width: 20 },
  { header: "Variazione", key: "variation", width: 28 },
  { header: "Quantità", key: "quantity", width: 10 },
  { header: "Prezzo base", key: "baseUnitPrice", width: 14, money: true },
  { header: "Supplemento variazione", key: "variationFee", width: 18, money: true },
  { header: "Prezzo unitario", key: "unitPrice", width: 14, money: true },
  { header: "Totale", key: "lineTotal", width: 12, money: true },
  { header: "Stato", key: "status", width: 14 },
  { header: "Pagamento", key: "payment", width: 14 },
  { header: "Versione", key: "version", width: 10 },
  { header: "Note", key: "notes", width: 30 },
];

/** Righe dell'export ordini: una riga per capo ordinato, nell'ordine e con i filtri della pagina. */
export function buildOrdersExport(orders: any[], orderItems: any[], filters: OrderFilters = {}, members: any[] = [], campaigns: any[] = [], catalog: OrderCatalogEntry[] = []): ExportRow[] {
  orderItems = enrichOrderItems(orderItems, catalog);
  const itemsByOrder: Record<string, any[]> = {};
  for (const item of orderItems) {
    if (!item.orderId) continue;
    (itemsByOrder[item.orderId] = itemsByOrder[item.orderId] || []).push(item);
  }
  const membersById = new Map((members || []).map((m) => [m.id, m]));
  const campaignsById = new Map((campaigns || []).map((c) => [c.id, c]));
  const rows: ExportRow[] = [];
  for (const order of filterOrdersForList(sortOrdersForList(orders), filters)) {
    for (const item of itemsByOrder[order.id] || []) {
      rows.push({
        member: membersById.has(order.memberId) ? fullName(membersById.get(order.memberId)) : "",
        orderNumber: String(order.orderNumber || ""),
        campaign: String(campaignsById.get(order.campaignId)?.name || ""),
        garment: String(item.nameSnapshot && item.nameSnapshot !== "Capo" ? item.nameSnapshot : `Articolo ${item.garmentId || ""}`.trim()),
        garmentType: String(item.categorySnapshot || ""),
        variant: String(item.variantLabel || item.size || ""),
        variation: String(item.variation || ""),
        quantity: Number(item.quantity || 0),
        baseUnitPrice: Number(item.baseUnitPriceCents ?? item.unitPriceCents ?? 0) / 100,
        variationFee: Number(item.variationFeeCents || 0) / 100,
        unitPrice: Number(item.unitPriceCents || 0) / 100,
        lineTotal: (Number(item.lineTotalCents || 0) > 0 ? Number(item.lineTotalCents) : Number(item.quantity || 0) * Number(item.unitPriceCents || 0)) / 100,
        status: orderStatusLabel(order.status),
        payment: paymentStatusLabel(order.paymentStatus),
        version: Number(order.version || 1),
        notes: String(order.notes || ""),
      });
    }
  }
  return rows;
}

export const REGISTRATION_COLUMNS: ExportColumn[] = [
  { header: "Socio", key: "member", width: 28 },
  { header: "Email", key: "email", width: 28 },
  { header: "Stato", key: "status", width: 14 },
  { header: "Pagamento", key: "payment", width: 14 },
  { header: "Pettorale", key: "bibNumber", width: 12 },
  { header: "Iscritto il", key: "registeredAt", width: 18 },
  { header: "Note", key: "notes", width: 30 },
];

/** Colonne dell'export iscrizioni: quelle fisse più una colonna per ogni campo
 *  personalizzato dell'evento (intestazione = etichetta del campo). */
export function registrationExportColumns(customFields: EventCustomField[] = []): ExportColumn[] {
  return [
    ...REGISTRATION_COLUMNS,
    ...(customFields || []).map((field) => ({ header: field.label, key: `cf_${field.id}`, width: 24 })),
  ];
}

/** Righe dell'export iscrizioni: confermate, lista d'attesa e annullate, come nella pagina evento. */
export function buildRegistrationsExport(registrations: any[], members: any[], customFields: EventCustomField[] = []): ExportRow[] {
  const membersById: Record<string, any> = {};
  for (const m of members) membersById[m.id] = m;
  const groups = groupEventRegistrations(registrations);
  const ordered = [...groups.confirmed, ...groups.waitlist, ...groups.cancelled];
  return ordered.map((r) => {
    const member = membersById[r.memberId];
    const answers = parseAnswers(r.answers);
    const row: ExportRow = {
      member: member ? fullName(member) : "Socio non trovato",
      email: String(member?.email || ""),
      status: registrationStatusLabel(r.status),
      payment: paymentStatusLabel(r.paymentStatus),
      bibNumber: String(r.bibNumber || ""),
      registeredAt: r.registeredAt ? formatDateTime(r.registeredAt) : "",
      notes: String(r.notes || ""),
    };
    for (const field of customFields || []) {
      row[`cf_${field.id}`] = Object.prototype.hasOwnProperty.call(answers, field.id)
        ? formatAnswer(field, answers[field.id])
        : "";
    }
    return row;
  });
}

export const ATTENDANCE_COLUMNS: ExportColumn[] = [
  { header: "Socio", key: "member", width: 28 },
  { header: "Email", key: "email", width: 28 },
  { header: "Stato iscrizione", key: "status", width: 16 },
  { header: "Ora check-in", key: "checkinTime", width: 12 },
  { header: "Aggiunto a mano", key: "addedManually", width: 14 },
];

/**
 * Righe dell'export presenze di un evento: tutte le iscrizioni dello stesso
 * evento (confermate, lista d'attesa e annullate, nello stesso ordine della
 * pagina evento) con l'ora di check-in e l'indicazione «aggiunto a mano».
 */
export function buildAttendanceExport(registrations: any[], members: any[]): ExportRow[] {
  const membersById: Record<string, any> = {};
  for (const m of members || []) membersById[m.id] = m;
  const groups = groupEventRegistrations(registrations);
  const ordered = [...groups.confirmed, ...groups.waitlist, ...groups.cancelled];
  return ordered.map((r) => {
    const member = membersById[r.memberId];
    return {
      member: member ? fullName(member) : "Socio non trovato",
      email: String(member?.email || ""),
      status: registrationStatusLabel(r.status),
      checkinTime: r.checkedInAt ? formatTime(r.checkedInAt) : "",
      addedManually: r.addedManually ? "Sì" : "No",
    };
  });
}

/* --------------------------- Pagamenti registrati --------------------------- */

/** Etichetta della causale di un pagamento: causale esplicita o tipo di incasso. */
export function paymentReasonLabel(payment: any): string {
  const explicit = String(payment?.reason || payment?.causale || "").trim();
  if (explicit) return explicit;
  const type = String(payment?.targetType || payment?.target_type || "").trim();
  if (type === "membership") return "Quota tesseramento";
  if (type === "clothing_order") return "Ordine vestiario";
  if (type === "event_registration") return "Iscrizione evento";
  return type || "Pagamento";
}

export type PaymentListFilters = { q?: string; anno?: string | number; tipo?: string; metodo?: string };

/** Filtro e ordinamento dell'elenco pagamenti: la pagina Pagamenti e l'export guardano le stesse righe. */
export function filterPaymentsForList(payments: any[], members: any[], opts: PaymentListFilters = {}): any[] {
  const membersById: Record<string, any> = {};
  for (const member of members || []) if (member?.id) membersById[member.id] = member;
  const q = String(opts.q || "").trim().toLowerCase();
  const anno = /^\d{4}$/.test(String(opts.anno || "")) ? String(opts.anno) : "";
  const tipo = String(opts.tipo || "").trim();
  const metodo = String(opts.metodo || "").trim().toLowerCase();
  return [...(payments || [])]
    .filter((payment) => {
      if (!payment) return false;
      if (anno && !String(payment.paidOn || "").startsWith(anno)) return false;
      if (tipo && String(payment.targetType || "") !== tipo) return false;
      if (metodo && String(payment.method || "").toLowerCase() !== metodo) return false;
      if (q) {
        const member = membersById[payment.memberId];
        const haystack = [
          member ? fullName(member) : "",
          member?.email,
          member?.fiscalCode,
          payment.memberId,
          payment.receiptNo,
          payment.reference,
        ].map((value) => String(value || "").toLowerCase());
        if (!haystack.some((value) => value.includes(q))) return false;
      }
      return true;
    })
    .sort((a, b) => String(b.paidOn || "").localeCompare(String(a.paidOn || "")));
}

export const PAYMENT_COLUMNS: ExportColumn[] = [
  { header: "Data", key: "paidOn", width: 12 },
  { header: "Socio", key: "member", width: 28 },
  { header: "Causale", key: "reason", width: 24 },
  { header: "Importo", key: "amount", width: 12, money: true },
  { header: "Metodo", key: "method", width: 14 },
  { header: "Numero ricevuta", key: "receiptNo", width: 16 },
];

/** Righe dell'export pagamenti: stessi filtri e ordinamento della pagina Pagamenti. */
export function buildPaymentsExport(payments: any[], members: any[], opts: PaymentListFilters = {}): ExportRow[] {
  const membersById: Record<string, any> = {};
  for (const member of members || []) if (member?.id) membersById[member.id] = member;
  return filterPaymentsForList(payments, members, opts).map((payment) => {
    const member = membersById[payment.memberId];
    return {
      paidOn: payment.paidOn ? formatDate(payment.paidOn) : "",
      member: member ? fullName(member) : "Socio non trovato",
      reason: paymentReasonLabel(payment),
      amount: Number(payment.amountCents || 0) / 100,
      method: String(payment.method || ""),
      receiptNo: String(payment.receiptNo || ""),
    };
  });
}

/* --------------------------------- Scheda socio --------------------------------- */

export const MEMBER_CARD_ANAGRAFICA_COLUMNS: ExportColumn[] = [
  { header: "Campo", key: "field", width: 28 },
  { header: "Valore", key: "value", width: 44 },
];

export const MEMBER_CARD_CERTIFICATE_COLUMNS: ExportColumn[] = [
  { header: "Tipo", key: "type", width: 18 },
  { header: "Emissione", key: "issuedOn", width: 12 },
  { header: "Scadenza", key: "expiresOn", width: 12 },
  { header: "Stato", key: "status", width: 22 },
  { header: "Caricato il", key: "uploadedAt", width: 14 },
];

function buildMemberCardAnagraficaRows(member: any): ExportRow[] {
  const guardians = memberGuardians(member);
  const primary = primaryGuardian(guardians);
  const rows: Array<[string, string]> = [
    ["Codice socio", String(member?.id || "")],
    ["Nome", String(member?.firstName || "")],
    ["Cognome", String(member?.lastName || "")],
    ["Codice fiscale", String(member?.fiscalCode || "")],
    ["Email", String(member?.email || "")],
    ["Telefono", String(member?.phone || "")],
    ["Data di nascita", member?.birthDate ? formatDate(member.birthDate) : ""],
    ["Genere", String(member?.gender || "")],
    ["Stato", memberStatusLabel(member?.status)],
    ["Indirizzo", String(member?.address || "")],
    ["Città", String(member?.city || "")],
    ["Provincia", String(member?.province || "")],
    ["CAP", String(member?.postalCode || "")],
    ["Nazione", String(member?.country || "")],
    ["Taglia", String(member?.jerseySize || "")],
    ["Iscritto dal", member?.joinedOn ? formatDate(member.joinedOn) : ""],
    ["Tutore", String(primary?.name || member?.guardianName || "")],
    ["Telefono tutore", String(primary?.phone || member?.guardianPhone || "")],
    ["Email tutore", String(primary?.email || member?.guardianEmail || "")],
    ["Nucleo familiare", guardianFamilyLabel(guardians)],
    ["Contatto emergenza", String(member?.emergencyName || "")],
    ["Telefono emergenza", String(member?.emergencyPhone || "")],
    ["Tag", Array.isArray(member?.tags) ? member.tags.join(", ") : String(member?.tags || "")],
    ["Note", String(member?.notes || "")],
  ];
  return rows.map(([field, value]) => ({ field, value }));
}

function buildMemberCardCertificateRows(certs: any[]): ExportRow[] {
  return [...(certs || [])]
    .sort((a, b) => String(b.uploadedAt || "").localeCompare(String(a.uploadedAt || "")))
    .map((cert) => ({
      type: String(cert.certType || ""),
      issuedOn: cert.issuedOn ? formatDate(cert.issuedOn) : "",
      expiresOn: cert.expiresOn ? formatDate(cert.expiresOn) : "",
      status: certificateStatus(cert).label,
      uploadedAt: cert.uploadedAt ? formatDate(cert.uploadedAt) : "",
    }));
}

export type MemberCardExportInput = {
  member: any;
  certificates?: any[];
  memberships?: any[];
  payments?: any[];
  orders?: any[];
  orderItems?: any[];
};

/** Sezioni della scheda socio: anagrafica, certificati, tesseramenti, quote e ordini. */
export function buildMemberCardExport(input: MemberCardExportInput): ExportSection[] {
  const member = input?.member || {};
  return [
    { title: "Anagrafica", columns: MEMBER_CARD_ANAGRAFICA_COLUMNS, rows: buildMemberCardAnagraficaRows(member) },
    { title: "Certificati", columns: MEMBER_CARD_CERTIFICATE_COLUMNS, rows: buildMemberCardCertificateRows(input?.certificates || []) },
    { title: "Tesseramenti", columns: MEMBERSHIP_COLUMNS, rows: buildMembershipsExport(input?.memberships || [], [member]) },
    { title: "Quote", columns: PAYMENT_COLUMNS, rows: buildPaymentsExport(input?.payments || [], [member]) },
    { title: "Ordini", columns: ORDER_COLUMNS, rows: buildOrdersExport(input?.orders || [], input?.orderItems || []) },
  ];
}

/* ------------------------------------------ CSV ------------------------------------------ */

function csvCell(column: ExportColumn, value: string | number | undefined): string {
  let text: string;
  if (typeof value === "number") {
    text = column.money ? value.toFixed(2).replace(".", ",") : String(value).replace(".", ",");
  } else {
    text = String(value ?? "");
    if (/^[=@\t\r]/.test(text) || /^[+-](?![0-9]+([.,][0-9]+)?%?$)/.test(text)) text = `'${text}`;
  }
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV delle righe esportate: separatore «;» e numeri con la virgola, come Excel italiano. */
export function toCsv(columns: ExportColumn[], rows: ExportRow[]): string {
  const lines = [columns.map((c) => csvCell(c, c.header)).join(";")];
  for (const row of rows) lines.push(columns.map((c) => csvCell(c, row[c.key])).join(";"));
  return `${lines.join("\r\n")}\r\n`;
}

function quoteCsvText(text: string): string {
  if (/^[=@\t\r]/.test(text) || /^[+-](?![0-9]+([.,][0-9]+)?%?$)/.test(text)) text = `'${text}`;
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV di più sezioni (per esempio la scheda socio): titolo, intestazioni e righe per ogni sezione. */
export function toSectionedCsv(sections: ExportSection[]): string {
  return (sections || [])
    .map((section) => `${quoteCsvText(section.title)}\r\n${toCsv(section.columns, section.rows)}`)
    .join("\r\n");
}


export const DISTRIBUTOR_COLUMNS: ExportColumn[] = [
  { header: "Articolo", key: "garment", width: 40 },
  { header: "Tipo prodotto", key: "garmentType", width: 22 },
  { header: "Taglia/Variante", key: "variant", width: 18 },
  { header: "Variazione", key: "variation", width: 28 },
  { header: "Quantità totale", key: "quantity", width: 16 },
  { header: "Prezzo unitario", key: "unitPrice", width: 16, money: true },
  { header: "Totale", key: "lineTotal", width: 14, money: true },
];

/** File pronto per il distributore: totali per articolo e taglia, solo ordini non annullati. */
export function buildDistributorExport(orders: any[], orderItems: any[], filters: OrderFilters = {}, catalog: OrderCatalogEntry[] = []): ExportRow[] {
  orderItems = enrichOrderItems(orderItems, catalog);
  const valid = new Set(filterOrdersForList(orders, filters).filter((o) => !["annullato", "bozza"].includes(orderStage(o.status))).map((o) => o.id));
  const agg = new Map<string, ExportRow>();
  for (const item of orderItems) {
    if (!valid.has(item.orderId)) continue;
    const garment = String(item.nameSnapshot && item.nameSnapshot !== "Capo" ? item.nameSnapshot : `Articolo ${item.garmentId || ""}`.trim());
    const key = `${item.garmentId || garment}|${garment}|${item.categorySnapshot || ""}|${item.variantLabel || item.size || ""}|${item.variation || ""}|${item.unitPriceCents || 0}`;
    const row = agg.get(key) || {
      garment, garmentType: String(item.categorySnapshot || ""), variant: String(item.variantLabel || item.size || ""), variation: String(item.variation || ""),
      quantity: 0, unitPrice: Number(item.unitPriceCents || 0) / 100, lineTotal: 0,
    };
    row.quantity = Number(row.quantity) + Number(item.quantity || 0);
    row.lineTotal = Number(row.lineTotal) + (Number(item.lineTotalCents || 0) > 0 ? Number(item.lineTotalCents) : Number(item.quantity || 0) * Number(item.unitPriceCents || 0)) / 100;
    agg.set(key, row);
  }
  return [...agg.values()].sort((a, b) => String(a.garment).localeCompare(String(b.garment)) || String(a.variant).localeCompare(String(b.variant)) || String(a.variation).localeCompare(String(b.variation)));
}

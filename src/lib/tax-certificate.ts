/**
 * Certificazione annuale delle quote versate per la dichiarazione dei redditi:
 * funzioni pure che selezionano i pagamenti tracciati dell'anno (bonifico, POS,
 * carta, assegno; esclusi i contanti), li raggruppano per socio con i dati del
 * tutore per i minorenni, calcolano i totali e compongono le righe per CSV/XLSX.
 * Nessun accesso a Firestore.
 */

import { paymentReasonLabel, type ExportColumn, type ExportRow } from "./exports";
import { memberGuardians, primaryGuardian } from "./guardians";
import { ageFromBirthDate, euro, formatDate, fullName, todayInRome } from "./utils";

export const TRACEABLE_PAYMENT_METHODS = ["bonifico", "pos", "carta", "stripe", "assegno"] as const;

const TRACEABLE_METHOD_LABELS: Record<string, string> = {
  bonifico: "Bonifico",
  pos: "POS",
  carta: "Carta",
  stripe: "Stripe",
  assegno: "Assegno",
};

export type TaxCertificatePaymentRow = {
  paymentId: string;
  date: string;
  dateLabel: string;
  receiptNo: string;
  reason: string;
  amountCents: number;
  method: string;
  methodLabel: string;
};

export type TaxCertificateMemberBlock = {
  memberId: string;
  memberName: string;
  fiscalCode: string;
  isMinor: boolean;
  guardianName: string;
  guardianFiscalCode: string;
  payments: TaxCertificatePaymentRow[];
  totalCents: number;
};

export type TaxCertificate = {
  year: string;
  clubName: string;
  generatedOn: string;
  members: TaxCertificateMemberBlock[];
  paymentCount: number;
  totalCents: number;
  totalLabel: string;
};

export type TaxCertificateInput = {
  payments?: any[];
  members?: any[];
  year?: string | number;
  clubName?: string;
  today?: string;
};

export const CERTIFICATE_730_COLUMNS: ExportColumn[] = [
  { header: "Socio", key: "member", width: 28 },
  { header: "Codice fiscale", key: "fiscalCode", width: 20 },
  { header: "Tutore", key: "guardianName", width: 26 },
  { header: "Codice fiscale tutore", key: "guardianFiscalCode", width: 22 },
  { header: "Data", key: "date", width: 12 },
  { header: "Ricevuta", key: "receiptNo", width: 16 },
  { header: "Causale", key: "reason", width: 28 },
  { header: "Importo", key: "amount", width: 12, money: true },
  { header: "Metodo", key: "method", width: 12 },
];

function pickText(source: any, ...keys: string[]): string {
  for (const key of keys) {
    const value = source?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== "") return String(value).trim();
  }
  return "";
}

function cleanMethod(value: any): string {
  return String(value ?? "").trim().toLowerCase();
}

/** Vero se il metodo di pagamento è tracciabile ai fini della certificazione (esclude i contanti). */
export function isTraceablePaymentMethod(method: any): boolean {
  const raw = cleanMethod(method);
  return (TRACEABLE_PAYMENT_METHODS as readonly string[]).includes(raw);
}

/** Etichetta leggibile del metodo nella certificazione. */
export function taxCertificateMethodLabel(method: any): string {
  const raw = cleanMethod(method);
  if (!raw) return "—";
  return TRACEABLE_METHOD_LABELS[raw] || raw;
}

/** Vero se il socio è minorenne al 31 dicembre dell'anno della certificazione. */
export function isMinorForYear(member: any, year: string | number): boolean {
  const birthDate = pickText(member, "birthDate", "birth_date").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return false;
  const cleanYear = String(year ?? "").trim();
  if (!/^\d{4}$/.test(cleanYear)) return false;
  const age = ageFromBirthDate(birthDate, `${cleanYear}-12-31`);
  return age !== null && age < 18;
}

/** Compone la certificazione annuale delle quote versate per i soci con pagamenti tracciati nell'anno. */
export function buildTaxCertificate(input: TaxCertificateInput = {}): TaxCertificate {
  const today = String(input?.today || todayInRome());
  const rawYear = String(input?.year ?? "").trim();
  const year = /^\d{4}$/.test(rawYear) ? rawYear : today.slice(0, 4);
  const clubName = String(input?.clubName || "Pedale Bellariese").trim() || "Pedale Bellariese";
  const membersById: Record<string, any> = {};
  for (const member of input?.members || []) {
    if (member?.id) membersById[String(member.id)] = member;
  }
  const groups: Record<string, TaxCertificatePaymentRow[]> = {};
  for (const payment of input?.payments || []) {
    if (!payment) continue;
    const date = String(payment.paidOn || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.slice(0, 4) !== year) continue;
    if (!isTraceablePaymentMethod(payment.method)) continue;
    const amountCents = Math.round(Number(payment.amountCents || 0));
    if (amountCents <= 0) continue;
    const memberId = String(payment.memberId || payment.member_id || "").trim();
    const key = memberId || "__missing__";
    const row: TaxCertificatePaymentRow = {
      paymentId: String(payment.id || ""),
      date,
      dateLabel: formatDate(date),
      receiptNo: String(payment.receiptNo || "").trim(),
      reason: paymentReasonLabel(payment),
      amountCents,
      method: cleanMethod(payment.method),
      methodLabel: taxCertificateMethodLabel(payment.method),
    };
    (groups[key] = groups[key] || []).push(row);
  }
  const members: TaxCertificateMemberBlock[] = [];
  for (const [key, rows] of Object.entries(groups)) {
    if (!rows.length) continue;
    const member = key === "__missing__" ? null : membersById[key] || null;
    const primary = member ? primaryGuardian(memberGuardians(member)) : null;
    const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.receiptNo.localeCompare(b.receiptNo));
    members.push({
      memberId: member ? String(member.id || key) : "",
      memberName: member ? fullName(member) : "Socio non trovato",
      fiscalCode: member ? pickText(member, "fiscalCode", "fiscal_code") : "",
      isMinor: member ? isMinorForYear(member, year) : false,
      guardianName: primary?.name || "",
      guardianFiscalCode: primary?.fiscalCode || "",
      payments: sorted,
      totalCents: sorted.reduce((sum, row) => sum + row.amountCents, 0),
    });
  }
  members.sort((a, b) => a.memberName.localeCompare(b.memberName, "it"));
  const totalCents = members.reduce((sum, member) => sum + member.totalCents, 0);
  const paymentCount = members.reduce((sum, member) => sum + member.payments.length, 0);
  return {
    year,
    clubName,
    generatedOn: today,
    members,
    paymentCount,
    totalCents,
    totalLabel: euro(totalCents),
  };
}

/** Righe piatte per CSV/XLSX della certificazione: una riga per pagamento tracciato. */
export function buildTaxCertificateExportRows(certificate: TaxCertificate): ExportRow[] {
  const rows: ExportRow[] = [];
  for (const member of certificate?.members || []) {
    for (const payment of member.payments) {
      rows.push({
        member: member.memberName,
        fiscalCode: member.fiscalCode,
        guardianName: member.isMinor ? member.guardianName : "",
        guardianFiscalCode: member.isMinor ? member.guardianFiscalCode : "",
        date: payment.dateLabel,
        receiptNo: payment.receiptNo,
        reason: payment.reason,
        amount: payment.amountCents / 100,
        method: payment.methodLabel,
      });
    }
  }
  return rows;
}

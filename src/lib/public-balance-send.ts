/**
 * Invio del rendiconto annuale ai soci: scelta dei soci attivi con email valida,
 * deduplica per anno in `reminder_dispatches`, composizione di collegamento,
 * messaggio e riepilogo dell'esito. Funzioni pure senza accesso a Firestore.
 */

import { euro, fullName, isValidEmail, normalizeEmail } from "./utils";

export const PUBLIC_BALANCE_SEND_RULE = "rendiconto_annuale_soci";
const DEFAULT_CLUB_NAME = "Pedale Bellariese";

function cleanYear(value: any): string {
  const raw = String(value ?? "").trim();
  if (!/^\d{4}$/.test(raw)) return "";
  const year = Number(raw);
  return year >= 2000 && year <= 2100 ? raw : "";
}

export type PublicBalanceReportRecipient = {
  member: any;
  email: string;
  name: string;
};

export type PublicBalanceReportPlan = {
  year: string;
  toSend: PublicBalanceReportRecipient[];
  alreadySent: any[];
  skipped: any[];
};

export type PublicBalanceReportPlanInput = {
  year?: any;
  members?: any[];
  dispatches?: any[];
};

/**
 * Soci attivi con email valida da raggiungere per l'anno scelto: salta i soci
 * senza email valida o con email già usata da un altro socio, separa chi ha già
 * ricevuto il rendiconto per quell'anno (`reminder_dispatches`) e chi va inviato.
 */
export function planPublicBalanceReportRecipients(
  input: PublicBalanceReportPlanInput = {},
): PublicBalanceReportPlan {
  const year = cleanYear(input?.year);
  const plan: PublicBalanceReportPlan = { year, toSend: [], alreadySent: [], skipped: [] };
  if (!year) return plan;
  const sentMemberIds = new Set<string>();
  for (const dispatch of input?.dispatches || []) {
    if (!dispatch) continue;
    if (dispatch.ruleKey !== PUBLIC_BALANCE_SEND_RULE) continue;
    if (dispatch.entityType !== "member") continue;
    if (String(dispatch.dueKey ?? "").trim() !== year) continue;
    const entityId = String(dispatch.entityId ?? "").trim();
    if (entityId) sentMemberIds.add(entityId);
  }
  const seenEmails = new Set<string>();
  for (const member of input?.members || []) {
    if (!member) continue;
    if (String(member.status ?? "").trim() !== "attivo") continue;
    const memberId = String(member.id ?? "").trim();
    const email = normalizeEmail(member.email);
    if (!memberId || !email || !isValidEmail(email)) {
      plan.skipped.push(member);
      continue;
    }
    if (seenEmails.has(email)) {
      plan.skipped.push(member);
      continue;
    }
    seenEmails.add(email);
    if (sentMemberIds.has(memberId)) {
      plan.alreadySent.push(member);
      continue;
    }
    const name = fullName(member);
    plan.toSend.push({
      member,
      email,
      name: name && name !== "—" ? name : email,
    });
  }
  return plan;
}

/** Link pubblico al rendiconto annuale dell'anno scelto, assoluto se c'è baseUrl. */
export function publicBalanceReportLink(baseUrl: any, year: any): string {
  const clean = cleanYear(year);
  const path = `/trasparenza${clean ? `?anno=${encodeURIComponent(clean)}` : ""}`;
  const base = String(baseUrl ?? "").trim().replace(/\/+$/, "");
  return base ? `${base}${path}` : path;
}

export type PublicBalanceReportMessageInput = {
  year?: any;
  incomeCents?: any;
  expenseCents?: any;
  balanceCents?: any;
  note?: any;
  clubName?: any;
  baseUrl?: any;
};

export type PublicBalanceReportMessage = {
  title: string;
  subject: string;
  bodyMd: string;
  year: string;
  link: string;
};

/** Compone titolo, oggetto e testo del messaggio con riepilogo, nota e link al rendiconto. */
export function buildPublicBalanceReportMessage(
  input: PublicBalanceReportMessageInput = {},
): PublicBalanceReportMessage {
  const year = cleanYear(input?.year) || String(input?.year ?? "").trim();
  const clubName = String(input?.clubName ?? "").trim() || DEFAULT_CLUB_NAME;
  const link = publicBalanceReportLink(input?.baseUrl, year);
  const title = year ? `Rendiconto annuale ${year}` : "Rendiconto annuale";
  const subject = year
    ? `${clubName} · rendiconto annuale ${year}`
    : `${clubName} · rendiconto annuale`;
  const lines = [
    "Ciao,",
    year
      ? `il rendiconto annuale del club per il **${year}** è pubblicato sul sito, nella pagina Trasparenza:`
      : "il rendiconto annuale del club è pubblicato sul sito, nella pagina Trasparenza:",
    `- **Incassato:** ${euro(input?.incomeCents)}\n- **Spese:** ${euro(input?.expenseCents)}\n- **Saldo:** ${euro(input?.balanceCents)}`,
  ];
  const note = String(input?.note ?? "").trim();
  if (note) lines.push(`**Nota del club:** ${note}`);
  lines.push(`[Apri il rendiconto annuale](${link})`);
  return { title, subject, bodyMd: lines.join("\n\n"), year, link };
}

export type PublicBalanceSendSummaryInput = {
  year?: any;
  sent?: any;
  alreadySent?: any;
  skipped?: any;
};

export type PublicBalanceSendSummary = {
  year: string;
  sent: number;
  alreadySent: number;
  skipped: number;
  total: number;
  message: string;
};

function count(value: any): number {
  const n = Math.floor(Number(value) || 0);
  return n > 0 ? n : 0;
}

/** Riepilogo leggibile dell'esito: inviati, già inviati e saltati. */
export function buildPublicBalanceSendSummary(
  input: PublicBalanceSendSummaryInput = {},
): PublicBalanceSendSummary {
  const year = cleanYear(input?.year) || String(input?.year ?? "").trim();
  const sent = count(input?.sent);
  const alreadySent = count(input?.alreadySent);
  const skipped = count(input?.skipped);
  const prefix = year ? `Rendiconto ${year}` : "Rendiconto annuale";
  const message = `${prefix}: ${sent} inviati, ${alreadySent} già inviati, ${skipped} saltati.`;
  return { year, sent, alreadySent, skipped, total: sent + alreadySent + skipped, message };
}

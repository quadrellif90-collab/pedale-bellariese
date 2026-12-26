/**
 * Testo del sollecito per una quota di tesseramento non incassata: funzione
 * pura che compone titolo, oggetto e corpo del messaggio con stagione, tipo
 * di tessera, importo e scadenza. Nessun accesso a Firestore.
 */

import { summarizeMembershipInstallments } from "./membership-installments";
import { euro, formatDate, fullName } from "./utils";

export type MembershipReminder = {
  title: string;
  subject: string;
  bodyMd: string;
  memberName: string;
  season: string;
  membershipType: string;
  amountLabel: string;
  dueDateLabel: string;
};

export type MembershipReminderInput = {
  member?: any;
  membership?: any;
  clubName?: string;
  today?: string;
};

function pickText(source: any, ...keys: string[]): string {
  for (const key of keys) {
    const value = source?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== "") return String(value).trim();
  }
  return "";
}

/** Compone il sollecito di pagamento per un tesseramento non ancora incassato. */
export function buildMembershipReminder(input: MembershipReminderInput = {}): MembershipReminder {
  const member = input?.member || {};
  const membership = input?.membership || {};
  const clubName = String(input?.clubName || "Pedale Bellariese").trim() || "Pedale Bellariese";
  const memberName = fullName(member);
  const firstName = pickText(member, "firstName", "first_name") || memberName;
  const season = pickText(membership, "seasonYear") || "—";
  const membershipType = pickText(membership, "membershipTypeName") || "Tesseramento";
  const hasFee = membership.feeCents !== undefined && membership.feeCents !== null && String(membership.feeCents).trim() !== "";
  const summary = summarizeMembershipInstallments(membership, input.today);
  const amountLabel = summary.hasPlan ? euro(summary.remainingCents) : hasFee ? euro(membership.feeCents) : "—";
  const dueDateLabel = summary.hasPlan
    ? summary.nextDueDate
      ? formatDate(summary.nextDueDate)
      : "non indicata"
    : membership.validUntil
      ? formatDate(membership.validUntil)
      : "non indicata";
  const title = `Sollecito quota ${season}`;
  const subject = `${title} · ${clubName}`;
  const amountsBlock = summary.hasPlan
    ? `- **Saldo residuo**: ${amountLabel}
- **Rate**: ${summary.paidCount}/${summary.totalCount} pagate, ${summary.unpaidCount} da pagare${summary.overdueCount ? ` (${summary.overdueCount} scadute)` : ""}
- **Prossima scadenza**: ${dueDateLabel}`
    : `- **Importo**: ${amountLabel}
- **Scadenza**: ${dueDateLabel}`;
  const bodyMd = `Ciao ${firstName},

risulta ancora da incassare la quota del tuo tesseramento:

- **Stagione**: ${season}
- **Tipo tessera**: ${membershipType}
${amountsBlock}

Puoi regolarizzare in sede oppure con bonifico seguendo le istruzioni nella tua area soci. Se hai già pagato, avvisa la segreteria: aggiorneremo la scheda.

Grazie,
${clubName}`;
  return {
    title,
    subject,
    bodyMd,
    memberName,
    season,
    membershipType,
    amountLabel,
    dueDateLabel,
  };
}

import { phoneIsVerified, validateFiscalCode } from "./identity-validation";
export type MemberIdentityInput = {
  email?: string;
  fiscalCode?: string;
  birthDate?: string;
  cardNumber?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
};

export const normEmail = (v: unknown) => String(v || "").trim().toLowerCase();
export const normFiscalCode = (v: unknown) => String(v || "").replace(/[^a-z0-9]/gi, "").toUpperCase();
export const normCardNumber = (v: unknown) => String(v || "").replace(/[^a-z0-9]/gi, "").toUpperCase();
export const normDate = (v: unknown) => String(v || "").slice(0, 10);

export function memberCardNumbers(member: any, memberships: any[] = []): string[] {
  const values = [member?.cardNumber, member?.membershipNumber, member?.tessera,
    ...memberships.filter((m) => String(m?.memberId || "") === String(member?.id || "")).map((m) => m?.cardNumber)];
  return [...new Set(values.map(normCardNumber).filter(Boolean))];
}

/** Identità forte: CF esatto oppure tessera + data nascita. Nome/telefono non bastano mai. */
export function identityMatch(member: any, input: MemberIdentityInput, memberships: any[] = []) {
  const reasons: string[] = [];
  const cf = normFiscalCode(input.fiscalCode);
  const memberCf = normFiscalCode(member?.fiscalCode);
  if (cf && memberCf && cf === memberCf) reasons.push("codice-fiscale");
  const card = normCardNumber(input.cardNumber);
  const birth = normDate(input.birthDate);
  if (card && birth && birth === normDate(member?.birthDate) && memberCardNumbers(member, memberships).includes(card)) {
    reasons.push("tessera-data-nascita");
  }
  return { ok: reasons.length > 0, reasons };
}

export function identityMismatch(member: any, input: MemberIdentityInput, memberships: any[] = []) {
  const mismatches: string[] = [];
  const cf = normFiscalCode(input.fiscalCode), memberCf = normFiscalCode(member?.fiscalCode);
  if (cf && memberCf && cf !== memberCf) mismatches.push("codice-fiscale-diverso");
  const birth = normDate(input.birthDate), memberBirth = normDate(member?.birthDate);
  if (birth && memberBirth && birth !== memberBirth) mismatches.push("data-nascita-diversa");
  const card = normCardNumber(input.cardNumber);
  if (card && memberCardNumbers(member, memberships).length && !memberCardNumbers(member, memberships).includes(card)) {
    mismatches.push("tessera-diversa");
  }
  return mismatches;
}

/**
 * Candidati suggeriti all'admin da registrazione libera.
 * Solo segnali forti/indirizzo email: mai nome o telefono da soli, mai auto-merge.
 */
export function suggestedMemberMatches(members: any[], input: MemberIdentityInput, memberships: any[] = [], excludeId = "") {
  const email = normEmail(input.email);
  return members
    .filter((m) => m && String(m.id) !== String(excludeId) && !m.contactOnly)
    .map((member) => {
      const reasons: string[] = [];
      if (email && email === normEmail(member.email)) reasons.push("email-scheda");
      const phone=String(input.phone||"").replace(/\D/g,""), memberPhone=String(member.phone||"").replace(/\D/g,"");
      if(phone.length>=9 && phone===memberPhone) reasons.push("telefono-solo-suggerimento");
      reasons.push(...identityMatch(member, input, memberships).reasons);
      const score = reasons.includes("codice-fiscale") ? 100
        : reasons.includes("tessera-data-nascita") ? 90
        : reasons.includes("email-scheda") ? 70
        : reasons.includes("telefono-solo-suggerimento") ? 10 : 0;
      return { member, reasons: [...new Set(reasons)], score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
}

export function duplicateIdentityConflicts(members: any[], member: any) {
  const email = normEmail(member?.email), cf = normFiscalCode(member?.fiscalCode);
  return members.filter((m) => m && String(m.id) !== String(member?.id) && (
    (email && normEmail(m.email) === email) || (cf && normFiscalCode(m.fiscalCode) === cf)
  ));
}

export function canApproveMemberLink(input: {
  request: any; target: any; emailVerified: boolean; memberships?: any[]; phoneRequired?: boolean;
}) {
  const { request, target } = input;
  if (!request?.userId) return { ok: false, reason: "Richiesta senza account." };
  if (!target) return { ok: false, reason: "Scheda suggerita non trovata." };
  if (target.userId && String(target.userId) !== String(request.userId)) {
    return { ok: false, reason: "Scheda già collegata a un altro account." };
  }
  if (!input.emailVerified) return { ok: false, reason: "Email registrazione non verificata." };
  if (input.phoneRequired && !phoneIsVerified(request)) return { ok: false, reason: "Cellulare non verificato: approvazione bloccata dalla configurazione club." };
  const cfCheck = validateFiscalCode(request.fiscalCode, request.birthDate || "");
  if (cfCheck.present && !cfCheck.ok) return { ok: false, reason: "Codice fiscale non valido o non coerente con la data di nascita." };
  const identity = identityMatch(target, request, input.memberships || []);
  const sameEmail = normEmail(request.email) === normEmail(target.email);
  if (!sameEmail && !identity.ok) {
    return { ok: false, reason: "Email diversa senza identità forte verificata (CF oppure tessera+data nascita)." };
  }
  const mismatches = identityMismatch(target, request, input.memberships || []);
  if (mismatches.length) return { ok: false, reason: `Dati identità discordanti: ${mismatches.join(", ")}.` };
  return { ok: true, reason: sameEmail ? "email-scheda-verificata" : identity.reasons.join(",") };
}

/** Decisione identità per attivazione da invito personale. Se la scheda ha dati verificabili, serve identità forte. */
export function activationIdentityDecision(member: any, input: MemberIdentityInput, memberships: any[] = []) {
  const mismatches = identityMismatch(member, input, memberships);
  const verifiable = Boolean(normFiscalCode(member?.fiscalCode) || (normDate(member?.birthDate) && memberCardNumbers(member, memberships).length));
  const match = identityMatch(member, input, memberships);
  const cfCheck = validateFiscalCode(input.fiscalCode, input.birthDate || "");
  if (cfCheck.present && !cfCheck.ok) mismatches.push("codice-fiscale-non-valido");
  return { ok: mismatches.length === 0 && (!verifiable || match.ok), verifiable, mismatches, reasons: match.reasons };
}

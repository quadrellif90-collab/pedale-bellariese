/**
 * Tessera socio: funzione pura che compone i dati mostrati sulla tessera
 * (nome e cognome, stagione, numero tessera o codice socio, stato del
 * certificato, QR del check-in e avvisi). Nessun accesso a Firestore.
 */

import { certificateStatus, latestCertificateByMember, memberStatusLabel, type CertStatus } from "./domain";
import { fullName, todayInRome } from "./utils";

export type MembershipCardWarning = { tone: "warn" | "error"; text: string };

export type MembershipCardData = {
  memberId: string;
  fullName: string;
  season: string;
  cardNumber: string;
  cardNumberLabel: string;
  federation: string;
  membershipType: string;
  validUntil: string;
  memberActive: boolean;
  memberStatusLabel: string;
  certificate: CertStatus;
  certificateExpiresOn: string;
  qrLink: string;
  clubName: string;
  warnings: MembershipCardWarning[];
};

export type MembershipCardInput = {
  member: any;
  certificates?: any[];
  memberships?: any[];
  year?: number;
  today?: string;
  qrLink?: string;
  clubName?: string;
};

/** Stagione della tessera: anno solare corrente in Italia. */
export function currentSeasonYear(today = todayInRome()): number {
  const year = Number(String(today || "").slice(0, 4));
  return Number.isFinite(year) && year > 2000 ? year : new Date().getFullYear();
}

/** Compone i dati della tessera del socio a partire da anagrafica, certificati e tesseramenti. */
export function buildMembershipCard(input: MembershipCardInput): MembershipCardData {
  const member = input?.member || {};
  const today = String(input?.today || todayInRome());
  const year = Number(input?.year) || currentSeasonYear(today);
  const memberships = Array.isArray(input?.memberships) ? input.memberships : [];
  const membership =
    memberships.find((row) => Number(row?.seasonYear) === year) ||
    [...memberships].sort((a, b) => Number(b?.seasonYear || 0) - Number(a?.seasonYear || 0))[0] ||
    null;
  const certificates = Array.isArray(input?.certificates) ? input.certificates : [];
  const memberId = String(member?.id || "");
  const latestCert = latestCertificateByMember(certificates)[memberId] || certificates[0] || null;
  const certificate = certificateStatus(latestCert, undefined, today);
  const memberStatus = String(member?.status || "");
  const memberActive = memberStatus === "attivo";
  const federation = String(membership?.federation || "").trim();
  const cardNumber = String(membership?.cardNumber || memberId).trim();
  const cardNumberLabel = membership?.cardNumber
    ? federation
      ? `Tessera ${federation} ${cardNumber}`
      : `Tessera ${cardNumber}`
    : `Codice socio ${cardNumber}`;
  const warnings: MembershipCardWarning[] = [];
  if (!memberActive) {
    warnings.push({
      tone: "warn",
      text:
        memberStatus === "in_attesa"
          ? "Scheda socio in attesa di approvazione: la tessera è valida dopo l'approvazione della segreteria."
          : "Socio non attivo: la tessera non è valida finché la segreteria non riattiva la scheda.",
    });
  }
  if (certificate.code === "scaduto") {
    warnings.push({
      tone: "error",
      text: "Certificato medico scaduto: carica il rinnovo nell'area soci per essere in regola.",
    });
  }
  return {
    memberId,
    fullName: fullName(member),
    season: String(year),
    cardNumber,
    cardNumberLabel,
    federation,
    membershipType: String(membership?.membershipTypeName || "").trim(),
    validUntil: String(membership?.validUntil || ""),
    memberActive,
    memberStatusLabel: memberStatus ? memberStatusLabel(memberStatus) : "—",
    certificate,
    certificateExpiresOn: String(latestCert?.expiresOn || ""),
    qrLink: String(input?.qrLink || ""),
    clubName: String(input?.clubName || "Pedale Bellariese"),
    warnings,
  };
}

/**
 * Tessera del socio per il gestionale: restituisce null se il socio non esiste
 * o non ha un id, così la pagina di stampa risponde 404.
 */
export function buildStaffMembershipCard(input: MembershipCardInput): MembershipCardData | null {
  const member = input?.member;
  if (!member || typeof member !== "object" || !String(member.id || "").trim()) return null;
  return buildMembershipCard(input);
}

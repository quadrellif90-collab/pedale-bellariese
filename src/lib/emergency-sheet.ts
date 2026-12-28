/**
 * Foglio di emergenza degli iscritti confermati a un evento: una riga per
 * iscritto con nome, data di nascita, telefoni, contatto di emergenza, stato
 * del certificato e della quota. Funzione pura, senza Firestore, coperta dai
 * test unitari.
 */

import { certificateStatus, latestCertificateByMember, paymentStatusLabel } from "./domain";
import { sortMembershipsForList } from "./exports";
import { memberGuardians, primaryGuardian } from "./guardians";
import { ageFromBirthDate, fullName, todayInRome } from "./utils";

function pickText(source: any, ...keys: string[]): string {
  for (const key of keys) {
    const value = source?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== "") return String(value).trim();
  }
  return "";
}

export type EmergencySheetRow = {
  registrationId: string;
  memberId: string;
  memberFound: boolean;
  name: string;
  lastName: string;
  firstName: string;
  birthDate: string;
  minor: boolean;
  phone: string;
  /** Numero del tutore: solo per i minorenni, vuoto per gli adulti. */
  guardianPhone: string;
  emergencyName: string;
  emergencyPhone: string;
  emergencyContact: string;
  certificateLabel: string;
  feeLabel: string;
};

export type EmergencySheetInput = {
  eventId: string;
  /** Giorno dell'evento a Roma (YYYY-MM-DD): minorenni, certificato e stagione si valutano a quella data. */
  eventDay?: string;
  registrations?: any[];
  members?: any[];
  certificates?: any[];
  memberships?: any[];
  year?: number;
  today?: string;
};

/** Compone le righe del foglio: solo iscritti confermati, una riga per socio, ordinate per cognome. */
export function buildEmergencySheetRows(input: EmergencySheetInput): EmergencySheetRow[] {
  const eventId = String(input?.eventId || "");
  const today = String(input?.today || todayInRome());
  const eventDay = /^\d{4}-\d{2}-\d{2}$/.test(String(input?.eventDay || "")) ? String(input?.eventDay) : "";
  const statusDay = eventDay || today;
  const year = Number(input?.year) || Number(statusDay.slice(0, 4));

  const membersById: Record<string, any> = {};
  for (const member of input?.members || []) {
    if (member?.id) membersById[String(member.id)] = member;
  }
  const latestCertificates = latestCertificateByMember(input?.certificates || []);
  const membershipByMember: Record<string, any> = {};
  for (const membership of sortMembershipsForList(input?.memberships || [])) {
    if (!membership?.memberId || Number(membership.seasonYear) !== year) continue;
    if (!membershipByMember[membership.memberId]) membershipByMember[membership.memberId] = membership;
  }

  const rows: EmergencySheetRow[] = [];
  const seen = new Set<string>();
  for (const registration of input?.registrations || []) {
    if (!registration || registration.eventId !== eventId) continue;
    if (registration.status !== "confermata") continue;
    const memberId = String(registration.memberId || "");
    const dedupeKey = memberId || `reg:${registration.id || ""}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const member = memberId ? membersById[memberId] || null : null;
    const memberFound = Boolean(member);
    const firstName = memberFound ? pickText(member, "firstName", "first_name") : "";
    const lastName = memberFound ? pickText(member, "lastName", "last_name") : "";
    const birthDate = memberFound ? pickText(member, "birthDate", "birth_date").slice(0, 10) : "";
    const age = ageFromBirthDate(birthDate, statusDay);
    const minor = age !== null && age < 18;
    const phone = memberFound ? pickText(member, "phone", "telefono") : "";
    const guardianPhone = minor && memberFound ? primaryGuardian(memberGuardians(member))?.phone || "" : "";
    const emergencyName = memberFound ? pickText(member, "emergencyName", "emergency_name") : "";
    const emergencyPhone = memberFound ? pickText(member, "emergencyPhone", "emergency_phone") : "";
    const certificateLabel = certificateStatus(memberId ? latestCertificates[memberId] || null : null, undefined, statusDay).label;
    const membership = memberId ? membershipByMember[memberId] || null : null;
    const feeLabel = membership ? paymentStatusLabel(String(membership.paymentStatus || "")) : "Nessun tesseramento";

    rows.push({
      registrationId: String(registration.id || ""),
      memberId,
      memberFound,
      name: memberFound ? fullName(member) : "Socio non trovato",
      lastName,
      firstName,
      birthDate,
      minor,
      phone,
      guardianPhone,
      emergencyName,
      emergencyPhone,
      emergencyContact: [emergencyName, emergencyPhone].filter(Boolean).join(" · "),
      certificateLabel,
      feeLabel,
    });
  }

  return rows.sort((a, b) => {
    if (a.memberFound !== b.memberFound) return a.memberFound ? -1 : 1;
    return (
      a.lastName.localeCompare(b.lastName, "it", { sensitivity: "base" }) ||
      a.firstName.localeCompare(b.firstName, "it", { sensitivity: "base" }) ||
      a.name.localeCompare(b.name, "it", { sensitivity: "base" })
    );
  });
}

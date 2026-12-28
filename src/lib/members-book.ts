/**
 * Libro dei soci: funzioni pure che compongono le righe del registro (numero
 * progressivo dato dal numero tessera o dal codice socio, cognome e nome,
 * codice fiscale, tipo socio, data di ammissione, eventuale data di dimissione
 * e stato), l'ordinamento per numero, i totali, il titolo con la stagione e le
 * righe per CSV/XLSX. Nessun accesso a Firestore, coperta dai test unitari.
 */

import { memberStatusLabel } from "./domain";
import type { ExportColumn, ExportRow } from "./exports";
import { guardianFamilyLabel, minorGuardians } from "./guardians";
import { formatDate, fullName, todayInRome } from "./utils";

export const MEMBERS_BOOK_NOTE =
  "Le ammissioni e le dimissioni sono deliberate dall'assemblea dei soci e annotate nel presente libro.";

export type MembersBookRow = {
  memberId: string;
  /** Numero progressivo nel libro: numero tessera del tesseramento o codice socio. */
  number: string;
  name: string;
  lastName: string;
  firstName: string;
  fiscalCode: string;
  /** Nucleo familiare (tutori) per i soci minorenni. */
  family: string;
  memberType: string;
  joinedOn: string;
  joinedOnLabel: string;
  leftOn: string;
  leftOnLabel: string;
  status: string;
  statusLabel: string;
  /** Colonna Firma/Note lasciata vuota per la firma a mano. */
  signatureNote: string;
};

export type MembersBookRowsInput = {
  members?: any[];
  memberships?: any[];
  seasonYear?: any;
  today?: string;
};

export type MembersBookInput = MembersBookRowsInput & {
  clubName?: string;
  today?: string;
};

export type MembersBook = {
  clubName: string;
  seasonYear: number;
  title: string;
  generatedOn: string;
  rows: MembersBookRow[];
  total: number;
  note: string;
};

export const MEMBERS_BOOK_COLUMNS: ExportColumn[] = [
  { header: "N.", key: "number", width: 12 },
  { header: "Cognome e nome", key: "name", width: 30 },
  { header: "Codice fiscale", key: "fiscalCode", width: 20 },
  { header: "Nucleo familiare", key: "family", width: 32 },
  { header: "Tipo socio", key: "memberType", width: 18 },
  { header: "Ammesso il", key: "joinedOnLabel", width: 14 },
  { header: "Dimesso il", key: "leftOnLabel", width: 14 },
  { header: "Stato", key: "statusLabel", width: 12 },
  { header: "Firma/Note", key: "signatureNote", width: 24 },
];

function pickText(source: any, ...keys: string[]): string {
  for (const key of keys) {
    const value = source?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== "") return String(value).trim();
  }
  return "";
}

function cleanYear(value: any): number {
  const year = Number(value);
  return Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : 0;
}

function membershipSeason(membership: any): number {
  const year = Number(membership?.seasonYear ?? membership?.season_year);
  return Number.isFinite(year) && year > 0 ? Math.trunc(year) : 0;
}

function membershipsByMember(memberships: any[] = []): Record<string, any[]> {
  const map: Record<string, any[]> = {};
  for (const membership of memberships || []) {
    const memberId = pickText(membership, "memberId", "member_id");
    if (!memberId) continue;
    if (!map[memberId]) map[memberId] = [];
    map[memberId].push(membership);
  }
  for (const key of Object.keys(map)) {
    map[key].sort((a, b) => membershipSeason(b) - membershipSeason(a));
  }
  return map;
}

function resolveNumber(member: any, memberMemberships: any[], seasonYear: number): string {
  const withCard = memberMemberships.filter((ms) => pickText(ms, "cardNumber", "card_number"));
  const cardMembership =
    withCard.find((ms) => seasonYear > 0 && membershipSeason(ms) === seasonYear) || withCard[0] || null;
  const cardNumber = cardMembership ? pickText(cardMembership, "cardNumber", "card_number") : "";
  if (cardNumber) return cardNumber;
  return pickText(member, "cardNumber", "card_number", "id", "memberCode", "member_code");
}

function resolveMemberType(member: any, memberMemberships: any[], seasonYear: number): string {
  const explicit = pickText(member, "memberType", "member_type", "tipoSocio", "tipo_socio", "type");
  if (explicit) return explicit;
  const active = memberMemberships.find((ms) => seasonYear > 0 && membershipSeason(ms) === seasonYear);
  const latest = memberMemberships[0] || null;
  return (
    pickText(active, "membershipTypeName", "membership_type_name") ||
    pickText(latest, "membershipTypeName", "membership_type_name")
  );
}

function resolveLeftOn(member: any): string {
  return pickText(member, "leftOn", "left_on", "resignedOn", "resigned_on", "leftDate", "left_date");
}

function compareRows(a: MembersBookRow, b: MembersBookRow): number {
  const aNumber = a.number;
  const bNumber = b.number;
  if (!aNumber !== !bNumber) return aNumber ? -1 : 1;
  const aDigits = /^\d+$/.test(aNumber);
  const bDigits = /^\d+$/.test(bNumber);
  if (aDigits !== bDigits) return aDigits ? -1 : 1;
  if (aDigits && bDigits) {
    const diff = Number(aNumber) - Number(bNumber);
    if (diff !== 0) return diff;
  }
  return (
    aNumber.localeCompare(bNumber, "it", { numeric: true, sensitivity: "base" }) ||
    a.lastName.localeCompare(b.lastName, "it", { sensitivity: "base" }) ||
    a.firstName.localeCompare(b.firstName, "it", { sensitivity: "base" }) ||
    a.name.localeCompare(b.name, "it", { sensitivity: "base" })
  );
}

/**
 * Righe del libro ordinate per numero progressivo (numero tessera o codice
 * socio); a parità di numero si ordina per cognome e nome.
 */
export function buildMembersBookRows(input: MembersBookRowsInput = {}): MembersBookRow[] {
  const seasonYear = cleanYear(input?.seasonYear);
  const today = pickText(input, "today") || todayInRome();
  const membershipsMap = membershipsByMember(Array.isArray(input?.memberships) ? input.memberships : []);
  const rows: MembersBookRow[] = [];
  for (const member of Array.isArray(input?.members) ? input.members : []) {
    if (!member) continue;
    const memberId = pickText(member, "id", "memberCode", "member_code");
    const memberMemberships = membershipsMap[memberId] || [];
    const number = resolveNumber(member, memberMemberships, seasonYear);
    const joinedOn = pickText(member, "joinedOn", "joined_on", "admittedOn", "admitted_on");
    const leftOn = resolveLeftOn(member);
    const status = pickText(member, "status");
    rows.push({
      memberId,
      number,
      name: fullName(member),
      lastName: pickText(member, "lastName", "last_name"),
      firstName: pickText(member, "firstName", "first_name"),
      fiscalCode: pickText(member, "fiscalCode", "fiscal_code"),
      family: guardianFamilyLabel(minorGuardians(member, today)),
      memberType: resolveMemberType(member, memberMemberships, seasonYear),
      joinedOn,
      joinedOnLabel: joinedOn ? formatDate(joinedOn, "") : "",
      leftOn,
      leftOnLabel: leftOn ? formatDate(leftOn, "") : "",
      status,
      statusLabel: memberStatusLabel(status),
      signatureNote: "",
    });
  }
  return rows.sort(compareRows);
}

/** Compone il libro dei soci con titolo, stagione, righe ordinate, totale e nota. */
export function buildMembersBook(input: MembersBookInput = {}): MembersBook {
  const today = pickText(input, "today") || todayInRome();
  const seasonYear = cleanYear(input?.seasonYear) || cleanYear(today.slice(0, 4)) || new Date().getFullYear();
  const clubName = pickText(input, "clubName") || "Pedale Bellariese";
  const rows = buildMembersBookRows({
    members: input?.members,
    memberships: input?.memberships,
    seasonYear,
    today,
  });
  return {
    clubName,
    seasonYear,
    title: `Libro dei soci – stagione ${seasonYear}`,
    generatedOn: today,
    rows,
    total: rows.length,
    note: MEMBERS_BOOK_NOTE,
  };
}

/** Righe CSV/XLSX del libro: stesse colonne e stessi dati del foglio stampato. */
export function buildMembersBookExportRows(rows: MembersBookRow[] = []): ExportRow[] {
  return (rows || []).map((row) => ({
    number: row.number,
    name: row.name,
    fiscalCode: row.fiscalCode,
    family: row.family,
    memberType: row.memberType,
    joinedOnLabel: row.joinedOnLabel,
    leftOnLabel: row.leftOnLabel,
    statusLabel: row.statusLabel,
    signatureNote: row.signatureNote,
  }));
}

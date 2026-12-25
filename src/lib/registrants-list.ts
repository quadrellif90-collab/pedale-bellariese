/**
 * Lista iscritti con i pettorali: funzione pura che compone le righe del foglio
 * di stampa di un evento (numero progressivo, pettorale, socio, email e stato
 * della quota) per l'elenco degli iscritti confermati ordinati per cognome.
 * Il pettorale resta vuoto quando l'iscrizione non ce l'ha ancora, così si può
 * scrivere a mano sul foglio. Nessun accesso a Firestore, coperta dai test.
 */

import { paymentStatusLabel } from "./domain";
import { fullName } from "./utils";

function pickText(source: any, ...keys: string[]): string {
  for (const key of keys) {
    const value = source?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== "") return String(value).trim();
  }
  return "";
}

export type RegistrantsListRow = {
  registrationId: string;
  memberId: string;
  memberFound: boolean;
  /** Numero progressivo sul foglio (1, 2, 3…), assegnato dopo l'ordinamento per cognome. */
  number: number;
  /** Pettorale dell'iscrizione, "" quando è ancora da assegnare. */
  bibNumber: string;
  name: string;
  lastName: string;
  firstName: string;
  email: string;
  /** Stato della quota dell'iscrizione («Pagato», «Da pagare», «Esente»…). */
  feeLabel: string;
};

export type RegistrantsListInput = {
  eventId: string;
  registrations?: any[];
  members?: any[];
};

/**
 * Righe del foglio: solo le iscrizioni confermate dell'evento, una per socio,
 * ordinate per cognome e nome; chi non ha più la scheda socio finisce in fondo.
 */
export function buildRegistrantsListRows(input: RegistrantsListInput = { eventId: "" }): RegistrantsListRow[] {
  const eventId = String(input?.eventId || "");
  const membersById: Record<string, any> = {};
  for (const member of input?.members || []) {
    if (member?.id) membersById[String(member.id)] = member;
  }

  const rows: Array<Omit<RegistrantsListRow, "number">> = [];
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
    rows.push({
      registrationId: String(registration.id || ""),
      memberId,
      memberFound,
      bibNumber: pickText(registration, "bibNumber", "bib_number"),
      name: memberFound ? fullName(member) : "Socio non trovato",
      lastName: memberFound ? pickText(member, "lastName", "last_name") : "",
      firstName: memberFound ? pickText(member, "firstName", "first_name") : "",
      email: memberFound ? pickText(member, "email") : "",
      feeLabel: paymentStatusLabel(String(registration.paymentStatus || "")),
    });
  }

  return rows
    .sort((a, b) => {
      if (a.memberFound !== b.memberFound) return a.memberFound ? -1 : 1;
      return (
        a.lastName.localeCompare(b.lastName, "it", { sensitivity: "base" }) ||
        a.firstName.localeCompare(b.firstName, "it", { sensitivity: "base" }) ||
        a.name.localeCompare(b.name, "it", { sensitivity: "base" })
      );
    })
    .map((row, index) => ({ ...row, number: index + 1 }));
}

/**
 * Lettera di benvenuto del socio: funzione pura che compone i dati del foglio
 * A4 (intestazione del club, data e luogo, destinatario, testo di benvenuto,
 * istruzioni per completare la scheda e caricare il certificato medico, dati
 * del socio, coordinate per i pagamenti se compilate e firma del club).
 * Nessun accesso a Firestore, coperta dai test unitari.
 */

import type { SiteSettings } from "./defaults";
import { formatDate, fullName, todayInRome } from "./utils";

export type WelcomeLetterRow = { label: string; value: string };

export type WelcomeLetterInstruction = { title: string; text: string };

export type WelcomeLetterData = {
  clubName: string;
  clubKicker: string;
  clubSede: string;
  clubEmail: string;
  clubPhone: string;
  clubContactLines: string[];
  dateLabel: string;
  placeLabel: string;
  datePlaceLabel: string;
  recipientName: string;
  recipientLines: string[];
  salutation: string;
  bodyParagraphs: string[];
  memberRows: WelcomeLetterRow[];
  instructions: WelcomeLetterInstruction[];
  paymentRows: WelcomeLetterRow[];
  paymentNote: string;
  membershipNote: string;
  hasPaymentInfo: boolean;
  signatureLabel: string;
  signatureClub: string;
};

export type WelcomeLetterInput = {
  member?: any;
  settings?: Partial<SiteSettings> | null;
  today?: string;
};

function text(value: any): string {
  return String(value ?? "").trim();
}

function pickText(source: any, ...keys: string[]): string {
  for (const key of keys) {
    const value = text(source?.[key]);
    if (value) return value;
  }
  return "";
}

/** Compone i dati della lettera di benvenuto a partire da socio e impostazioni del sito. */
export function buildWelcomeLetter(input: WelcomeLetterInput = {}): WelcomeLetterData {
  const member = input?.member || {};
  const settings = input?.settings || {};
  const today = text(input?.today) || todayInRome();

  const clubName = text(settings.club_name) || "Pedale Bellariese";
  const clubCity = text(settings.city);
  const clubAddress = text(settings.address);
  const clubSede = clubAddress && clubCity && clubAddress !== clubCity ? `${clubAddress} · ${clubCity}` : clubAddress || clubCity;
  const clubEmail = text(settings.email);
  const clubPhone = text(settings.phone);
  const clubContactLines = [clubSede, clubEmail, clubPhone].filter(Boolean);

  const dateLabel = formatDate(today, "");
  const placeLabel = clubCity || clubAddress;
  const datePlaceLabel = [placeLabel, dateLabel].filter(Boolean).join(", ");

  const name = fullName(member);
  const recipientName = name && name !== "—" ? name : "Socio";
  const firstName = pickText(member, "firstName", "first_name");

  const street = pickText(member, "address");
  const postalCode = pickText(member, "postalCode", "postal_code");
  const memberCity = pickText(member, "city");
  const province = pickText(member, "province").toUpperCase();
  const country = pickText(member, "country");
  const cityLine = [postalCode, memberCity].filter(Boolean).join(" ");
  const cityWithProvince = cityLine && province ? `${cityLine} (${province})` : cityLine || (province ? `(${province})` : "");
  const countryLine = country && !["italia", "italy"].includes(country.toLowerCase()) ? country : "";
  const recipientLines = [street, cityWithProvince, countryLine].filter(Boolean);

  const salutation = `Ciao ${firstName || (recipientName !== "Socio" ? recipientName : "socio")},`;

  const bodyParagraphs = [
    `A nome di tutto il ${clubName} ti diamo il benvenuto tra i nostri soci. Da oggi fai parte del gruppo e insieme condivideremo uscite, eventi e momenti di comunità.`,
    "Per iniziare nel modo migliore, ecco due passaggi da completare:",
  ];

  const instructions: WelcomeLetterInstruction[] = [
    {
      title: "Completa la tua scheda",
      text: clubEmail
        ? `Accedi all'area soci del sito e completa il tuo profilo con i dati anagrafici, i contatti e i consensi privacy. Per qualsiasi difficoltà scrivi alla segreteria a ${clubEmail}.`
        : "Accedi all'area soci del sito e completa il tuo profilo con i dati anagrafici, i contatti e i consensi privacy. Per qualsiasi difficoltà scrivi alla segreteria.",
    },
    {
      title: "Carica il certificato medico",
      text: "Per partecipare alle uscite e alle attività sportive serve un certificato medico valido: caricalo in PDF o foto dalla tua area soci. La segreteria lo verifica e ti avvisa quando è approvato.",
    },
  ];

  const memberRows: WelcomeLetterRow[] = [];
  const memberCode = pickText(member, "id", "memberCode", "member_code");
  const joinedOn = pickText(member, "joinedOn", "joined_on");
  const joinedOnLabel = joinedOn ? formatDate(joinedOn, "") : "";
  if (memberCode) memberRows.push({ label: "Codice socio", value: memberCode });
  if (joinedOnLabel) memberRows.push({ label: "Socio dal", value: joinedOnLabel });

  const iban = text(settings.iban);
  const ibanHolder = text(settings.iban_holder);
  const paymentNote = text(settings.payment_instructions);
  const membershipNote = text(settings.membership_note);
  const paymentRows: WelcomeLetterRow[] = [];
  if (iban) paymentRows.push({ label: "IBAN", value: iban });
  if (iban && ibanHolder) paymentRows.push({ label: "Intestatario", value: ibanHolder });
  const hasPaymentInfo = paymentRows.length > 0 || Boolean(paymentNote);

  return {
    clubName,
    clubKicker: "Lettera di benvenuto",
    clubSede,
    clubEmail,
    clubPhone,
    clubContactLines,
    dateLabel,
    placeLabel,
    datePlaceLabel,
    recipientName,
    recipientLines,
    salutation,
    bodyParagraphs,
    memberRows,
    instructions,
    paymentRows,
    paymentNote,
    membershipNote,
    hasPaymentInfo,
    signatureLabel: "Il consiglio direttivo",
    signatureClub: clubName,
  };
}

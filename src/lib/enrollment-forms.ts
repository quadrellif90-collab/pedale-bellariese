/**
 * Moduli di iscrizione pubblica (`enrollment_forms`, `enrollment_submissions`,
 * `consent_logs`). Funzioni pure, nessun accesso a Firestore: definiscono lo
 * schema del modulo e dei consensi, validano i dati inviati dal modulo
 * pubblico, decodificano la firma e compongono le righe del registro consensi.
 */

import {
  parseCustomFields,
  serializeCustomFields,
  validateEventAnswers,
  type EventAnswerValue,
  type EventCustomField,
} from "./event-custom-fields";
import { isValidEmail, normalizeEmail, normalizeFiscalCode, parseDateFlexible, slugify } from "./utils";

export const ENROLLMENT_TITLE_MAX = 140;
export const ENROLLMENT_DESCRIPTION_MAX = 2000;
export const ENROLLMENT_SLUG_MAX = 60;
export const ENROLLMENT_CONSENT_TEXT_MAX = 1000;
export const ENROLLMENT_CONSENT_VERSION_MAX = 30;
export const ENROLLMENT_CONSENTS_MAX = 20;
export const ENROLLMENT_SIGNATURE_MAX_BYTES = 1_500_000;
export const ENROLLMENT_SIGNATURE_MIN_BYTES = 100;
export const ENROLLMENT_MINOR_AGE = 18;
export const ENROLLMENT_DEFAULT_CONSENT_VERSION = "1.0";

export type EnrollmentConsent = {
  id: string;
  text: string;
  version: string;
  required: boolean;
};

export type EnrollmentConsentResponse = EnrollmentConsent & { accepted: boolean };

export type EnrollmentFormRecord = {
  slug: string;
  title: string;
  description: string;
  seasonYear: number;
  eventId: string;
  eventTitle: string;
  consents: EnrollmentConsent[];
  customFields: string;
  active: boolean;
};

function cleanText(value: unknown, max: number): string {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function isTrue(value: unknown): boolean {
  if (value === true) return true;
  return ["on", "true", "1", "si", "sì", "yes"].includes(String(value ?? "").trim().toLowerCase());
}

/** Slug del modulo pubblico (solo lettere minuscole, cifre e trattini). */
export function normalizeEnrollmentSlug(input: unknown): string {
  const base = slugify(input).slice(0, ENROLLMENT_SLUG_MAX).replace(/-+$/g, "");
  return base || "iscrizione";
}

/** Slug univoco rispetto a quelli già usati, con suffissi -2, -3… */
export function uniqueEnrollmentSlug(base: unknown, existingSlugs: Iterable<string> = []): string {
  const normalized = normalizeEnrollmentSlug(base);
  const used = new Set(Array.from(existingSlugs || []).map((s) => normalizeEnrollmentSlug(s)));
  if (!used.has(normalized)) return normalized;
  for (let n = 2; n < 1000; n++) {
    const suffix = `-${n}`;
    const head = normalized.slice(0, Math.max(1, ENROLLMENT_SLUG_MAX - suffix.length)).replace(/-+$/g, "");
    const candidate = `${head}${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${normalized.slice(0, ENROLLMENT_SLUG_MAX - 6)}-${Date.now().toString(36)}`;
}

/** Numero di richiesta leggibile, es. IS-2026-0001. */
export function enrollmentRequestNumber(year: unknown, sequence: unknown): string {
  const rawYear = String(year ?? "").trim().slice(0, 4);
  const y = /^\d{4}$/.test(rawYear) ? rawYear : new Date().getFullYear().toString();
  const n = Math.max(1, Math.trunc(Number(sequence) || 1));
  return `IS-${y}-${String(n).padStart(4, "0")}`;
}

/** Identificativo del consenso ricavato dal testo (univoco nell'elenco). */
export function consentIdFromText(text: unknown, existingIds: Iterable<string> = []): string {
  const used = new Set<string>(existingIds);
  const base =
    String(text ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "consenso";
  if (!used.has(base)) return base;
  for (let n = 2; n < 1000; n++) {
    const candidate = `${base}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/** Legge e normalizza lo schema dei consensi (stringa JSON o elenco). */
export function parseEnrollmentConsents(raw: unknown): EnrollmentConsent[] {
  let list: unknown = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      list = [];
    }
  }
  if (!Array.isArray(list)) return [];
  const out: EnrollmentConsent[] = [];
  const usedIds = new Set<string>();
  for (const item of list.slice(0, ENROLLMENT_CONSENTS_MAX)) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const text = cleanText(row.text, ENROLLMENT_CONSENT_TEXT_MAX);
    if (!text) continue;
    const version = cleanText(row.version, ENROLLMENT_CONSENT_VERSION_MAX) || ENROLLMENT_DEFAULT_CONSENT_VERSION;
    const rawId = String(row.id ?? "").trim().toLowerCase();
    const id = /^[a-z0-9][a-z0-9-]{0,47}$/.test(rawId) && !usedIds.has(rawId)
      ? rawId
      : consentIdFromText(text, usedIds);
    if (usedIds.has(id)) continue;
    usedIds.add(id);
    out.push({ id, text, version, required: Boolean(row.required) });
  }
  return out;
}

/** Serializza lo schema dei consensi per il salvataggio. */
export function serializeEnrollmentConsents(raw: unknown): string {
  return JSON.stringify(parseEnrollmentConsents(raw));
}

export type EnrollmentFormBuildResult =
  | { ok: true; data: EnrollmentFormRecord }
  | { ok: false; error: string };

export type EnrollmentFormInput = {
  title?: unknown;
  slug?: unknown;
  description?: unknown;
  seasonYear?: unknown;
  eventId?: unknown;
  eventTitle?: unknown;
  consents?: unknown;
  customFields?: unknown;
  active?: unknown;
  defaultSeasonYear?: number;
};

/** Valida e compone il documento di un modulo di iscrizione pubblica. */
export function buildEnrollmentForm(input: EnrollmentFormInput): EnrollmentFormBuildResult {
  const title = cleanText(input.title, ENROLLMENT_TITLE_MAX);
  if (!title) return { ok: false, error: "Il titolo del modulo è obbligatorio." };
  const slug = normalizeEnrollmentSlug(input.slug || title);
  const description = cleanText(input.description, ENROLLMENT_DESCRIPTION_MAX);
  const seasonValue = Number(input.seasonYear);
  const fallbackYear = Number(input.defaultSeasonYear);
  const seasonYear =
    Number.isInteger(seasonValue) && seasonValue >= 2000 && seasonValue <= 2100
      ? seasonValue
      : Number.isInteger(fallbackYear) && fallbackYear >= 2000 && fallbackYear <= 2100
        ? fallbackYear
        : 0;
  if (!seasonYear) return { ok: false, error: "Indica una stagione valida (anno tra 2000 e 2100)." };
  const consents = parseEnrollmentConsents(input.consents);
  if (!consents.length) return { ok: false, error: "Aggiungi almeno un consenso da far accettare (per esempio il consenso privacy)." };
  const customFields = serializeCustomFields(input.customFields);
  return {
    ok: true,
    data: {
      slug,
      title,
      description,
      seasonYear,
      eventId: cleanText(input.eventId, 120),
      eventTitle: cleanText(input.eventTitle, ENROLLMENT_TITLE_MAX),
      consents,
      customFields,
      active: isTrue(input.active),
    },
  };
}

function parseYmd(value: unknown): { y: number; m: number; d: number } | null {
  const raw = String(value ?? "").trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return { y, m, d };
}

/** Vero se la data di nascita indica un minorenne alla data di riferimento (YYYY-MM-DD). */
export function isMinorOn(birthDate: unknown, referenceDate: unknown): boolean {
  const birth = parseYmd(birthDate);
  const ref = parseYmd(referenceDate);
  if (!birth || !ref) return false;
  const adultFrom = Date.UTC(birth.y + ENROLLMENT_MINOR_AGE, birth.m - 1, birth.d);
  return Date.UTC(ref.y, ref.m - 1, ref.d) < adultFrom;
}

export type EnrollmentConsentsCheck =
  | { ok: true; responses: EnrollmentConsentResponse[] }
  | { ok: false; error: string };

/** Controlla i consensi selezionati: quelli obbligatori vanno accettati. */
export function validateEnrollmentConsents(
  consentsRaw: unknown,
  acceptedRaw: Record<string, unknown> | null | undefined,
): EnrollmentConsentsCheck {
  const consents = parseEnrollmentConsents(consentsRaw);
  const accepted = acceptedRaw || {};
  const responses: EnrollmentConsentResponse[] = [];
  for (const consent of consents) {
    const checked = isTrue(accepted[consent.id]);
    if (consent.required && !checked) {
      const short = consent.text.length > 80 ? `${consent.text.slice(0, 77)}…` : consent.text;
      return { ok: false, error: `Devi accettare il consenso: «${short}».` };
    }
    responses.push({ ...consent, accepted: checked });
  }
  return { ok: true, responses };
}

export type DecodedSignature =
  | { ok: true; bytes: Uint8Array; contentType: "image/png"; extension: "png"; size: number }
  | { ok: false; error: string };

/** Decodifica la firma PNG (data URL) e controlla formato, dimensione e firma binaria. */
export function decodeSignatureDataUrl(raw: unknown): DecodedSignature {
  const value = String(raw ?? "").trim();
  const match = value.match(/^data:image\/png;base64,([A-Za-z0-9+/=\r\n]+)$/);
  if (!match) return { ok: false, error: "Firma mancante o non valida: firma nel riquadro." };
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(Buffer.from(match[1].replace(/\s+/g, ""), "base64"));
  } catch {
    return { ok: false, error: "Firma non valida: riprova a firmare." };
  }
  if (bytes.length < ENROLLMENT_SIGNATURE_MIN_BYTES) {
    return { ok: false, error: "La firma è troppo corta o vuota: firma nel riquadro." };
  }
  if (bytes.length > ENROLLMENT_SIGNATURE_MAX_BYTES) {
    return { ok: false, error: "La firma è troppo grande: riprova." };
  }
  if (!(bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)) {
    return { ok: false, error: "La firma non è un'immagine PNG valida." };
  }
  return { ok: true, bytes, contentType: "image/png", extension: "png", size: bytes.length };
}

export type EnrollmentSubmissionValue = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  fiscalCode: string;
  birthDate: string;
  gender: string;
  address: string;
  city: string;
  province: string;
  postalCode: string;
  country: string;
  isMinor: boolean;
  guardianName: string;
  guardianFiscalCode: string;
  guardianPhone: string;
  guardianEmail: string;
  emergencyName: string;
  emergencyPhone: string;
  consents: EnrollmentConsentResponse[];
  answers: Record<string, EventAnswerValue>;
  signature: { bytes: Uint8Array; contentType: "image/png"; extension: "png"; size: number };
};

export type EnrollmentSubmissionResult =
  | { ok: true; value: EnrollmentSubmissionValue }
  | { ok: false; error: string };

/**
 * Valida la richiesta di iscrizione inviata dal modulo pubblico: anagrafica,
 * codice fiscale, data di nascita, tutore per i minorenni, consensi, campi
 * personalizzati e firma.
 */
export function validateEnrollmentSubmission(input: {
  consents?: unknown;
  customFields?: unknown;
  data?: Record<string, unknown> | null;
  referenceDate?: string;
}): EnrollmentSubmissionResult {
  const data = input.data || {};
  const firstName = cleanText(data.firstName, 80);
  const lastName = cleanText(data.lastName, 80);
  if (!firstName || !lastName) return { ok: false, error: "Nome e cognome sono obbligatori." };
  const email = normalizeEmail(data.email);
  if (!isValidEmail(email)) return { ok: false, error: "Inserisci un indirizzo email valido." };
  const fiscalCode = normalizeFiscalCode(data.fiscalCode);
  if (!fiscalCode) return { ok: false, error: "Inserisci il codice fiscale." };
  if (!/^[A-Z0-9]{16}$/.test(fiscalCode)) return { ok: false, error: "Il codice fiscale deve avere 16 caratteri alfanumerici." };
  const birthDate = parseDateFlexible(data.birthDate);
  if (!birthDate) return { ok: false, error: "Inserisci la data di nascita." };
  const birth = parseYmd(birthDate);
  if (!birth) return { ok: false, error: "Data di nascita non valida." };
  const referenceDate = parseYmd(input.referenceDate) ? String(input.referenceDate) : new Date().toISOString().slice(0, 10);
  if (birthDate > referenceDate) return { ok: false, error: "La data di nascita non può essere nel futuro." };
  if (Number(referenceDate.slice(0, 4)) - birth.y > 120) return { ok: false, error: "Data di nascita non valida." };
  const isMinor = isMinorOn(birthDate, referenceDate);
  const guardianName = cleanText(data.guardianName, 120);
  const guardianFiscalCode = normalizeFiscalCode(data.guardianFiscalCode);
  const guardianPhone = cleanText(data.guardianPhone, 40);
  const guardianEmail = normalizeEmail(data.guardianEmail);
  if (isMinor) {
    if (!guardianName) return { ok: false, error: "Il socio è minorenne: inserisci il nome del tutore." };
    if (!isValidEmail(guardianEmail)) return { ok: false, error: "Il socio è minorenne: inserisci un'email valida del tutore." };
  }
  const consentsCheck = validateEnrollmentConsents(input.consents, data.consents as Record<string, unknown> | undefined);
  if (consentsCheck.ok === false) return { ok: false, error: consentsCheck.error };
  const fields: EventCustomField[] = Array.isArray(input.customFields)
    ? (input.customFields as EventCustomField[])
    : parseCustomFields(input.customFields);
  const answersCheck = validateEventAnswers(fields, (data.answers || {}) as Record<string, unknown>);
  if (answersCheck.ok === false) return { ok: false, error: answersCheck.error };
  const signature = decodeSignatureDataUrl(data.signature);
  if (signature.ok === false) return { ok: false, error: signature.error };
  return {
    ok: true,
    value: {
      firstName,
      lastName,
      email,
      phone: cleanText(data.phone, 40),
      fiscalCode,
      birthDate,
      gender: cleanText(data.gender, 20),
      address: cleanText(data.address, 160),
      city: cleanText(data.city, 80),
      province: cleanText(data.province, 4).toUpperCase(),
      postalCode: cleanText(data.postalCode, 10),
      country: cleanText(data.country, 80) || "Italia",
      isMinor,
      guardianName,
      guardianFiscalCode,
      guardianPhone,
      guardianEmail,
      emergencyName: cleanText(data.emergencyName, 120),
      emergencyPhone: cleanText(data.emergencyPhone, 40),
      consents: consentsCheck.responses,
      answers: answersCheck.answers,
      signature: {
        bytes: signature.bytes,
        contentType: signature.contentType,
        extension: signature.extension,
        size: signature.size,
      },
    },
  };
}

export type ConsentLogRow = {
  memberId: string;
  submissionId: string;
  formId: string;
  formSlug: string;
  consentKey: string;
  text: string;
  version: string;
  required: boolean;
  accepted: boolean;
  acceptedAt: string;
  ip: string;
};

/** Righe del registro consensi (`consent_logs`): testo, versione, data/ora e IP. */
export function buildConsentLogRows(input: {
  responses: EnrollmentConsentResponse[];
  memberId: string;
  submissionId: string;
  formId: string;
  formSlug: string;
  ip: string;
  acceptedAt: string;
}): ConsentLogRow[] {
  return (input.responses || []).map((consent) => ({
    memberId: input.memberId,
    submissionId: input.submissionId,
    formId: input.formId,
    formSlug: input.formSlug,
    consentKey: consent.id,
    text: consent.text,
    version: consent.version,
    required: consent.required,
    accepted: consent.accepted,
    acceptedAt: input.acceptedAt,
    ip: input.ip,
  }));
}

/**
 * Tutori dei soci minorenni: normalizzazione, validazione e utility pure per
 * l'anagrafica, il modulo di iscrizione pubblica, le comunicazioni e i
 * promemoria. Nessun accesso a Firestore e nessuna dipendenza server: il
 * modulo si può usare anche nei componenti client.
 */

export const GUARDIANS_MAX = 6;
export const GUARDIAN_NAME_MAX = 120;
export const GUARDIAN_RELATION_MAX = 60;
export const GUARDIAN_PHONE_MAX = 40;
export const GUARDIAN_EMAIL_MAX = 160;
export const GUARDIAN_FISCAL_CODE_MAX = 16;
export const GUARDIAN_MINOR_AGE = 18;

export type Guardian = {
  id: string;
  name: string;
  relation: string;
  phone: string;
  email: string;
  fiscalCode: string;
  primary: boolean;
};

export type GuardiansParseResult =
  | { ok: true; guardians: Guardian[] }
  | { ok: false; error: string };

function cleanText(value: unknown, max: number): string {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function cleanEmail(value: unknown): string {
  return String(value ?? "").trim().toLowerCase().slice(0, GUARDIAN_EMAIL_MAX);
}

function cleanFiscalCode(value: unknown): string {
  return String(value ?? "").toUpperCase().replace(/\s+/g, "").slice(0, GUARDIAN_FISCAL_CODE_MAX);
}

function isValidEmailValue(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isTrue(value: unknown): boolean {
  if (value === true) return true;
  return ["on", "true", "1", "si", "sì", "yes"].includes(String(value ?? "").trim().toLowerCase());
}

function cleanGuardianId(value: unknown): string {
  const raw = String(value ?? "").trim();
  return /^[a-zA-Z0-9_-]{1,40}$/.test(raw) ? raw : "";
}

function parseRawGuardians(raw: unknown): { ok: true; items: unknown[]; hasInput: boolean } | { ok: false } {
  if (raw === undefined || raw === null) return { ok: true, items: [], hasInput: false };
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return { ok: true, items: [], hasInput: false };
    try {
      const parsed = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) return { ok: false };
      return { ok: true, items: parsed, hasInput: true };
    } catch {
      return { ok: false };
    }
  }
  if (!Array.isArray(raw)) return { ok: false };
  return { ok: true, items: raw, hasInput: true };
}

/** Converte una riga grezza in tutore normalizzato; null se la riga è vuota. */
function guardianFromRow(item: unknown): Guardian | null {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const row = item as Record<string, unknown>;
  const name = cleanText(row.name ?? row.nome, GUARDIAN_NAME_MAX);
  const relation = cleanText(row.relation ?? row.relazione, GUARDIAN_RELATION_MAX);
  const phone = cleanText(row.phone ?? row.telefono ?? row.contact ?? row.contatto, GUARDIAN_PHONE_MAX);
  const email = cleanEmail(row.email ?? row.mail);
  const fiscalCode = cleanFiscalCode(row.fiscalCode ?? row.fiscal_code ?? row.codiceFiscale ?? row.codice_fiscale);
  if (!name && !relation && !phone && !email && !fiscalCode) return null;
  return {
    id: cleanGuardianId(row.id),
    name,
    relation,
    phone,
    email,
    fiscalCode,
    primary: isTrue(row.primary ?? row.isPrimary ?? row.primaryGuardian ?? row.principale),
  };
}

function legacyGuardianRow(legacy: any): Guardian | null {
  if (!legacy || typeof legacy !== "object") return null;
  const name = cleanText(legacy.guardianName ?? legacy.guardian_name, GUARDIAN_NAME_MAX);
  const relation = cleanText(legacy.guardianRelation ?? legacy.guardian_relation, GUARDIAN_RELATION_MAX);
  const phone = cleanText(legacy.guardianPhone ?? legacy.guardian_phone, GUARDIAN_PHONE_MAX);
  const email = cleanEmail(legacy.guardianEmail ?? legacy.guardian_email);
  const fiscalCode = cleanFiscalCode(legacy.guardianFiscalCode ?? legacy.guardian_fiscal_code);
  if (!name && !relation && !phone && !email && !fiscalCode) return null;
  return { id: "g1", name, relation, phone, email, fiscalCode, primary: true };
}

function finalizeGuardians(rows: Guardian[]): Guardian[] {
  const out: Guardian[] = [];
  const usedIds = new Set<string>();
  let nextId = 1;
  for (const row of rows.slice(0, GUARDIANS_MAX)) {
    let id = cleanGuardianId(row.id);
    if (!id || usedIds.has(id)) {
      let candidate = "";
      do {
        candidate = `g${nextId++}`;
      } while (usedIds.has(candidate));
      id = candidate;
    }
    usedIds.add(id);
    out.push({ ...row, id });
  }
  if (!out.length) return out;
  let primaryIndex = out.findIndex((guardian) => guardian.primary);
  if (primaryIndex < 0) primaryIndex = 0;
  return out.map((guardian, index) => ({ ...guardian, primary: index === primaryIndex }));
}

/**
 * Normalizza i tutori di un socio: usa `guardians` (array o JSON) e, quando
 * manca, ricade sui campi legacy `guardianName`/`guardianPhone`/`guardianEmail`/
 * `guardianFiscalCode`. Garantisce al massimo GUARDIANS_MAX tutori con un solo
 * tutore principale (il primo se nessuno è segnato).
 */
export function normalizeGuardians(raw: unknown, legacy?: any): Guardian[] {
  const parsed = parseRawGuardians(raw);
  const rows: Guardian[] = [];
  if (parsed.ok) {
    for (const item of parsed.items) {
      const guardian = guardianFromRow(item);
      if (guardian) rows.push(guardian);
    }
  }
  if (!rows.length) {
    const fallback = legacyGuardianRow(legacy);
    if (fallback) rows.push(fallback);
  }
  return finalizeGuardians(rows);
}

/** Tutori di un documento socio, compresi i dati legacy di un singolo tutore. */
export function memberGuardians(member: any): Guardian[] {
  if (!member || typeof member !== "object") return [];
  return normalizeGuardians(
    member.guardians ?? member.guardiansJson ?? member.guardians_json,
    member,
  );
}

/** Tutore principale di un elenco (flag primary, altrimenti il primo). */
export function primaryGuardian(guardians: Guardian[] | any[] | null | undefined): Guardian | null {
  const list = Array.isArray(guardians) ? (guardians as Guardian[]) : [];
  if (!list.length) return null;
  return list.find((guardian) => guardian?.primary) || list[0] || null;
}

/** Campi legacy del socio allineati al tutore principale (compatibilità export e funzioni esistenti). */
export function legacyGuardianFields(guardians: Guardian[] | any[] | null | undefined): {
  guardianName: string;
  guardianFiscalCode: string;
  guardianPhone: string;
  guardianEmail: string;
} {
  const primary = primaryGuardian(guardians);
  return {
    guardianName: primary?.name || "",
    guardianFiscalCode: primary?.fiscalCode || "",
    guardianPhone: primary?.phone || "",
    guardianEmail: primary?.email || "",
  };
}

/**
 * Valida e normalizza i tutori inviati da un modulo (JSON, elenco o campi
 * legacy). Ogni riga compilata richiede nome e un contatto (email o telefono);
 * l'email, se presente, deve essere valida.
 */
export function parseGuardiansInput(raw: unknown, legacy?: any): GuardiansParseResult {
  const parsed = parseRawGuardians(raw);
  if (parsed.ok === false) return { ok: false, error: "Elenco tutori non valido." };
  let items: unknown[] = parsed.items;
  if (!parsed.hasInput) {
    const fallback = legacyGuardianRow(legacy);
    items = fallback ? [fallback] : [];
  }
  if (items.length > GUARDIANS_MAX) {
    return { ok: false, error: `Puoi inserire al massimo ${GUARDIANS_MAX} tutori.` };
  }
  const rows: Guardian[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: "Elenco tutori non valido." };
    }
    const row = item as Record<string, unknown>;
    const name = cleanText(row.name ?? row.nome, GUARDIAN_NAME_MAX);
    const relation = cleanText(row.relation ?? row.relazione, GUARDIAN_RELATION_MAX);
    const phone = cleanText(row.phone ?? row.telefono ?? row.contact ?? row.contatto, GUARDIAN_PHONE_MAX);
    const email = cleanEmail(row.email ?? row.mail);
    const fiscalCode = cleanFiscalCode(row.fiscalCode ?? row.fiscal_code ?? row.codiceFiscale ?? row.codice_fiscale);
    if (!name && !relation && !phone && !email && !fiscalCode) continue;
    if (!name) return { ok: false, error: "Indica il nome di ogni tutore." };
    if (email && !isValidEmailValue(email)) return { ok: false, error: "Email del tutore non valida." };
    if (!email && !phone) return { ok: false, error: "Indica email o telefono per ogni tutore." };
    rows.push({
      id: cleanGuardianId(row.id),
      name,
      relation,
      phone,
      email,
      fiscalCode,
      primary: isTrue(row.primary ?? row.isPrimary ?? row.primaryGuardian ?? row.principale),
    });
  }
  return { ok: true, guardians: finalizeGuardians(rows) };
}

/** Per un socio minorenne richiede almeno un tutore con nome ed email valida. */
export function validateGuardiansForMinor(
  guardians: Guardian[] | any[] | null | undefined,
  isMinor: boolean,
): { ok: true } | { ok: false; error: string } {
  const list = Array.isArray(guardians) ? (guardians as Guardian[]) : [];
  if (!isMinor) return { ok: true };
  if (!list.length) return { ok: false, error: "Il socio è minorenne: inserisci il nome del tutore." };
  const primary = primaryGuardian(list);
  if (!primary || !primary.name) {
    return { ok: false, error: "Il socio è minorenne: inserisci il nome del tutore." };
  }
  if (!isValidEmailValue(cleanEmail(primary.email))) {
    return { ok: false, error: "Il socio è minorenne: inserisci un'email valida del tutore." };
  }
  return { ok: true };
}

export function parseYmd(value: unknown): { y: number; m: number; d: number } | null {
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
export function isMinorOn(birthDate: unknown, referenceDate: unknown, minorAge = GUARDIAN_MINOR_AGE): boolean {
  const birth = parseYmd(birthDate);
  const ref = parseYmd(referenceDate);
  if (!birth || !ref) return false;
  const adultFrom = Date.UTC(birth.y + minorAge, birth.m - 1, birth.d);
  return Date.UTC(ref.y, ref.m - 1, ref.d) < adultFrom;
}

/** Vero se il documento socio rappresenta un minorenne alla data indicata. */
export function isMinorMember(member: any, today: string): boolean {
  return isMinorOn(member?.birthDate ?? member?.birth_date, today);
}

/** Tutori con email valida di un socio minorenne: destinatari di comunicazioni e promemoria. */
export function guardianEmails(member: any, today: string): string[] {
  const guardians = minorGuardians(member, today);
  const emails = new Set<string>();
  for (const guardian of guardians) {
    const email = cleanEmail(guardian.email);
    if (email && isValidEmailValue(email)) emails.add(email);
  }
  return Array.from(emails);
}

/** Tutori normalizzati del socio se minorenne, altrimenti elenco vuoto. */
export function minorGuardians(member: any, today: string): Guardian[] {
  if (!member || !isMinorMember(member, today)) return [];
  return memberGuardians(member);
}

/** Etichetta compatta del nucleo familiare: «Nome (relazione), …». */
export function guardianFamilyLabel(guardians: Guardian[] | any[] | null | undefined): string {
  const list = Array.isArray(guardians) ? (guardians as Guardian[]) : [];
  return list
    .map((guardian) => {
      const name = cleanText(guardian?.name, GUARDIAN_NAME_MAX);
      if (!name) return "";
      const relation = cleanText(guardian?.relation, GUARDIAN_RELATION_MAX);
      return relation ? `${name} (${relation})` : name;
    })
    .filter(Boolean)
    .join(", ");
}

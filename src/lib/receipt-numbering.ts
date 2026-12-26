/**
 * Numerazione automatica delle ricevute: funzioni pure per normalizzare le
 * impostazioni (prefisso, numero iniziale, azzeramento annuale), formare il
 * numero della ricevuta e calcolare il prossimo numero progressivo dell'anno
 * dagli ultimi numeri esistenti. Nessun accesso a Firestore.
 */

export type ReceiptNumberingSettings = {
  prefix: string;
  startNumber: number;
  yearlyReset: boolean;
};

export const DEFAULT_RECEIPT_NUMBERING: ReceiptNumberingSettings = {
  prefix: "",
  startNumber: 1,
  yearlyReset: true,
};

export type NextReceiptNumberInput = {
  prefix?: string;
  startNumber?: number;
  yearlyReset?: boolean;
  year?: string | number;
  lastNumbers?: any[];
};

export type NextReceiptNumberResult =
  | { ok: true; number: number; receiptNo: string; year: string }
  | { ok: false; error: string };

/** Normalizza le impostazioni della numerazione ricevute (prefisso, numero iniziale, azzeramento annuale). */
export function normalizeReceiptNumbering(input: any = {}): ReceiptNumberingSettings {
  const raw = input && typeof input === "object" ? input : {};
  const prefix = String(raw.prefix ?? "").trim();
  const startRaw = Number.parseInt(String(raw.startNumber ?? raw.start_number ?? 1), 10);
  const startNumber = Number.isFinite(startRaw) && startRaw > 0 ? Math.min(999999, startRaw) : 1;
  const resetRaw = raw.yearlyReset ?? raw.yearly_reset;
  const yearlyReset =
    resetRaw === undefined || resetRaw === null
      ? true
      : resetRaw === true || resetRaw === 1 || resetRaw === "1" || resetRaw === "on" || resetRaw === "true";
  return { prefix, startNumber, yearlyReset };
}

/** Prefisso completo prima del numero progressivo: include l'anno se l'azzeramento è annuale. */
export function receiptNumberBase(settings: ReceiptNumberingSettings, year: string | number): string {
  const normalized = normalizeReceiptNumbering(settings);
  const cleanYear = String(year ?? "").trim();
  return normalized.yearlyReset ? `${normalized.prefix}${cleanYear}-` : normalized.prefix;
}

/** Formatta il numero di ricevuta: prefisso, anno (se azzeramento annuale) e progressivo a 4 cifre. */
export function formatReceiptNumber(
  settings: ReceiptNumberingSettings,
  year: string | number,
  number: any,
): string {
  const n = Math.max(1, Math.trunc(Number(number) || 1));
  return `${receiptNumberBase(settings, year)}${String(n).padStart(4, "0")}`;
}

/** Legge il progressivo da un numero di ricevuta del formato corrente; null se non corrisponde. */
export function parseReceiptSequence(
  receiptNo: any,
  settings: ReceiptNumberingSettings,
  year: string | number,
): number | null {
  const value = String(receiptNo ?? "").trim();
  if (!value) return null;
  const base = receiptNumberBase(settings, year);
  if (!value.startsWith(base)) return null;
  const suffix = value.slice(base.length);
  if (!/^\d+$/.test(suffix)) return null;
  const number = Number.parseInt(suffix, 10);
  return Number.isFinite(number) && number > 0 ? number : null;
}

/**
 * Calcola il prossimo numero di ricevuta dell'anno da prefisso, numero iniziale
 * e ultimi numeri (numeri di ricevuta esistenti o progressivi già usati).
 */
export function nextReceiptNumber(input: NextReceiptNumberInput = {}): NextReceiptNumberResult {
  const settings = normalizeReceiptNumbering(input);
  const year = String(input?.year ?? "").trim();
  if (!/^\d{4}$/.test(year)) return { ok: false, error: "Anno della ricevuta non valido." };
  let maxSequence = 0;
  for (const value of input?.lastNumbers || []) {
    if (value === null || value === undefined || value === "") continue;
    let sequence: number | null = null;
    if (typeof value === "number") {
      sequence = Number.isFinite(value) && value > 0 ? Math.trunc(value) : null;
    } else {
      sequence = parseReceiptSequence(value, settings, year);
      if (sequence === null && /^\d+$/.test(String(value).trim())) {
        const numeric = Number.parseInt(String(value).trim(), 10);
        sequence = Number.isFinite(numeric) && numeric > 0 ? numeric : null;
      }
    }
    if (sequence && sequence > maxSequence) maxSequence = sequence;
  }
  const number = Math.max(settings.startNumber, maxSequence + 1);
  return { ok: true, number, receiptNo: formatReceiptNumber(settings, year, number), year };
}

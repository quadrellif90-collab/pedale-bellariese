/**
 * Ricevute e documenti di spesa: funzioni pure per validare tipo e dimensione
 * dei file (PDF, JPG o PNG), normalizzare il MIME e comporre un nome file
 * leggibile e sicuro per l'archivio privato `documents/`. Nessun accesso a
 * Firestore o allo storage, coperte dai test unitari.
 */

export const EXPENSE_RECEIPT_MAX_BYTES = 10 * 1024 * 1024;
export const EXPENSE_RECEIPT_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
export const EXPENSE_RECEIPT_ACCEPT = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";

export type ExpenseReceiptFileInput = {
  name?: any;
  type?: any;
  size?: any;
};

export type ExpenseReceiptValidation = {
  ok: boolean;
  error: string;
  mime: string;
  extension: string;
};

const RECEIPT_MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
};

function extensionOf(name: any): string {
  const raw = String(name ?? "").trim().toLowerCase();
  const match = raw.match(/\.([a-z0-9]+)$/);
  return match ? match[1] : "";
}

function normalizeMime(value: any): string {
  const raw = String(value ?? "").split(";")[0].trim().toLowerCase();
  if (!raw || raw === "application/octet-stream") return "";
  return raw === "image/jpg" ? "image/jpeg" : raw;
}

/** Valida estensione, tipo MIME e dimensione massima (10 MB) di una ricevuta. */
export function validateExpenseReceiptFile(input: ExpenseReceiptFileInput = {}): ExpenseReceiptValidation {
  const extension = extensionOf(input?.name);
  const expectedMime = RECEIPT_MIME_BY_EXTENSION[extension] || "";
  if (!expectedMime) {
    return { ok: false, error: "Formato non supportato: carica un PDF, JPG o PNG.", mime: "", extension: "" };
  }
  const providedMime = normalizeMime(input?.type);
  if (providedMime && !(EXPENSE_RECEIPT_MIME_TYPES as readonly string[]).includes(providedMime)) {
    return { ok: false, error: "Formato non supportato: carica un PDF, JPG o PNG.", mime: "", extension: "" };
  }
  if (providedMime && providedMime !== expectedMime) {
    return { ok: false, error: "Il tipo di file non corrisponde all'estensione.", mime: "", extension: "" };
  }
  const size = Number(input?.size);
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, error: "Il file è vuoto.", mime: "", extension: "" };
  }
  if (size > EXPENSE_RECEIPT_MAX_BYTES) {
    return { ok: false, error: "Il file supera il limite di 10 MB.", mime: "", extension: "" };
  }
  return { ok: true, error: "", mime: expectedMime, extension: extension === "jpeg" ? "jpg" : extension };
}

function slugText(value: any, maxLength = 60): string {
  const normalized = String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized.slice(0, maxLength).replace(/-+$/g, "");
}

function cleanDate(value: any): string {
  const raw = String(value ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "";
  const [y, m, d] = raw.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "";
  return raw;
}

/**
 * Compone un nome file leggibile e sicuro per la ricevuta, ad esempio
 * `ricevuta-2026-03-10-quota-federale-2026.pdf`. Restituisce stringa vuota se
 * l'estensione del file originale non è PDF, JPG o PNG.
 */
export function buildExpenseReceiptFileName(input: {
  date?: any;
  description?: any;
  originalName?: any;
} = {}): string {
  const extension = extensionOf(input?.originalName);
  if (!RECEIPT_MIME_BY_EXTENSION[extension]) return "";
  const date = cleanDate(input?.date);
  const description = slugText(input?.description);
  const originalBase = String(input?.originalName ?? "").trim().replace(/\.[^.]+$/, "");
  const fallback = slugText(originalBase) || "spesa";
  const name = ["ricevuta", date, description || fallback]
    .filter(Boolean)
    .join("-")
    .slice(0, 120)
    .replace(/-+$/g, "");
  return `${name}.${extension === "jpeg" ? "jpg" : extension}`;
}

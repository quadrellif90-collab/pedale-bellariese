import crypto from "node:crypto";

export function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

export function parseJson<T>(value: any, fallback: T): T {
  if (value == null) return fallback;
  if (typeof value === "object") return value as T;
  try {
    return JSON.parse(String(value)) as T;
  } catch {
    return fallback;
  }
}

export function getErrorMessage(error: any): string {
  if (!error) return "Si è verificato un errore.";
  if (typeof error === "string") return error;
  if (typeof error.message === "string" && error.message) return error.message;
  return "Si è verificato un errore.";
}

export function escapeHtml(input: any): string {
  return String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeHref(raw: string): string | null {
  const url = raw.trim();
  if (/^(https?:\/\/|mailto:|tel:|\/)/i.test(url)) return url;
  return null;
}

function safeImageSrc(raw: string): string | null {
  const url = raw.trim();
  if (/^(https?:\/\/|\/)/i.test(url)) return url;
  return null;
}

/** Con baseUrl i link relativi (/...) diventano assoluti: servono nelle email. */
function withBaseUrl(url: string, baseUrl?: string): string {
  const base = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (!base) return url;
  if (url.startsWith("/") && !url.startsWith("//")) return `${base}${url}`;
  return url;
}

/** Markdown minimale e sicuro (l'HTML viene sempre escapato prima).
 *  Supporta anche le immagini ![testo alternativo](url); con baseUrl link e
 *  immagini relativi diventano assoluti (per l'email e la sua anteprima). */
export function renderMarkdown(markdown: any, options: { baseUrl?: string } = {}): string {
  const source = String(markdown ?? "").replace(/\r\n/g, "\n").trim();
  if (!source) return "";
  const lines = escapeHtml(source).split("\n");
  const out: string[] = [];
  let inList = false;
  let paragraph: string[] = [];
  const baseUrl = String(options?.baseUrl || "").trim();
  const imageStyle = baseUrl ? ' style="max-width:100%;height:auto;border-radius:8px;display:block;margin:16px 0"' : "";

  const inline = (text: string) =>
    text
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_m, alt, src) => {
        const safe = safeImageSrc(src);
        if (!safe) return alt;
        const label = String(alt || "").trim() || "Immagine";
        return `<img src="${withBaseUrl(safe, baseUrl)}" alt="${label}"${imageStyle}>`;
      })
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label, href) => {
        const safe = safeHref(href);
        if (!safe) return label;
        const resolved = withBaseUrl(safe, baseUrl);
        const external = /^https?:\/\//i.test(resolved);
        return `<a href="${resolved}"${external ? ' target="_blank" rel="noopener noreferrer"' : ""}>${label}</a>`;
      });

  const flushParagraph = () => {
    if (paragraph.length) {
      out.push(`<p>${inline(paragraph.join(" "))}</p>`);
      paragraph = [];
    }
  };
  const closeList = () => {
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      closeList();
      continue;
    }
    if (/^###\s+/.test(line)) {
      flushParagraph();
      closeList();
      out.push(`<h3>${inline(line.replace(/^###\s+/, ""))}</h3>`);
    } else if (/^##\s+/.test(line)) {
      flushParagraph();
      closeList();
      out.push(`<h2>${inline(line.replace(/^##\s+/, ""))}</h2>`);
    } else if (/^#\s+/.test(line)) {
      flushParagraph();
      closeList();
      out.push(`<h2>${inline(line.replace(/^#\s+/, ""))}</h2>`);
    } else if (/^&\gt;\s+/.test(line) || /^>\s+/.test(line)) {
      flushParagraph();
      closeList();
      out.push(`<blockquote>${inline(line.replace(/^(&gt;|>)\s+/, ""))}</blockquote>`);
    } else if (/^[-*]\s+/.test(line)) {
      flushParagraph();
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${inline(line.replace(/^[-*]\s+/, ""))}</li>`);
    } else {
      closeList();
      paragraph.push(line);
    }
  }
  flushParagraph();
  closeList();
  return out.join("\n");
}

export function markdownToText(markdown: any): string {
  return String(markdown ?? "")
    .replace(/^#{1,3}\s+/gm, "")
    .replace(/^[-*]\s+/gm, "• ")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m, alt, url) => (String(alt || "").trim() ? `${String(alt).trim()} (${url})` : String(url)))
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)");
}

export function slugify(input: any): string {
  return String(input ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90);
}

export function normalizeKey(input: any): string {
  return String(input ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function normalizeFiscalCode(input: any): string {
  return String(input ?? "").toUpperCase().replace(/\s+/g, "");
}

export function normalizeEmail(input: any): string {
  return String(input ?? "").trim().toLowerCase();
}

export function isValidEmail(input: any): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(input ?? "").trim());
}

export function euro(cents: any): string {
  const value = Number(cents || 0) / 100;
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(value);
}

export function parseEuroToCents(input: any): number {
  const raw = String(input ?? "").trim().replace(/\s|€/g, "");
  if (!raw) return 0;
  const normalized = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
  const n = Number(normalized);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function todayInRome(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function diffDays(fromYmd: string, toYmd: string): number {
  const a = Date.parse(`${fromYmd}T00:00:00Z`);
  const b = Date.parse(`${toYmd}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86400000);
}

export function parseDateFlexible(input: any): string {
  if (input == null || input === "") return "";
  if (input instanceof Date && !Number.isNaN(input.getTime())) {
    const y = input.getFullYear();
    const m = String(input.getMonth() + 1).padStart(2, "0");
    const d = String(input.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const raw = String(input).trim();
  let m = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  if (/^\d{5}(\.\d+)?$/.test(raw)) {
    const serial = Math.floor(Number(raw));
    if (serial > 20000 && serial < 80000) {
      const dt = new Date(Date.UTC(1899, 11, 30 + serial));
      return dt.toISOString().slice(0, 10);
    }
  }
  return "";
}

/** Converte un valore data (ISO string, Timestamp Firestore, Date) in Date, o null se non interpretabile. */
export function asDate(value: any): Date | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value?.toDate === "function") {
    try {
      return value.toDate();
    } catch {
      return null;
    }
  }
  if (typeof value === "number") {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(value: any, fallback = "—"): string {
  if (!value) return fallback;
  const raw = String(value);
  const dateOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (dateOnly && !raw.includes("T")) return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
  const dt = asDate(value);
  if (!dt) return raw;
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(dt);
}

export function formatDateLong(value: any, fallback = "—"): string {
  if (!value) return fallback;
  const dt = asDate(value);
  if (!dt) return String(value);
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(dt);
}

export function formatDateTime(value: any, fallback = "—"): string {
  if (!value) return fallback;
  const dt = asDate(value);
  if (!dt) return String(value);
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(dt);
}

export function formatTime(value: any): string {
  if (!value) return "";
  const dt = asDate(value);
  if (!dt) return "";
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    hour: "2-digit",
    minute: "2-digit",
  }).format(dt);
}

/** Converte un datetime-local (ora italiana) in ISO UTC. */
export function localInputToIso(value: any): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const normalized = raw.length === 16 ? `${raw}:00` : raw;
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(normalized);
  if (hasZone) return new Date(normalized).toISOString();
  // Europe/Rome: ricava l'offset reale per quella data.
  const guess = new Date(`${normalized}Z`);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Rome",
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(guess);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
  const asRome = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  const offsetMs = asRome - guess.getTime();
  return new Date(guess.getTime() - offsetMs).toISOString();
}

/** ISO -> valore per input datetime-local in ora italiana. */
export function isoToLocalInput(value: any): string {
  if (!value) return "";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(dt);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

export function randomToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString("hex");
}

export function generateSystemSecret(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(16).toString("hex")}`;
}

/** Confronto segreti a tempo costante. */
export function safeEqual(a: unknown, b: unknown): boolean {
  const ba = Buffer.from(String(a ?? ""));
  const bb = Buffer.from(String(b ?? ""));
  return ba.length > 0 && ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export function hmacToken(value: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(value).digest("hex");
}

export function verifyHmacToken(value: string, token: string, secret: string): boolean {
  try {
    const expected = hmacToken(value, secret);
    const a = Buffer.from(expected);
    const b = Buffer.from(String(token || ""));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function getInitials(first?: any, last?: any): string {
  return `${String(first || "").trim().charAt(0)}${String(last || "").trim().charAt(0)}`.toUpperCase() || "PB";
}

export function fullName(entity: any): string {
  const first = entity?.first_name ?? entity?.firstName ?? "";
  const last = entity?.last_name ?? entity?.lastName ?? "";
  return `${first} ${last}`.trim() || entity?.name || entity?.email || "—";
}

export function truncate(input: any, max = 120): string {
  const s = String(input ?? "");
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** Vero se l'URL è https e punta a un host pubblico: niente localhost, domini
 *  locali né indirizzi IP (evita che un endpoint push arbitrario punti alla rete interna). */
export function isPublicHttpsUrl(raw: unknown): boolean {
  try {
    const url = new URL(String(raw ?? ""));
    if (url.protocol !== "https:" || !url.hostname) return false;
    const host = url.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".local") || host.endsWith(".localhost")) return false;
    if (host.startsWith("[") || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return false;
    if (!host.includes(".") || host.endsWith(".")) return false;
    // Allowlist servizi push noti: niente POST verso host arbitrari (SSRF).
    const PUSH_HOSTS = ["fcm.googleapis.com", "android.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com", "notify.windows.com"];
    return PUSH_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

/** Base URL del sito: APP_URL; in produzione senza APP_URL si usa l'indirizzo
 *  pubblico noto, mai l'header host (link token non avvelenabili). In sviluppo
 *  resta l'host della richiesta, per lavorare su qualunque porta. */
export async function getBaseUrl(): Promise<string> {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, "");
  if (process.env.NODE_ENV === "production") return "https://pedale-bellariese.onrender.com";
  try {
    const { headers } = await import("next/headers");
    const h = await headers();
    const host = h.get("x-forwarded-host") || h.get("host");
    if (host) {
      const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
      return `${proto}://${host}`;
    }
  } catch {
    // fuori da una richiesta
  }
  return "http://localhost:3000";
}

export function nextOccurrenceDate(ymd: string, today = todayInRome()): string {
  const raw = String(ymd || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "";
  const [, m, d] = raw.split("-");
  const year = Number(today.slice(0, 4));
  let candidate = `${year}-${m}-${d}`;
  if (candidate < today) candidate = `${year + 1}-${m}-${d}`;
  return candidate;
}

export function ageFromBirthDate(ymd: any, today = todayInRome()): number | null {
  const raw = String(ymd || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const [by, bm, bd] = raw.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age--;
  return age;
}


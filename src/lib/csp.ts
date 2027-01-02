/**
 * Costruzione della Content-Security-Policy con nonce per request.
 *
 * Logica pura (nessun import di `server-only`, nessun `node:crypto`, nessun `Buffer`):
 * il file viene usato da `src/proxy.ts`, che può girare sul runtime edge, e dai test.
 */

export type CspMode = "report-only" | "enforce";

export type CspOptions = {
  nonce: string;
  mode: CspMode;
  isDev: boolean;
};

export const CSP_REPORT_PATH = "/api/csp-report";

/** 16 byte casuali in base64: sufficiente e stabile per un nonce per request. */
export function buildNonce(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function parseCspMode(raw?: string | null): CspMode {
  return String(raw || "").trim().toLowerCase() === "enforce" ? "enforce" : "report-only";
}

export function cspHeaderName(mode: CspMode): string {
  return mode === "enforce" ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";
}

export function buildCsp(opts: CspOptions): string {
  const nonce = String(opts.nonce || "");
  const isDev = Boolean(opts.isDev);

  const directives: string[] = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data: blob: https://*.cdninstagram.com https://*.fbcdn.net",
    "font-src 'self'",
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-src https://www.instagram.com https://www.facebook.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ];
  if (!isDev) directives.push("upgrade-insecure-requests");
  if (opts.mode === "report-only") directives.push(`report-uri ${CSP_REPORT_PATH}`);

  return `${directives.join("; ")};`.replace(/\s{2,}/g, " ").trim();
}

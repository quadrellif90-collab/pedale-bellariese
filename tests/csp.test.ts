import { describe, expect, it } from "vitest";
import { buildCsp, buildNonce, cspHeaderName, parseCspMode } from "../src/lib/csp";

const NONCE = "abc123+/==";

describe("buildCsp", () => {
  it("usa il nonce e non contiene 'unsafe-inline' in script-src", () => {
    const csp = buildCsp({ nonce: NONCE, mode: "enforce", isDev: false });
    expect(csp).toContain(`'nonce-${NONCE}'`);
    expect(csp).not.toContain("'unsafe-inline'");
    const scriptSrc = csp.split(";").map((d) => d.trim()).find((d) => d.startsWith("script-src"));
    expect(scriptSrc).toBeDefined();
    expect(scriptSrc).toContain("'strict-dynamic'");
    expect(scriptSrc).not.toContain("unsafe-eval");
  });

  it("consente 'unsafe-eval' solo in sviluppo", () => {
    expect(buildCsp({ nonce: NONCE, mode: "enforce", isDev: true })).toContain("'unsafe-eval'");
    expect(buildCsp({ nonce: NONCE, mode: "enforce", isDev: false })).not.toContain("'unsafe-eval'");
  });

  it("aggiunge l'origin di Appwrite a img-src solo se fornito", () => {
    const withEndpoint = buildCsp({ nonce: NONCE, mode: "enforce", isDev: false, endpoint: "https://fra.cloud.appwrite.io/v1" });
    expect(withEndpoint).toContain("img-src 'self' data: blob: https://fra.cloud.appwrite.io");
    const withoutEndpoint = buildCsp({ nonce: NONCE, mode: "enforce", isDev: false });
    expect(withoutEndpoint).toContain("img-src 'self' data: blob:;");
    const invalid = buildCsp({ nonce: NONCE, mode: "enforce", isDev: false, endpoint: "non un url" });
    expect(invalid).toContain("img-src 'self' data: blob:;");
  });

  it("include upgrade-insecure-requests solo fuori da dev", () => {
    expect(buildCsp({ nonce: NONCE, mode: "enforce", isDev: false })).toContain("upgrade-insecure-requests");
    expect(buildCsp({ nonce: NONCE, mode: "enforce", isDev: true })).not.toContain("upgrade-insecure-requests");
  });

  it("in report-only riporta a /api/csp-report; in enforce no", () => {
    expect(buildCsp({ nonce: NONCE, mode: "report-only", isDev: false })).toContain("report-uri /api/csp-report");
    expect(buildCsp({ nonce: NONCE, mode: "enforce", isDev: false })).not.toContain("report-uri");
  });

  it("non ha newline o spazi doppi e chiude con punto e virgola", () => {
    const csp = buildCsp({ nonce: NONCE, mode: "report-only", isDev: true, endpoint: "https://example.com/v1" });
    expect(csp).not.toMatch(/[\r\n]/);
    expect(csp).not.toMatch(/\s{2,}/);
    expect(csp.endsWith(";")).toBe(true);
  });

  it("blocca frame e object e limita form e base", () => {
    const csp = buildCsp({ nonce: NONCE, mode: "enforce", isDev: false });
    expect(csp).toContain("frame-src 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("default-src 'self'");
  });
});

describe("buildNonce", () => {
  it("produce nonce diversi e in base64 valido", () => {
    const a = buildNonce();
    const b = buildNonce();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
    expect(Buffer.from(a, "base64").length).toBe(16);
  });
});

describe("modalità e nome header", () => {
  it("parseCspMode riconosce enforce e ricade su report-only", () => {
    expect(parseCspMode("enforce")).toBe("enforce");
    expect(parseCspMode(" ENFORCE ")).toBe("enforce");
    expect(parseCspMode("report-only")).toBe("report-only");
    expect(parseCspMode(undefined)).toBe("report-only");
    expect(parseCspMode("qualsiasi")).toBe("report-only");
  });
  it("cspHeaderName dipende dalla modalità", () => {
    expect(cspHeaderName("enforce")).toBe("Content-Security-Policy");
    expect(cspHeaderName("report-only")).toBe("Content-Security-Policy-Report-Only");
  });
});

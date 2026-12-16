import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { truncate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Un report CSP Ã¨ piccolo: oltre questa soglia il corpo viene scartato. */
const MAX_BODY_BYTES = 8 * 1024;
const MAX_LOGGED_TEXT = 500;

function clientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for") || "";
  return (
    forwarded.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    req.headers.get("cf-connecting-ip") ||
    "unknown"
  );
}

function pick(value: any): string {
  return truncate(typeof value === "string" ? value : "", MAX_LOGGED_TEXT);
}

/**
 * Collettore delle violazioni CSP (solo in modalitÃ  `report-only`).
 * Nessuna autenticazione: il report arriva dal browser. Nessun dato personale,
 * nessuna scrittura su Appwrite, solo una riga di log troncata.
 */
export async function POST(req: NextRequest) {
  const limit = await rateLimit(`csp:${clientIp(req)}`, 30, 10 * 60 * 1000).catch(() => ({ allowed: true }));
  if (!limit.allowed) return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429 });

  let raw = "";
  try {
    raw = await req.text();
  } catch {
    return NextResponse.json({ ok: true, skipped: "empty" });
  }
  if (raw.length > MAX_BODY_BYTES) return NextResponse.json({ ok: true, skipped: "too_large" });
  if (!raw.trim()) return NextResponse.json({ ok: true, skipped: "empty" });

  let payload: any = null;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: true, skipped: "invalid_json" });
  }

  const report = payload?.["csp-report"] || (Array.isArray(payload) ? payload[0]?.body : payload?.body) || {};
  console.warn("[csp]", {
    documentUri: pick(report["document-uri"]),
    violatedDirective: pick(report["violated-directive"] || report["effective-directive"]),
    blockedUri: pick(report["blocked-uri"]),
    disposition: pick(report.disposition),
  });

  return NextResponse.json({ ok: true });
}


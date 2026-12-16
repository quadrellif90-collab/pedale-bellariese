import "server-only";
import { createHash } from "node:crypto";
import {
  Query,
  getRowSafe,
  incrementRowColumn,
  isAppwriteConfigured,
  listRows,
  deleteRowSafe,
  upsertRow,
} from "@/lib/appwrite/server";

/**
 * Rate limiting condiviso tra istanze: contatore atomico nella tabella `rate_limits`.
 * Le chiavi (che possono contenere email o IP) sono salvate solo come hash.
 * Se Appwrite non Ã¨ configurato o non risponde, ripiega su un contatore in memoria per istanza.
 * Appwrite applica comunque i propri limiti su API e auth.
 */
type Bucket = { count: number; resetAt: number };

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

const buckets = new Map<string, Bucket>();
let lastSweep = 0;

function sweep(now: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

function memoryRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  sweep(now);
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  bucket.count++;
  const allowed = bucket.count <= limit;
  return {
    allowed,
    remaining: Math.max(0, limit - bucket.count),
    retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
  };
}

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  if (!isAppwriteConfigured()) return memoryRateLimit(key, limit, windowMs);
  try {
    const now = Date.now();
    const rowId = `rl${createHash("sha256").update(key).digest("hex").slice(0, 32)}`;
    const current = await getRowSafe("rate_limits", rowId);
    if (!current || Date.parse(current.reset_at) <= now) {
      await upsertRow("rate_limits", rowId, { hits: 0, reset_at: new Date(now + windowMs).toISOString() });
    }
    const row = await incrementRowColumn("rate_limits", rowId, "hits", 1);
    const count = Number(row.hits || 0);
    const resetAt = Date.parse(row.reset_at) || now + windowMs;
    const allowed = count <= limit;
    return {
      allowed,
      remaining: Math.max(0, limit - count),
      retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((resetAt - now) / 1000)),
    };
  } catch (error) {
    console.warn("[rate-limit] Appwrite non disponibile, uso il contatore in memoria:", error instanceof Error ? error.message : error);
    return memoryRateLimit(key, limit, windowMs);
  }
}

/** Rimuove i contatori scaduti da oltre un giorno (chiamato dal cron). */
export async function purgeExpiredRateLimits(): Promise<number> {
  if (!isAppwriteConfigured()) return 0;
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const rows = await listRows("rate_limits", [Query.lessThan("reset_at", cutoff)], 100);
  for (const row of rows) await deleteRowSafe("rate_limits", row.$id);
  return rows.length;
}

export async function clientKey(prefix: string): Promise<string> {
  try {
    const { headers } = await import("next/headers");
    const h = await headers();
    const forwarded = h.get("x-forwarded-for") || "";
    const ip = forwarded.split(",")[0]?.trim() || h.get("x-real-ip") || h.get("cf-connecting-ip") || "unknown";
    return `${prefix}:${ip}`;
  } catch {
    return `${prefix}:unknown`;
  }
}

export const RATE_LIMITS = {
  login: { limit: 10, windowMs: 10 * 60 * 1000 },
  mfa: { limit: 10, windowMs: 10 * 60 * 1000 },
  register: { limit: 5, windowMs: 60 * 60 * 1000 },
  forgot: { limit: 5, windowMs: 60 * 60 * 1000 },
  contact: { limit: 5, windowMs: 30 * 60 * 1000 },
  mailing: { limit: 5, windowMs: 60 * 60 * 1000 },
} as const;

export function rateLimitMessage(result: RateLimitResult): string {
  const minutes = Math.max(1, Math.ceil(result.retryAfterSeconds / 60));
  return `Troppi tentativi ravvicinati. Riprova tra ${minutes} ${minutes === 1 ? "minuto" : "minuti"}.`;
}


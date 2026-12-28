import "server-only";
import { createHash } from "node:crypto";
import {
  deleteDoc,
  docRef,
  listAllDocs,
  runTransaction,
  COLLECTIONS,
  FieldValue,
} from "@/lib/firebase/firestore";

/**
 * Rate limiting condiviso tra istanze: contatore atomico nella collezione `rate_limits`.
 * Le chiavi (che possono contenere email o IP) sono salvate solo come hash.
 * Se Firestore non è configurato o non risponde, ripiega su un contatore in memoria per istanza.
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
  // Try Firestore first, fallback to memory.
  // Lettura e incremento stanno in un'unica transazione: evita che due richieste
  // concorrenti azzerino lo stesso contatore scaduto (e risparmia due andate e ritorno).
  try {
    const now = Date.now();
    const rowId = `rl${createHash("sha256").update(key).digest("hex").slice(0, 32)}`;
    return await runTransaction(async (tx) => {
      const ref = docRef(COLLECTIONS.rateLimits, rowId);
      const snap = await tx.get(ref);
      const data = snap.exists ? (snap.data() as any) : null;
      const resetAt = data?.resetAt ? Date.parse(data.resetAt) : NaN;
      if (!data || !Number.isFinite(resetAt) || resetAt <= now) {
        const freshReset = now + windowMs;
        tx.set(ref, { hits: 1, resetAt: new Date(freshReset).toISOString() }, { merge: true });
        return { allowed: 1 <= limit, remaining: Math.max(0, limit - 1), retryAfterSeconds: 0 };
      }
      const next = Number(data.hits || 0) + 1;
      tx.update(ref, { hits: FieldValue.increment(1) });
      const allowed = next <= limit;
      return {
        allowed,
        remaining: Math.max(0, limit - next),
        retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((resetAt - now) / 1000)),
      };
    });
  } catch (error) {
    console.warn("[rate-limit] Firestore non disponibile, uso il contatore in memoria:", error instanceof Error ? error.message : error);
    return memoryRateLimit(key, limit, windowMs);
  }
}

/** Rimuove i contatori scaduti da oltre un giorno (chiamato dal cron). */
export async function purgeExpiredRateLimits(): Promise<number> {
  try {
    const rows = await listAllDocs(COLLECTIONS.rateLimits, [], null, 100);
    let deleted = 0;
    for (const row of rows) {
      if (Date.parse(row.resetAt) < Date.now() - 24 * 60 * 60 * 1000) {
        await deleteDoc(COLLECTIONS.rateLimits, row.id).catch(() => undefined);
        deleted++;
      }
    }
    return deleted;
  } catch {
    return 0;
  }
}

export async function clientIp(): Promise<string> {
  try {
    const { headers } = await import("next/headers");
    const h = await headers();
    const forwarded = h.get("x-forwarded-for") || "";
    return forwarded.split(",")[0]?.trim() || h.get("x-real-ip") || h.get("cf-connecting-ip") || "unknown";
  } catch {
    return "unknown";
  }
}

export async function clientKey(prefix: string): Promise<string> {
  return `${prefix}:${await clientIp()}`;
}

export const RATE_LIMITS = {
  login: { limit: 10, windowMs: 10 * 60 * 1000 },
  mfa: { limit: 10, windowMs: 10 * 60 * 1000 },
  register: { limit: 5, windowMs: 60 * 60 * 1000 },
  forgot: { limit: 5, windowMs: 60 * 60 * 1000 },
  contact: { limit: 5, windowMs: 30 * 60 * 1000 },
  mailing: { limit: 5, windowMs: 60 * 60 * 1000 },
  enrollment: { limit: 5, windowMs: 60 * 60 * 1000 },
  invite: { limit: 10, windowMs: 15 * 60 * 1000 },
} as const;

export function rateLimitMessage(result: RateLimitResult): string {
  const minutes = Math.max(1, Math.ceil(result.retryAfterSeconds / 60));
  return `Troppi tentativi ravvicinati. Riprova tra ${minutes} ${minutes === 1 ? "minuto" : "minuti"}.`;
}
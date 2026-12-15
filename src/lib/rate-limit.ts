import "server-only";

/**
 * Rate limiting applicativo in memoria (per istanza del server).
 * Appwrite applica già i propri limiti su API e auth; questo protegge login,
 * registrazione e moduli pubblici da tentativi ripetuti dallo stesso IP.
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

export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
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

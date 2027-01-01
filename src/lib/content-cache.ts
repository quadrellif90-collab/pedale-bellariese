import "server-only";

/**
 * Cache condivisa dei contenuti pubblici (impostazioni, pagine, news, eventi,
 * sponsor, campagne). Vive nel processo del server, condivisa tra tutte le
 * richieste e tra i bundle delle rotte tramite globalThis: ogni voce ha una
 * scadenza (TTL) e dei tag, e si può invalidare subito dai salvataggi con
 * `invalidateContent` senza aspettare la scadenza.
 */

type CacheEntry = { value: unknown; expiresAt: number; tags: string[] };

type CacheStore = {
  entries: Map<string, CacheEntry>;
  pending: Map<string, Promise<unknown>>;
  version: number;
};

function store(): CacheStore {
  const g = globalThis as typeof globalThis & { __pedaleContentCache?: CacheStore };
  if (!g.__pedaleContentCache) {
    g.__pedaleContentCache = { entries: new Map(), pending: new Map(), version: 0 };
  }
  return g.__pedaleContentCache;
}

export type CachedContentOptions = {
  /** Durata della voce in secondi (minimo 1). */
  ttlSeconds: number;
  /** Tag per l'invalidazione mirata con `invalidateContent`. */
  tags?: string[];
};

/**
 * Restituisce il valore dalla cache condivisa, caricandolo con `loader` se
 * manca o è scaduto. Due richieste concorrenti per la stessa chiave fanno un
 * solo caricamento; gli errori di `loader` non restano in cache.
 */
export async function cachedContent<T>(
  key: string,
  options: CachedContentOptions,
  loader: () => Promise<T>,
): Promise<T> {
  const s = store();
  const now = Date.now();
  const hit = s.entries.get(key);
  if (hit && hit.expiresAt > now) return hit.value as T;
  const pending = s.pending.get(key);
  if (pending) return (await pending) as T;
  const version = s.version;
  const ttlMs = Math.max(1, Number(options.ttlSeconds) || 60) * 1000;
  const tags = Array.isArray(options.tags) ? options.tags.map(String).filter(Boolean) : [];
  const task = (async () => {
    let value: T;
    try {
      value = await loader();
    } catch (error) {
      // Stale-if-error: con quota/backend giu si serve l'ultima copia nota
      // invece di svuotare il sito pubblico (fallback Firestore).
      if (hit) { hit.expiresAt = Date.now() + 60_000; return hit.value as T; }
      throw error;
    }
    // Se nel frattempo è stata invalidata la cache, il valore potrebbe essere vecchio: non si salva.
    if (s.version === version) {
      s.entries.set(key, { value, expiresAt: Date.now() + ttlMs, tags });
    }
    return value;
  })();
  s.pending.set(key, task);
  try {
    return (await task) as T;
  } finally {
    s.pending.delete(key);
  }
}

/** Invalida le voci che hanno almeno uno dei tag indicati (o tutte se nessun tag). */
export function invalidateContent(tags?: string | string[] | null): number {
  const s = store();
  s.version++;
  const wanted = tags == null ? null : new Set(Array.isArray(tags) ? tags : [tags]);
  let removed = 0;
  for (const [key, entry] of s.entries) {
    if (!wanted || entry.tags.some((tag) => wanted.has(tag))) {
      s.entries.delete(key);
      removed++;
    }
  }
  return removed;
}

/** Solo per test: svuota cache e contatori. */
export function resetContentCache(): void {
  const s = store();
  s.entries.clear();
  s.pending.clear();
  s.version = 0;
}

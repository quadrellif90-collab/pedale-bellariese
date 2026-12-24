import { afterEach, describe, expect, it, vi } from "vitest";
import { DELIVERY_CLAIM_TTL_MS, isStaleClaim } from "../src/lib/queue-claim";

describe("claim della coda notifiche", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const now = Date.parse("2026-12-24T12:00:00.000Z");

  it("una presa in carico recente non è scaduta", () => {
    expect(isStaleClaim(new Date(now - 60_000).toISOString(), now)).toBe(false);
    expect(isStaleClaim(new Date(now - DELIVERY_CLAIM_TTL_MS + 1).toISOString(), now)).toBe(false);
  });

  it("una presa in carico oltre la soglia torna in coda", () => {
    expect(isStaleClaim(new Date(now - DELIVERY_CLAIM_TTL_MS - 1).toISOString(), now)).toBe(true);
    expect(isStaleClaim(new Date(now - 3 * DELIVERY_CLAIM_TTL_MS).toISOString(), now)).toBe(true);
  });

  it("data mancante o non valida equivale a un claim bloccato", () => {
    expect(isStaleClaim(undefined, now)).toBe(true);
    expect(isStaleClaim(null, now)).toBe(true);
    expect(isStaleClaim("non-una-data", now)).toBe(true);
  });

  it("usa l'ora corrente quando non è passata", () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    expect(isStaleClaim(new Date(now - 1_000).toISOString())).toBe(false);
    expect(isStaleClaim(new Date(now - DELIVERY_CLAIM_TTL_MS - 1_000).toISOString())).toBe(true);
  });
});

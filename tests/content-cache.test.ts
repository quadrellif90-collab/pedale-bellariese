import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cachedContent,
  invalidateContent,
  resetContentCache,
} from "../src/lib/content-cache";

describe("cache condivisa dei contenuti", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T10:00:00Z"));
    resetContentCache();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("serve il valore dalla cache senza richiamare il caricatore", async () => {
    const loader = vi.fn(async () => ({ value: 1 }));
    expect(await cachedContent("k", { ttlSeconds: 60, tags: ["news"] }, loader)).toEqual({ value: 1 });
    expect(await cachedContent("k", { ttlSeconds: 60, tags: ["news"] }, loader)).toEqual({ value: 1 });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("ricarica dopo la scadenza del TTL", async () => {
    const loader = vi.fn().mockResolvedValueOnce("primo").mockResolvedValueOnce("secondo");
    expect(await cachedContent("k", { ttlSeconds: 30 }, loader)).toBe("primo");
    vi.advanceTimersByTime(29_000);
    expect(await cachedContent("k", { ttlSeconds: 30 }, loader)).toBe("primo");
    vi.advanceTimersByTime(2_000);
    expect(await cachedContent("k", { ttlSeconds: 30 }, loader)).toBe("secondo");
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("invalida per tag e lascia le altre voci", async () => {
    const news = vi.fn(async () => "news-1");
    const events = vi.fn(async () => "eventi-1");
    await cachedContent("news", { ttlSeconds: 300, tags: ["news"] }, news);
    await cachedContent("events", { ttlSeconds: 300, tags: ["events"] }, events);
    expect(invalidateContent("news")).toBe(1);
    expect(await cachedContent("news", { ttlSeconds: 300, tags: ["news"] }, news)).toBe("news-1");
    expect(await cachedContent("events", { ttlSeconds: 300, tags: ["events"] }, events)).toBe("eventi-1");
    expect(news).toHaveBeenCalledTimes(2);
    expect(events).toHaveBeenCalledTimes(1);
  });

  it("senza tag invalida tutte le voci", async () => {
    await cachedContent("a", { ttlSeconds: 300, tags: ["news"] }, async () => 1);
    await cachedContent("b", { ttlSeconds: 300, tags: ["events"] }, async () => 2);
    expect(invalidateContent()).toBe(2);
    expect(invalidateContent()).toBe(0);
  });

  it("condivide un solo caricamento tra richieste concorrenti", async () => {
    let resolve!: (value: string) => void;
    const loader = vi.fn(() => new Promise<string>((r) => { resolve = r; }));
    const first = cachedContent("k", { ttlSeconds: 60 }, loader);
    const second = cachedContent("k", { ttlSeconds: 60 }, loader);
    resolve("valore");
    expect(await Promise.all([first, second])).toEqual(["valore", "valore"]);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("non mette in cache gli errori del caricatore", async () => {
    const loader = vi.fn().mockRejectedValueOnce(new Error("Firestore giù")).mockResolvedValueOnce("ok");
    await expect(cachedContent("k", { ttlSeconds: 60 }, loader)).rejects.toThrow("Firestore giù");
    expect(await cachedContent("k", { ttlSeconds: 60 }, loader)).toBe("ok");
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("non salva un valore caricato prima di un'invalidazione", async () => {
    let resolve!: (value: string) => void;
    const loader = vi.fn().mockImplementationOnce(() => new Promise<string>((r) => { resolve = r; }));
    loader.mockResolvedValueOnce("nuovo");
    const pending = cachedContent("k", { ttlSeconds: 60, tags: ["news"] }, loader);
    invalidateContent("news");
    resolve("vecchio");
    expect(await pending).toBe("vecchio");
    expect(await cachedContent("k", { ttlSeconds: 60, tags: ["news"] }, loader)).toBe("nuovo");
  });
});

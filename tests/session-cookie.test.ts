import { describe, expect, it } from "vitest";
import { SESSION_COOKIE_EXPIRES_IN_MS, SESSION_COOKIE_MAX_AGE_SECONDS } from "../src/lib/firebase/session-config";

describe("Firebase session cookie lifetime", () => {
  it("keeps the Admin SDK and browser cookie within Firebase's two-week limit", () => {
    expect(SESSION_COOKIE_EXPIRES_IN_MS).toBe(14 * 24 * 60 * 60 * 1000);
    expect(SESSION_COOKIE_MAX_AGE_SECONDS).toBe(14 * 24 * 60 * 60);
    expect(SESSION_COOKIE_EXPIRES_IN_MS).toBe(SESSION_COOKIE_MAX_AGE_SECONDS * 1000);
  });
});

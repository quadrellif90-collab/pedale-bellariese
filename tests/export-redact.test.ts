import { describe, expect, it } from "vitest";
import { redactSecrets } from "../src/lib/export-redact";

describe("redactSecrets", () => {
  it("rimuove MFA, token e password a ogni profondita", () => {
    const out = redactSecrets({
      email: "a@b.it",
      mfa: { secret: "ABC", recoveryCodes: ["1"] },
      nested: [{ cron_secret: "x", nome: "ok" }],
      resetToken: "y",
    });
    expect(out.email).toBe("a@b.it");
    expect(out.mfa).toBe("[rimosso nell'export]");
    expect(out.nested[0].cron_secret).toBe("[rimosso nell'export]");
    expect(out.nested[0].nome).toBe("ok");
    expect(out.resetToken).toBe("[rimosso nell'export]");
  });
});

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
describe("segreti interni mai renderizzati", () => {
  it("Impostazioni usa solo booleani e token mascherato", () => {
    const page = readFileSync("src/app/gestione/impostazioni/page.tsx", "utf8");
    expect(page).not.toContain("String(system.cron_secret");
    expect(page).not.toContain("token=${emailWebhookSecret}");
    expect(page).not.toContain("{item.value}</code>");
    expect(page).toContain("token=••••••••");
  });
  it("rotazione Brevo non mette URL con token nel redirect", () => {
    const actions = readFileSync("src/app/actions.ts", "utf8");
    expect(actions).not.toContain("manualUrl");
    expect(actions).toContain("syncBrevoWebhook");
  });
});

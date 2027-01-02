import { describe, expect, it } from "vitest";
import { buildServiceReport, isServiceAligned, servicesSummary, SERVICE_STATE_LABEL, type ServiceReportInput } from "../src/lib/services-check";

const APP_URL = "https://pedale.example.it";

function input(overrides: Partial<ServiceReportInput> = {}): ServiceReportInput {
  return {
    appUrl: APP_URL,
    supabase: true,
    cron: { secret: true, status: "active", deployHash: true },
    telegram: { token: true, webhookUrl: `${APP_URL}/api/telegram/webhook`, pending: 0, lastError: "" },
    brevo: {
      key: true,
      sender: true,
      webhook: {
        found: true,
        url: `${APP_URL}/api/webhooks/brevo?token=abc`,
        tokenMatches: true,
        missingEvents: [],
        error: "",
      },
    },
    push: { keys: true },
    ...overrides,
  };
}

function byId(items: ReturnType<typeof buildServiceReport>, id: string) {
  const item = items.find((i) => i.id === id);
  if (!item) throw new Error(`servizio ${id} mancante`);
  return item;
}

describe("buildServiceReport", () => {
  it("segnala tutto allineato quando ogni servizio è configurato", () => {
    const items = buildServiceReport(input());
    expect(items).toHaveLength(5);
    expect(items.every((i) => i.state === "allineato")).toBe(true);
    expect(servicesSummary(items)).toMatchObject({ allineati: 5, daAllineare: 0, errori: 0, done: true });
  });

  it("Supabase senza chiavi resta non configurato e non blocca il riepilogo", () => {
    const items = buildServiceReport(input({ supabase: false }));
    expect(byId(items, "supabase").state).toBe("non_configurato");
    expect(isServiceAligned(byId(items, "supabase"))).toBe(true);
    expect(servicesSummary(items).done).toBe(true);
  });

  it("cron: APP_URL mancante, segreto mancante, non distribuita, in corso, senza hash", () => {
    expect(byId(buildServiceReport(input({ appUrl: "" })), "cron").state).toBe("da_allineare");
    expect(byId(buildServiceReport(input({ cron: { secret: false, status: "active", deployHash: true } })), "cron").state).toBe("da_allineare");
    expect(byId(buildServiceReport(input({ cron: { secret: true, status: "non_distribuita", deployHash: false } })), "cron").state).toBe("da_allineare");
    expect(byId(buildServiceReport(input({ cron: { secret: true, status: "deploy_in_corso", deployHash: true } })), "cron").state).toBe("da_allineare");
    expect(byId(buildServiceReport(input({ cron: { secret: true, status: "active", deployHash: false } })), "cron").state).toBe("da_allineare");
  });

  it("cron: con stato legacy in errore ma ciclo GitHub Actions recente resta allineato", () => {
    const item = byId(
      buildServiceReport(input({ cron: { secret: true, status: "errore", deployHash: false, externalCronFresh: true } })),
      "cron",
    );
    expect(item.state).toBe("allineato");
    expect(item.detail).toContain("GitHub Actions");
    expect(item.detail).toContain("GitHub Actions");
  });

  it("Telegram: non configurato, errore, webhook assente o diverso, allineato con pendenti", () => {
    expect(byId(buildServiceReport(input({ telegram: { token: false, webhookUrl: "", pending: 0, lastError: "" } })), "telegram").state).toBe("non_configurato");
    expect(byId(buildServiceReport(input({ telegram: { token: true, webhookUrl: "", pending: 0, lastError: "chat not found" } })), "telegram").state).toBe("errore");
    expect(byId(buildServiceReport(input({ telegram: { token: true, webhookUrl: "", pending: 0, lastError: "" } })), "telegram").state).toBe("da_allineare");
    const wrong = byId(buildServiceReport(input({ telegram: { token: true, webhookUrl: "https://altro.it/x", pending: 0, lastError: "" } })), "telegram");
    expect(wrong.state).toBe("da_allineare");
    expect(wrong.detail).toContain("https://altro.it/x");
    const pending = byId(buildServiceReport(input({ telegram: { token: true, webhookUrl: `${APP_URL}/api/telegram/webhook`, pending: 3, lastError: "" } })), "telegram");
    expect(pending.state).toBe("allineato");
    expect(pending.detail).toContain("3");
  });

  it("Brevo: chiave assente, errore API, APP_URL mancante, webhook mancante, token diverso, eventi mancanti", () => {
    const brevoBase = input().brevo;
    expect(byId(buildServiceReport(input({ brevo: { ...brevoBase, key: false } })), "brevo").state).toBe("non_configurato");
    expect(
      byId(buildServiceReport(input({ brevo: { ...brevoBase, webhook: { ...brevoBase.webhook, error: "401" } } })), "brevo").state,
    ).toBe("errore");
    expect(byId(buildServiceReport(input({ appUrl: "", ...{} })), "brevo").state).toBe("da_allineare");
    expect(
      byId(buildServiceReport(input({ brevo: { ...brevoBase, webhook: { ...brevoBase.webhook, found: false } } })), "brevo").state,
    ).toBe("da_allineare");
    expect(
      byId(buildServiceReport(input({ brevo: { ...brevoBase, webhook: { ...brevoBase.webhook, tokenMatches: false } } })), "brevo").state,
    ).toBe("da_allineare");
    const missing = byId(
      buildServiceReport(input({ brevo: { ...brevoBase, webhook: { ...brevoBase.webhook, missingEvents: ["spam"] } } })),
      "brevo",
    );
    expect(missing.state).toBe("da_allineare");
    expect(missing.detail).toContain("spam");
  });

  it("Brevo allineato senza mittente lo segnala nel dettaglio", () => {
    const brevoBase = input().brevo;
    const item = byId(buildServiceReport(input({ brevo: { ...brevoBase, sender: false } })), "brevo");
    expect(item.state).toBe("allineato");
    expect(item.detail).toContain("mittente");
  });

  it("push: chiavi mancanti vanno allineate", () => {
    const item = byId(buildServiceReport(input({ push: { keys: false } })), "push");
    expect(item.state).toBe("da_allineare");
    expect(item.hint).toBeTruthy();
  });
});

describe("servicesSummary", () => {
  it("conta stati misti e non considera done con errori", () => {
    const items = buildServiceReport(
      input({
        telegram: { token: true, webhookUrl: "", pending: 0, lastError: "" },
        brevo: { key: false, sender: false, webhook: { found: false, url: "", tokenMatches: false, missingEvents: [], error: "" } },
      }),
    );
    const summary = servicesSummary(items);
    expect(summary.total).toBe(5);
    expect(summary.daAllineare).toBe(1);
    expect(summary.nonConfigurati).toBe(1);
    expect(summary.errori).toBe(0);
    expect(summary.done).toBe(false);
  });

  it("etichette leggibili per ogni stato", () => {
    expect(SERVICE_STATE_LABEL.allineato).toBe("Allineato");
    expect(SERVICE_STATE_LABEL.da_allineare).toBe("Da allineare");
    expect(SERVICE_STATE_LABEL.non_configurato).toBe("Non configurato");
    expect(SERVICE_STATE_LABEL.errore).toBe("Errore");
  });
});

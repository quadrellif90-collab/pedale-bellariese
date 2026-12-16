import { describe, expect, it } from "vitest";
import {
  EMPTY_LIVE,
  buildSetupChecklist,
  hostOf,
  maskValue,
  setupSummary,
  type SetupEnv,
  type SetupItem,
  type SetupLiveData,
} from "../src/lib/setup-check";

const EMPTY_ENV: SetupEnv = {
  projectId: "",
  apiKey: "",
  endpoint: "https://fra.cloud.appwrite.io/v1",
  appUrl: "",
  bootstrapAdminEmail: "",
  hasBrevoKey: false,
  fromEmail: "",
  hasTelegramToken: false,
  telegramWebhookSecret: "",
  telegramChannelId: "",
  brevoWebhookSecret: "",
  cronSecret: "",
  tickFunctionStatus: "",
  tickDeploymentId: "",
  currentHost: "",
};

const FULL_ENV: SetupEnv = {
  ...EMPTY_ENV,
  projectId: "proj123",
  apiKey: "secret",
  appUrl: "https://pedale.example.it",
  bootstrapAdminEmail: "admin@example.it",
  hasBrevoKey: true,
  fromEmail: "info@example.it",
  hasTelegramToken: true,
  telegramWebhookSecret: "whsec",
  telegramChannelId: "-100123",
  brevoWebhookSecret: "brevo-secret",
  cronSecret: "cron-secret",
  tickFunctionStatus: "active",
  tickDeploymentId: "dep1",
  currentHost: "pedale.example.it",
};

const OK_LIVE: SetupLiveData = {
  ...EMPTY_LIVE,
  checked: true,
  tablesTotal: 33,
  admins: 1,
  adminVerified: true,
  members: 40,
  telegramBot: "@PedaleBot",
};

function byId(items: SetupItem[], id: string): SetupItem {
  const found = items.find((i) => i.id === id);
  if (!found) throw new Error(`Controllo mancante: ${id}`);
  return found;
}

describe("buildSetupChecklist", () => {
  it("senza chiavi segnala da fare i passaggi bloccanti e non dichiara chiusa la fase", () => {
    const items = buildSetupChecklist(EMPTY_ENV, EMPTY_LIVE);
    expect(byId(items, "appwrite").state).toBe("todo");
    expect(byId(items, "admin-email").state).toBe("todo");
    expect(byId(items, "app-url").state).toBe("todo");
    expect(byId(items, "database").state).toBe("todo");
    expect(byId(items, "first-admin").state).toBe("todo");
    expect(byId(items, "cron").state).toBe("todo");
    expect(byId(items, "data").state).toBe("todo");
    const summary = setupSummary(items);
    expect(summary.ok).toBe(0);
    expect(summary.done).toBe(false);
    expect(summary.manual).toBe(2);
  });

  it("con configurazione completa e verifica riuscita la Fase 0 è chiusa", () => {
    const items = buildSetupChecklist(FULL_ENV, OK_LIVE);
    for (const id of [
      "appwrite",
      "admin-email",
      "app-url",
      "brevo",
      "telegram",
      "database",
      "buckets",
      "first-admin",
      "cron-secret",
      "telegram-webhook",
      "brevo-webhook",
      "data",
      "certificates",
      "payments",
      "domain",
      "cron",
    ]) {
      expect(byId(items, id).state, id).toBe("ok");
    }
    const summary = setupSummary(items);
    expect(summary).toEqual({ ok: 16, warn: 0, todo: 0, manual: 2, total: 16, done: true });
  });

  it("elenca le tabelle mancanti e rimanda al bootstrap", () => {
    const items = buildSetupChecklist(FULL_ENV, {
      ...OK_LIVE,
      tablesTotal: 33,
      tablesMissing: ["rate_limits", "audit_log"],
    });
    const db = byId(items, "database");
    expect(db.state).toBe("warn");
    expect(db.detail).toContain("rate_limits");
    expect(db.detail).toContain("33");
  });

  it("segnala bucket mancanti", () => {
    const items = buildSetupChecklist(FULL_ENV, { ...OK_LIVE, bucketsMissing: ["media"] });
    expect(byId(items, "buckets").state).toBe("warn");
    expect(byId(items, "buckets").detail).toContain("media");
  });

  it("senza amministratori chiede il primo amministratore", () => {
    const items = buildSetupChecklist(FULL_ENV, { ...OK_LIVE, admins: 0 });
    const admin = byId(items, "first-admin");
    expect(admin.state).toBe("todo");
    expect(admin.hint).toContain("admin@example.it");
  });

  it("con amministratore non verificato avvisa", () => {
    const items = buildSetupChecklist(FULL_ENV, { ...OK_LIVE, adminVerified: false });
    expect(byId(items, "first-admin").state).toBe("warn");
  });

  it("segnala se APP_URL non corrisponde al dominio da cui si naviga", () => {
    const items = buildSetupChecklist({ ...FULL_ENV, currentHost: "altro.example.it" }, OK_LIVE);
    const url = byId(items, "app-url");
    expect(url.state).toBe("warn");
    expect(url.detail).toContain("altro.example.it");
  });

  it("riconosce gli indirizzi di anteprima come non pubblici", () => {
    const items = buildSetupChecklist({ ...FULL_ENV, currentHost: "club--preview.appwrite.site" }, OK_LIVE);
    expect(byId(items, "domain").state).toBe("warn");
  });

  it("considera pubblico un dominio proprio", () => {
    const items = buildSetupChecklist({ ...FULL_ENV, currentHost: "pedalebellariese.it" }, OK_LIVE);
    expect(byId(items, "domain").state).toBe("ok");
  });

  it("segnala la Function cron fallita o non distribuita", () => {
    const failed = buildSetupChecklist({ ...FULL_ENV, tickFunctionStatus: "failed" }, OK_LIVE);
    expect(byId(failed, "cron").state).toBe("warn");
    const missing = buildSetupChecklist({ ...FULL_ENV, tickFunctionStatus: "non_distribuita" }, OK_LIVE);
    expect(byId(missing, "cron").state).toBe("todo");
  });

  it("conta certificati in attesa e quote da incassare", () => {
    const items = buildSetupChecklist(FULL_ENV, { ...OK_LIVE, pendingCertificates: 3, unpaidMemberships: 2 });
    expect(byId(items, "certificates").state).toBe("warn");
    expect(byId(items, "certificates").detail).toContain("3");
    expect(byId(items, "payments").state).toBe("warn");
    expect(byId(items, "payments").detail).toContain("2");
    expect(setupSummary(items).done).toBe(false);
  });

  it("senza soci in archivio rimanda all'import", () => {
    const items = buildSetupChecklist(FULL_ENV, { ...OK_LIVE, members: 0 });
    const data = byId(items, "data");
    expect(data.state).toBe("todo");
    expect(data.href).toBe("/gestione/importa");
  });

  it("segnala il bot Telegram non raggiungibile", () => {
    const items = buildSetupChecklist(FULL_ENV, { ...OK_LIVE, telegramBot: "errore: Unauthorized" });
    const tg = byId(items, "telegram-webhook");
    expect(tg.state).toBe("todo");
    expect(tg.detail).toContain("Unauthorized");
  });
});

describe("utility", () => {
  it("hostOf estrae il dominio e ignora URL non validi", () => {
    expect(hostOf("https://x.example.it/percorso")).toBe("x.example.it");
    expect(hostOf("https://Club.Example.IT")).toBe("club.example.it");
    expect(hostOf("non un url")).toBe("");
  });

  it("maskValue mostra solo l'inizio del valore", () => {
    expect(maskValue("abcdefgh", 4)).toBe("abcd\u2026");
    expect(maskValue("abc", 4)).toBe("abc");
    expect(maskValue("")).toBe("");
  });
});

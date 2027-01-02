import { describe, expect, it } from "vitest";
import {
  EMPTY_LIVE,
  buildSetupChecklist,
  cronRunFresh,
  hostOf,
  maskValue,
  setupSummary,
  type SetupEnv,
  type SetupItem,
  type SetupLiveData,
} from "../src/lib/setup-check";

const EMPTY_ENV: SetupEnv = {
  projectId: "",
  appUrl: "",
  bootstrapAdminEmail: "",
  storageConfigured: false,
  storageMissing: [
    "S3_ENDPOINT",
    "S3_REGION",
    "S3_ACCESS_KEY_ID",
    "S3_SECRET_ACCESS_KEY",
    "S3_BUCKET",
  ],
  hasSendGridKey: false,
  fromEmail: "",
  hasTelegramToken: false,
  telegramWebhookSecret: false,
  telegramChannelId: "",
  sendgridWebhookSecret: false,
  cronSecret: false,
  cronFunctionStatus: "",
  currentHost: "",
};

const FULL_ENV: SetupEnv = {
  ...EMPTY_ENV,
  projectId: "proj123",
  appUrl: "https://pedale.example.it",
  bootstrapAdminEmail: "admin@example.it",
  storageConfigured: true,
  storageMissing: [],
  hasSendGridKey: false,
  hasBrevoKey: true,
  fromEmail: "info@example.it",
  hasTelegramToken: true,
  telegramWebhookSecret: true,
  telegramChannelId: "-100123",
  sendgridWebhookSecret: true,
  cronSecret: true,
  cronFunctionStatus: "active",
  currentHost: "pedale.example.it",
};

const OK_LIVE: SetupLiveData = {
  ...EMPTY_LIVE,
  checked: true,
  collectionsTotal: 33,
  collectionsMissing: [],
  admins: 1,
  adminVerified: true,
  members: 40,
  telegramBot: "@PedaleBot",
  storageBucketOk: true,
  rules: {
    database: true,
    aligned: true,
    error: "",
    indexesExpected: 16,
    indexesReady: 16,
    indexesPending: [],
    indexesError: "",
  },
};

function byId(items: SetupItem[], id: string): SetupItem {
  const found = items.find((i) => i.id === id);
  if (!found) throw new Error(`Controllo mancante: ${id}`);
  return found;
}

describe("buildSetupChecklist", () => {
  it("senza chiavi segnala da fare i passaggi bloccanti e non dichiara chiusa la fase", () => {
    const items = buildSetupChecklist(EMPTY_ENV, EMPTY_LIVE);
    expect(byId(items, "supabase").state).toBe("todo");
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
      "supabase",
      "admin-email",
      "app-url",
      "brevo",
      "telegram",
      "database",
      "storage",
      "rules",
      "secrets",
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
    // Con un amministratore verificato il controllo «Primo amministratore» non viene proposto.
    expect(items.some((i) => i.id === "first-admin")).toBe(false);
    const summary = setupSummary(items);
    expect(summary).toEqual({ ok: 16, warn: 0, todo: 0, manual: 2, total: 16, done: true });
  });

  it("elenca le collezioni mancanti e rimanda al deploy delle regole", () => {
    const items = buildSetupChecklist(FULL_ENV, {
      ...OK_LIVE,
      collectionsTotal: 33,
      collectionsMissing: ["rate_limits", "audit_log"],
    });
    const db = byId(items, "database");
    expect(db.state).toBe("warn");
    expect(db.detail).toContain("rate_limits");
    expect(db.detail).toContain("33");
  });

  it("senza amministratori chiede il primo amministratore", () => {
    const items = buildSetupChecklist(FULL_ENV, { ...OK_LIVE, admins: 0 });
    const admin = byId(items, "first-admin");
    expect(admin.state).toBe("todo");
    expect(admin.hint).toContain("admin@example.it");
  });

  it("con amministratore senza email verificata la fase resta verde", () => {
    const items = buildSetupChecklist(FULL_ENV, { ...OK_LIVE, adminVerified: false });
    const admin = byId(items, "first-admin");
    expect(admin.state).toBe("ok");
    expect(admin.detail).toContain("email non ancora verificata");
    expect(setupSummary(items).done).toBe(true);
  });

  it("segnala se APP_URL non corrisponde al dominio da cui si naviga", () => {
    const items = buildSetupChecklist({ ...FULL_ENV, currentHost: "altro.example.it" }, OK_LIVE);
    const url = byId(items, "app-url");
    expect(url.state).toBe("warn");
    expect(url.detail).toContain("altro.example.it");
  });

  it("riconosce gli indirizzi di anteprima come non pubblici", () => {
    const items = buildSetupChecklist({ ...FULL_ENV, currentHost: "club--preview.supabaseapp.com" }, OK_LIVE);
    expect(byId(items, "domain").state).toBe("warn");
  });

  it("considera pubblico un dominio proprio", () => {
    const items = buildSetupChecklist({ ...FULL_ENV, currentHost: "pedalebellariese.it" }, OK_LIVE);
    expect(byId(items, "domain").state).toBe("ok");
  });

  it("segnala cron GitHub Actions senza ciclo recente", () => {
    const failed = buildSetupChecklist({ ...FULL_ENV, cronFunctionStatus: "failed" }, OK_LIVE);
    expect(byId(failed, "cron").state).toBe("warn");
    const missing = buildSetupChecklist({ ...FULL_ENV, cronFunctionStatus: "never" }, OK_LIVE);
    expect(byId(missing, "cron").state).toBe("todo");
  });

  it("considera attiva la cron di GitHub Actions con l'ultimo ciclo riuscito", () => {
    const items = buildSetupChecklist({ ...FULL_ENV, cronFunctionStatus: "errore" }, { ...OK_LIVE, githubCron: "active" });
    const cron = byId(items, "cron");
    expect(cron.state).toBe("ok");
    expect(cron.detail).toContain("GitHub Actions");
    expect(setupSummary(items).done).toBe(true);
  });

  it("segnala la cron di GitHub Actions non riuscita", () => {
    const cron = byId(
      buildSetupChecklist({ ...FULL_ENV, cronFunctionStatus: "errore" }, { ...OK_LIVE, githubCron: "failure" }),
      "cron",
    );
    expect(cron.state).toBe("warn");
    expect(cron.detail).toContain("GitHub Actions: failure");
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

  it("chiede il deploy delle regole finché non risultano attive", () => {
    const missing = buildSetupChecklist(FULL_ENV, {
      ...OK_LIVE,
      rules: { ...OK_LIVE.rules, database: false, aligned: null },
    });
    const rules = byId(missing, "rules");
    expect(rules.state).toBe("todo");
    expect(rules.detail).toContain("non ancora distribuite");
    expect(rules.hint).toContain("Distribuisci regole e indici");

    const partial = buildSetupChecklist(FULL_ENV, {
      ...OK_LIVE,
      rules: { ...OK_LIVE.rules, aligned: null },
    });
    expect(byId(partial, "rules").state).toBe("warn");
    expect(byId(partial, "rules").detail).toContain("allineamento");
  });

  it("avvisa se le regole distribuite non corrispondono al repository", () => {
    const items = buildSetupChecklist(FULL_ENV, {
      ...OK_LIVE,
      rules: { ...OK_LIVE.rules, aligned: false },
    });
    const rules = byId(items, "rules");
    expect(rules.state).toBe("warn");
    expect(rules.detail).toContain("diverse dai file del repository");
    expect(setupSummary(items).done).toBe(false);
  });

  it("segnala quando le regole non sono leggibili per permessi o credenziali", () => {
    const items = buildSetupChecklist(FULL_ENV, {
      ...OK_LIVE,
      rules: { ...OK_LIVE.rules, database: false, aligned: null, error: "il service account non ha il permesso sulle regole (403)" },
    });
    const rules = byId(items, "rules");
    expect(rules.state).toBe("warn");
    expect(rules.detail).toContain("403");
  });

  it("chiede di completare gli indici composti non pronti", () => {
    const items = buildSetupChecklist(FULL_ENV, {
      ...OK_LIVE,
      rules: {
        ...OK_LIVE.rules,
        indexesReady: 14,
        indexesPending: ["members (status+createdAt)", "events (status+startAt)"],
      },
    });
    const rules = byId(items, "rules");
    expect(rules.state).toBe("warn");
    expect(rules.detail).toContain("2 su 16");
    expect(rules.detail).toContain("members (status+createdAt)");
    expect(rules.hint).toContain("indici mancanti");
    expect(setupSummary(items).done).toBe(false);
  });

  it("segnala quando gli indici composti non sono leggibili", () => {
    const items = buildSetupChecklist(FULL_ENV, {
      ...OK_LIVE,
      rules: {
        ...OK_LIVE.rules,
        indexesReady: 0,
        indexesPending: ["members (status+createdAt)"],
        indexesError: "il service account non ha il permesso sugli indici (403)",
      },
    });
    const rules = byId(items, "rules");
    expect(rules.state).toBe("warn");
    expect(rules.detail).toContain("indici composti: il service account non ha il permesso sugli indici (403)");
  });

  it("segnala la configurazione dell'archivio incompleta senza esporre valori segreti", () => {
    const env = { ...FULL_ENV, storageConfigured: false, storageMissing: ["S3_BUCKET"] };
    const live = { ...OK_LIVE, storageBucketOk: null };
    const storage = byId(buildSetupChecklist(env, live), "storage");
    expect(storage.state).toBe("todo");
    expect(storage.detail).toContain("S3_BUCKET");
  });

  it("segnala un bucket configurato ma non raggiungibile", () => {
    const storage = byId(buildSetupChecklist(FULL_ENV, { ...OK_LIVE, storageBucketOk: false }), "storage");
    expect(storage.state).toBe("warn");
    expect(storage.detail).toContain("non raggiungibile");
  });

  it("mostra il messaggio dell'errore S3 quando il bucket non è raggiungibile", () => {
    const storage = byId(
      buildSetupChecklist(FULL_ENV, { ...OK_LIVE, storageBucketOk: false, storageError: "InvalidAccessKeyId" }),
      "storage",
    );
    expect(storage.state).toBe("warn");
    expect(storage.detail).toContain("InvalidAccessKeyId");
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

  it("cronRunFresh vale per l'ultimo ciclo esterno entro dodici ore", () => {
    const now = Date.parse("2026-12-23T12:00:00Z");
    expect(cronRunFresh("2026-12-23T11:55:00Z", now)).toBe(true);
    expect(cronRunFresh("2026-12-23T00:01:00Z", now)).toBe(true);
    expect(cronRunFresh("2026-12-22T23:59:00Z", now)).toBe(false);
    expect(cronRunFresh("2026-12-22T12:00:00Z", now)).toBe(false);
    expect(cronRunFresh("", now)).toBe(false);
    expect(cronRunFresh("non una data", now)).toBe(false);
  });

  it("riconosce BREVO_API_KEY come alternativa email a SendGrid", () => {
    const items = buildSetupChecklist({ ...FULL_ENV, hasSendGridKey: false, hasBrevoKey: true }, OK_LIVE);
    const email = byId(items, "brevo");
    expect(email.state).toBe("ok");
    expect(email.detail).toContain("BREVO_API_KEY");
  });

});

describe("segreti e label Step 9", () => {
  it("checklist usa Brevo e non espone valori segreti", () => {
    const items = buildSetupChecklist(FULL_ENV, OK_LIVE);
    expect(byId(items, "brevo").title).toContain("Brevo");
    expect(byId(items, "brevo-webhook").title).toContain("Brevo");
    expect(JSON.stringify(items)).not.toContain("cron-secret");
    expect(JSON.stringify(items)).not.toContain("Cloud Scheduler");
  });
});

import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_CRON_SCHEDULE,
  appUrl,
  cronIntervalMinutes,
  deployTarget,
  describeCronSchedule,
  firebaseProjectId,
  getCronSchedule,
} from "../src/lib/deploy-config";
import { DEFAULT_APP_URL } from "../src/lib/project-defaults";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("getCronSchedule", () => {
  it("usa il default ogni 10 minuti quando CRON_SCHEDULE è assente", () => {
    delete process.env.CRON_SCHEDULE;
    expect(getCronSchedule()).toBe(DEFAULT_CRON_SCHEDULE);
    expect(DEFAULT_CRON_SCHEDULE).toBe("*/10 * * * *");
  });

  it("legge CRON_SCHEDULE e ignora gli spazi", () => {
    process.env.CRON_SCHEDULE = "  */30 * * * *  ";
    expect(getCronSchedule()).toBe("*/30 * * * *");
  });

  it("ripiega sul default quando CRON_SCHEDULE è vuoto", () => {
    process.env.CRON_SCHEDULE = "   ";
    expect(getCronSchedule()).toBe(DEFAULT_CRON_SCHEDULE);
  });
});

describe("describeCronSchedule", () => {
  it("descrive il default ogni 10 minuti", () => {
    expect(describeCronSchedule(DEFAULT_CRON_SCHEDULE)).toBe("ogni 10 minuti");
  });

  it("descrive lo schedule orario", () => {
    expect(describeCronSchedule("0 * * * *")).toBe("ogni ora");
  });

  it("descrive intervalli in minuti", () => {
    expect(describeCronSchedule("*/10 * * * *")).toBe("ogni 10 minuti");
    expect(describeCronSchedule("*/5 * * * *")).toBe("ogni 5 minuti");
  });

  it("descrive intervalli in ore", () => {
    expect(describeCronSchedule("0 */6 * * *")).toBe("ogni 6 ore");
    expect(describeCronSchedule("0 */2 * * *")).toBe("ogni 2 ore");
  });

  it("descrive un orario giornaliero fisso", () => {
    expect(describeCronSchedule("30 7 * * *")).toBe("ogni giorno alle 07:30");
  });

  it("mostra lo schedule grezzo quando non sa descriverlo", () => {
    expect(describeCronSchedule("0 0 1 * *")).toMatch(/secondo lo schedule .*0 0 1 \* \*.*/);
    expect(describeCronSchedule("")).toContain("secondo lo schedule");
    expect(describeCronSchedule("non valido")).toContain("secondo lo schedule");
  });
});

describe("cronIntervalMinutes", () => {
  it("calcola l'intervallo per i formati semplici", () => {
    expect(cronIntervalMinutes("*/15 * * * *")).toBe(15);
    expect(cronIntervalMinutes("0 * * * *")).toBe(60);
    expect(cronIntervalMinutes("0 */3 * * *")).toBe(180);
  });

  it("restituisce null per schemi non calcolabili", () => {
    expect(cronIntervalMinutes("30 7 * * *")).toBeNull();
    expect(cronIntervalMinutes("0 0 1 * *")).toBeNull();
    expect(cronIntervalMinutes("non valido")).toBeNull();
  });

  it("usa il default quando non riceve argomenti", () => {
    expect(cronIntervalMinutes()).toBe(10);
  });
});

describe("appUrl", () => {
  it("toglie la barra finale", () => {
    process.env.APP_URL = "https://socio.example.it//";
    expect(appUrl()).toBe("https://socio.example.it");
  });

  it("senza APP_URL restituisce stringa vuota: l'host si ricava dalla richiesta", () => {
    delete process.env.APP_URL;
    expect(appUrl()).toBe("");
    expect(DEFAULT_APP_URL).toBe("");
  });
});

describe("deployTarget", () => {
  it("default firebase", () => {
    delete process.env.DEPLOY_TARGET;
    expect(deployTarget()).toBe("firebase");
  });

  it("legge il valore esplicito", () => {
    process.env.DEPLOY_TARGET = " vps ";
    expect(deployTarget()).toBe("vps");
  });
});

describe("firebaseProjectId", () => {
  it("legge l'ID progetto esplicito", () => {
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = "club-web";
    process.env.FIREBASE_ADMIN_PROJECT_ID = "club-admin";
    expect(firebaseProjectId()).toBe("club-web");
  });

  it("ricava il project_id dal JSON del service account incollato nella chiave", () => {
    delete process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    delete process.env.FIREBASE_ADMIN_PROJECT_ID;
    process.env.FIREBASE_ADMIN_PRIVATE_KEY = JSON.stringify({
      project_id: "club-123",
      client_email: "firebase-adminsdk@club-123.iam.gserviceaccount.com",
      private_key: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n",
    });
    expect(firebaseProjectId()).toBe("club-123");
  });

  it("restituisce stringa vuota con un JSON malformato", () => {
    delete process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    delete process.env.FIREBASE_ADMIN_PROJECT_ID;
    process.env.FIREBASE_ADMIN_PRIVATE_KEY = "{non valido";
    expect(firebaseProjectId()).toBe("");
  });
});

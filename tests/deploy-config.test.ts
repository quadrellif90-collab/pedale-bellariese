import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_CRON_SCHEDULE,
  appUrl,
  bucketMode,
  cronIntervalMinutes,
  deployTarget,
  describeCronSchedule,
  getCronSchedule,
} from "../src/lib/deploy-config";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  vi.unstubAllEnvs();
});

describe("getCronSchedule", () => {
  it("usa il default orario quando CRON_SCHEDULE è assente", () => {
    delete process.env.CRON_SCHEDULE;
    expect(getCronSchedule()).toBe(DEFAULT_CRON_SCHEDULE);
    expect(DEFAULT_CRON_SCHEDULE).toBe("0 * * * *");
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
  it("descrive lo schedule orario predefinito", () => {
    expect(describeCronSchedule(DEFAULT_CRON_SCHEDULE)).toBe("ogni ora");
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
    expect(cronIntervalMinutes()).toBe(60);
  });
});

describe("appUrl", () => {
  it("toglie la barra finale", () => {
    process.env.APP_URL = "https://socio.example.it//";
    expect(appUrl()).toBe("https://socio.example.it");
  });

  it("restituisce stringa vuota se non configurato", () => {
    delete process.env.APP_URL;
    expect(appUrl()).toBe("");
  });
});

describe("deployTarget", () => {
  it("default appwrite-sites", () => {
    delete process.env.DEPLOY_TARGET;
    expect(deployTarget()).toBe("appwrite-sites");
  });

  it("legge il valore esplicito", () => {
    process.env.DEPLOY_TARGET = " vps ";
    expect(deployTarget()).toBe("vps");
  });
});

describe("bucketMode", () => {
  it("usa un solo bucket quando documents e media coincidono o mancano", () => {
    delete process.env.APPWRITE_BUCKET_DOCUMENTS;
    delete process.env.APPWRITE_BUCKET_MEDIA;
    expect(bucketMode()).toBe("unico");
    process.env.APPWRITE_BUCKET_DOCUMENTS = "files";
    process.env.APPWRITE_BUCKET_MEDIA = "files";
    expect(bucketMode()).toBe("unico");
  });

  it("usa bucket separati solo se i due id differiscono", () => {
    process.env.APPWRITE_BUCKET_DOCUMENTS = "documents";
    process.env.APPWRITE_BUCKET_MEDIA = "media";
    expect(bucketMode()).toBe("separati");
  });
});

import { describe, expect, it } from "vitest";
import { cronCycleErrors } from "../src/lib/cron-cycle-result";
import { backupSetupState } from "../src/lib/setup-check";

describe("esito ciclo cron", () => {
  it("nessun errore quando tutti i sotto-job riescono o non sono dovuti", () => {
    expect(
      cronCycleErrors({
        backup: { ok: true, message: "Backup pianificato non ancora dovuto." },
        eventReminders: {},
        staffDigest: {},
        expenseDigest: {},
        annualBalanceDigest: {},
        orderSnapshots: { errors: [] },
      }),
    ).toEqual([]);
  });

  it("backup o digest falliti rendono il ciclo non riuscito (niente verde falso)", () => {
    const errors = cronCycleErrors({
      backup: { ok: false, message: "Archivio file non configurato" },
      staffDigest: { error: "provider email giù" },
      orderSnapshots: { errors: ["upload snapshot fallito"] },
    });
    expect(errors).toHaveLength(3);
    expect(errors[0]).toContain("backup pianificato");
    expect(errors[1]).toContain("digest staff");
  });
});

describe("stato backup in messa in esercizio", () => {
  const now = new Date("2027-01-02T12:00:00Z");

  it("ok solo con pianificazione attiva e ultimo backup fresco", () => {
    expect(
      backupSetupState({ backupFrequency: "daily", lastBackupAt: "2027-01-02T03:00:00Z", lastBackupStatus: "ok" }, now).state,
    ).toBe("ok");
    expect(
      backupSetupState({ backupFrequency: "weekly", lastBackupAt: "2026-12-28T03:00:00Z", lastBackupStatus: "ok" }, now).state,
    ).toBe("ok");
  });

  it("warn se pianificazione spenta, ultimo tentativo in errore o backup vecchio", () => {
    expect(
      backupSetupState({ backupFrequency: "off", lastBackupAt: "2027-01-02T03:00:00Z", lastBackupStatus: "ok" }, now),
    ).toEqual({ state: "warn", reason: "pianificazione disattivata" });
    expect(
      backupSetupState({ backupFrequency: "daily", lastBackupAt: "2027-01-02T03:00:00Z", lastBackupStatus: "errore" }, now).state,
    ).toBe("warn");
    expect(
      backupSetupState({ backupFrequency: "daily", lastBackupAt: "2026-12-20T03:00:00Z", lastBackupStatus: "ok" }, now).state,
    ).toBe("warn");
    expect(backupSetupState({ backupFrequency: "daily", lastBackupAt: "", lastBackupStatus: "" }, now).state).toBe("warn");
  });
});

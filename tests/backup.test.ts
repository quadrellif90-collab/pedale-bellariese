import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  BACKUP_FORMAT,
  BACKUP_INCLUDED,
  BACKUP_SECRET_PLACEHOLDER,
  BACKUP_VERSION,
  backupDue,
  backupFileName,
  backupStripedRow,
  hasBackupPlaceholder,
  isBackupSecretSettingKey,
  isBackupTimestamp,
  mergeRedactedPlaceholders,
  mergeSystemSettingsForRestore,
  normalizeBackupFrequency,
  parseBackupNdjson,
  scheduledBackupKey,
  selectOldBackupKeys,
  staleRestoreIds,
  unzipBackupZip,
  validateBackupManifest,
  validateBackupZipEntries,
} from "../src/lib/backup";
import { isBackupKey } from "../src/lib/storage-keys";

describe("pianificazione del backup", () => {
  it("normalizza la frequenza e tratta i valori sconosciuti come disattivata", () => {
    expect(normalizeBackupFrequency("daily")).toBe("daily");
    expect(normalizeBackupFrequency(" WEEKLY ")).toBe("weekly");
    expect(normalizeBackupFrequency("monthly")).toBe("off");
    expect(normalizeBackupFrequency(undefined)).toBe("off");
  });

  it("decide quando il backup è dovuto in base all'ultimo tentativo", () => {
    const now = new Date("2026-12-24T10:00:00Z");
    expect(backupDue("off", "", now)).toBe(false);
    expect(backupDue("daily", "", now)).toBe(true);
    expect(backupDue("daily", "2026-12-23T09:00:00Z", now)).toBe(true);
    expect(backupDue("daily", "2026-12-23T11:00:00Z", now)).toBe(false);
    expect(backupDue("weekly", "2026-12-18T10:00:00Z", now)).toBe(false);
    expect(backupDue("weekly", "2026-12-16T10:00:00Z", now)).toBe(true);
    expect(backupDue("daily", "non-una-data", now)).toBe(true);
  });

  it("tiene solo i backup più recenti e restituisce i più vecchi da cancellare", () => {
    const keys = [
      "backups/backup-20261201T030000Z.zip",
      "backups/backup-20261224T030000Z.zip",
      "backups/backup-20261210T030000Z.zip",
      "backups/backup-20261205T030000Z.zip",
    ];
    expect(selectOldBackupKeys(keys, 2)).toEqual([
      "backups/backup-20261205T030000Z.zip",
      "backups/backup-20261201T030000Z.zip",
    ]);
    expect(selectOldBackupKeys(keys, 10)).toEqual([]);
  });

  it("genera chiavi e nomi file stabili per i backup", () => {
    const now = new Date("2026-12-24T10:11:12Z");
    expect(scheduledBackupKey(now)).toBe("backups/backup-20261224T101112Z.zip");
    expect(isBackupKey(scheduledBackupKey(now))).toBe(true);
    expect(isBackupKey("backups/backup-2026.zip")).toBe(false);
    expect(backupFileName("pedale bellariese", now)).toBe("backup-pedale-bellariese-20261224-1011.zip");
  });
});

describe("formato del backup", () => {
  it("toglie i campi interni e oscura i segreti nelle righe NDJSON", () => {
    const row = { id: "m1", _path: "members/m1", name: "Mario", contatti: { email: "m@example.it", password: "segreta" } };
    expect(backupStripedRow("members", row)).toEqual({
      id: "m1",
      name: "Mario",
      contatti: { email: "m@example.it", password: "[rimosso nell'export]" },
    });
  });

  it("in settings/system sostituisce solo i segreti con il segnaposto", () => {
    const row = {
      id: "system",
      value: JSON.stringify({
        cron_secret: "abc",
        vapid_private_key: "privata",
        vapid_public_key: "pubblica",
        club_name: "Pedale",
      }),
    };
    const striped = backupStripedRow("settings", row);
    const parsed = JSON.parse(striped.value);
    expect(parsed.cron_secret).toBe(BACKUP_SECRET_PLACEHOLDER);
    expect(parsed.vapid_private_key).toBe(BACKUP_SECRET_PLACEHOLDER);
    // La coppia VAPID si oscura intera: mai pubblica dell'origine su privata altrui.
    expect(parsed.vapid_public_key).toBe(BACKUP_SECRET_PLACEHOLDER);
    expect(parsed.club_name).toBe("Pedale");
  });

  it("riconosce le chiavi segrete di settings/system", () => {
    expect(isBackupSecretSettingKey("cron_secret")).toBe(true);
    expect(isBackupSecretSettingKey("vapid_public_key")).toBe(true);
    expect(isBackupSecretSettingKey("vapid_private_key")).toBe(true);
    expect(isBackupSecretSettingKey("sendgrid_webhook_secret")).toBe(true);
    expect(isBackupSecretSettingKey("nome_secret")).toBe(true);
    expect(isBackupSecretSettingKey("club_name")).toBe(false);
  });

  it("valida il manifest del backup accettando anche la stringa JSON", () => {
    const manifest = validateBackupManifest(
      JSON.stringify({
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        created_at: "2026-12-24T10:00:00Z",
        project_id: "proj123",
        data: { documents: 3, counts: { members: 3 } },
        files: { configured: true, count: 1, bytes: 120, keys: ["media/x"] },
      }),
    );
    expect(manifest).not.toBeNull();
    expect(manifest!.project_id).toBe("proj123");
    expect(manifest!.data.documents).toBe(3);
    expect(manifest!.files.keys).toEqual(["media/x"]);
    expect(manifest!.included).toEqual([...BACKUP_INCLUDED]);
    expect(validateBackupManifest("non json")).toBeNull();
    expect(validateBackupManifest({ format: "altro", version: 1 })).toBeNull();
    expect(validateBackupManifest({ format: BACKUP_FORMAT, version: 99 })).toBeNull();
  });

  it("consente la sostituzione integrale solo per ordini e righe ordine", () => {
    const manifest = validateBackupManifest({
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      replace_collections: ["clothing_orders", "order_items", "members", "clothing_orders"],
      data: { documents: 2, counts: { clothing_orders: 1, order_items: 1 } },
      files: { count: 0 },
    });
    expect(manifest!.replace_collections).toEqual(["clothing_orders", "order_items"]);
    expect(staleRestoreIds(["a", "b", "b", "c"], ["b", "d"])).toEqual(["a", "c"]);
  });
});

describe("lettura NDJSON del backup", () => {
  it("legge righe, conteggi, errori e righe non valide", () => {
    const text = [
      JSON.stringify({ type: "meta", project_id: "proj" }),
      JSON.stringify({ type: "row", table: "members", data: { id: "m1" } }),
      JSON.stringify({ type: "row", table: "members", data: { id: "m2" } }),
      JSON.stringify({ type: "error", table: "events", message: "permesso negato" }),
      "riga non json",
      JSON.stringify({ type: "row", table: "members" }),
      JSON.stringify({ type: "end", counts: { members: 2 } }),
    ].join("\n");
    const parsed = parseBackupNdjson(text);
    expect(parsed.meta?.project_id).toBe("proj");
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.counts).toEqual({ members: 2 });
    expect(parsed.totalRows).toBe(2);
    expect(parsed.end?.counts).toEqual({ members: 2 });
    expect(parsed.errors).toHaveLength(3);
    expect(parsed.errors.some((e) => e.table === "events")).toBe(true);
    expect(parsed.errors.some((e) => e.message.includes("senza collezione o dati"))).toBe(true);
  });

  it("riconosce i timestamp database serializzati", () => {
    expect(isBackupTimestamp({ _seconds: 10, _nanoseconds: 5 })).toBe(true);
    expect(isBackupTimestamp({ _seconds: 10 })).toBe(false);
    expect(isBackupTimestamp(new Date())).toBe(false);
    expect(isBackupTimestamp([1, 2])).toBe(false);
  });
});

describe("ripristino di settings/system", () => {
  it("conserva i segreti attuali al posto del segnaposto e ripristina gli altri campi", () => {
    const merged = mergeSystemSettingsForRestore(
      { cron_secret: "attuale", vapid_private_key: "chiave", club_name: "Vecchio" },
      { cron_secret: BACKUP_SECRET_PLACEHOLDER, club_name: "Nuovo" },
    );
    expect(merged.cron_secret).toBe("attuale");
    expect(merged.vapid_private_key).toBe("chiave");
    expect(merged.club_name).toBe("Nuovo");
  });

  it("elimina il segnaposto se il segreto non esiste più sul server", () => {
    const merged = mergeSystemSettingsForRestore(
      { club_name: "Vecchio" },
      { cron_secret: BACKUP_SECRET_PLACEHOLDER, club_name: "Nuovo" },
    );
    expect(merged.cron_secret).toBeUndefined();
    expect(merged.club_name).toBe("Nuovo");
  });

  it("non importa mai segreti reali dal backup: restano quelli del server", () => {
    const merged = mergeSystemSettingsForRestore(
      { cron_secret: "attuale", vapid_public_key: "pub-destinazione", vapid_private_key: "priv-destinazione" },
      { cron_secret: "dal-backup", vapid_public_key: "pub-origine", vapid_private_key: "priv-origine" },
    );
    expect(merged.cron_secret).toBe("attuale");
    // Coppia VAPID della destinazione intatta, non mescolata con l'origine.
    expect(merged.vapid_public_key).toBe("pub-destinazione");
    expect(merged.vapid_private_key).toBe("priv-destinazione");
  });

  it("senza segreti sul server rimuove anche i valori reali del backup (rigenerati dal bootstrap)", () => {
    const merged = mergeSystemSettingsForRestore(
      { club_name: "Vecchio" },
      { cron_secret: "dal-backup", vapid_public_key: "pub-origine", club_name: "Nuovo" },
    );
    expect(merged.cron_secret).toBeUndefined();
    expect(merged.vapid_public_key).toBeUndefined();
    expect(merged.club_name).toBe("Nuovo");
  });
});

describe("ripristino con segnaposto oscurati", () => {
  it("riconosce il segnaposto anche dentro oggetti e liste", () => {
    expect(hasBackupPlaceholder(BACKUP_SECRET_PLACEHOLDER)).toBe(true);
    expect(hasBackupPlaceholder({ mfa: BACKUP_SECRET_PLACEHOLDER })).toBe(true);
    expect(hasBackupPlaceholder({ lista: [1, { token: BACKUP_SECRET_PLACEHOLDER }] })).toBe(true);
    expect(hasBackupPlaceholder({ nome: "Mario", tags: ["a"] })).toBe(false);
  });

  it("conserva i valori attuali dove il backup ha il segnaposto (per esempio mfa)", () => {
    const incoming = { email: "socio@example.it", mfa: BACKUP_SECRET_PLACEHOLDER, nome: "Nuovo" };
    const current = {
      email: "vecchio@example.it",
      mfa: { enabled: true, secret: "TOTP", recoveryCodes: ["a"] },
      nome: "Vecchio",
    };
    expect(mergeRedactedPlaceholders(incoming, current)).toEqual({
      email: "socio@example.it",
      mfa: { enabled: true, secret: "TOTP", recoveryCodes: ["a"] },
      nome: "Nuovo",
    });
  });

  it("toglie i segnaposto senza valore attuale e unisce gli oggetti annidati", () => {
    const incoming = {
      contatti: { email: "m@example.it", password: BACKUP_SECRET_PLACEHOLDER },
      extra: BACKUP_SECRET_PLACEHOLDER,
    };
    expect(mergeRedactedPlaceholders(incoming, { contatti: { password: "attuale" } })).toEqual({
      contatti: { email: "m@example.it", password: "attuale" },
    });
  });
});

describe("limiti ZIP di ripristino", () => {
  it("rifiuta voci duplicate, percorsi non validi e contenuto espanso oltre il tetto", () => {
    expect(validateBackupZipEntries([{ name: "manifest.json", originalSize: 10 }])).toBeNull();
    expect(
      validateBackupZipEntries([
        { name: "manifest.json", originalSize: 10 },
        { name: "manifest.json", originalSize: 10 },
      ]),
    ).toContain("duplicata");
    expect(validateBackupZipEntries([{ name: "../fuori.txt", originalSize: 1 }])).toContain("percorso non valido");
    expect(validateBackupZipEntries([{ name: "/assoluto.txt", originalSize: 1 }])).toContain("percorso non valido");
    expect(
      validateBackupZipEntries([{ name: "data.ndjson", originalSize: 2000 }], { maxExpandedBytes: 1000 }),
    ).toContain("espanso troppo grande");
    expect(
      validateBackupZipEntries(
        [
          { name: "a", originalSize: 1 },
          { name: "b", originalSize: 1 },
        ],
        { maxEntries: 1 },
      ),
    ).toContain("troppe voci");
  });

  it("unzipBackupZip blocca zip bomb e file oltre il limite compresso prima del ripristino", () => {
    const bomb = zipSync({ "data.ndjson": new Uint8Array(100000) });
    expect(bomb.byteLength).toBeLessThan(10000);
    expect(() => unzipBackupZip(bomb, { maxExpandedBytes: 1000 })).toThrow("espanso troppo grande");
    expect(() => unzipBackupZip(bomb, { maxCompressedBytes: 10 })).toThrow("troppo grande");
    expect(() => unzipBackupZip(new Uint8Array([1, 2, 3]))).toThrow("non è un archivio ZIP valido");
    const ok = unzipBackupZip(zipSync({ "manifest.json": new TextEncoder().encode("{}") }));
    expect(Object.keys(ok)).toEqual(["manifest.json"]);
  });
});

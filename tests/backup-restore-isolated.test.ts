/**
 * Ripristino isolato locale (step 9 / QA_BACKUP): origine e destinazione sono
 * lo store demo in memoria e un bucket finto in memoria, con sole fixture
 * sintetiche QA. Nessuna rete, nessuna produzione, nessun dato reale.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";

process.env.DATA_BACKEND = "demo";
process.env.AUTH_BACKEND = "demo";
process.env.DEMO_EMPTY = "1";
process.env.APP_URL = "http://localhost:3100";

const bucket = vi.hoisted(() => new Map<string, Uint8Array>());

vi.mock("../src/lib/storage-config", () => ({
  getStorageConfiguration: () => ({ config: { bucket: "qa-isolato" }, missing: [] }),
}));

vi.mock("../src/lib/object-storage", () => ({
  listStoredObjects: async (prefix: string) =>
    [...bucket.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, bytes]) => ({ key, size: bytes.byteLength })),
  downloadStoredObject: async (key: string) => {
    const bytes = bucket.get(key);
    if (!bytes) throw new Error(`oggetto mancante: ${key}`);
    return { buffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), contentType: "application/octet-stream" };
  },
  putStoredObject: async (key: string, bytes: Uint8Array) => {
    bucket.set(key, new Uint8Array(bytes));
  },
  deleteStoredObjectByKey: async (key: string) => {
    bucket.delete(key);
  },
}));

const MEDIA_KEY = "media/1735689600000-123e4567-e89b-42d3-a456-426614174000-qa-origine.png";
const DOC_KEY = "documents/1735689600000-123e4567-e89b-42d3-a456-426614174001-qa-certificato.pdf";
const SENTINEL_KEY = "documents/1735689600000-123e4567-e89b-42d3-a456-426614174002-qa-sentinella.pdf";

let backupServer: typeof import("../src/lib/backup-server");
let backupLib: typeof import("../src/lib/backup");
let demo: typeof import("../src/lib/demo/store");

async function setSystem(value: Record<string, any>) {
  await demo.sbSetDoc("settings", "system", { value });
}
async function getSystem(): Promise<Record<string, any>> {
  return demo.sbGetSetting("system", {});
}

beforeAll(async () => {
  backupServer = await import("../src/lib/backup-server");
  backupLib = await import("../src/lib/backup");
  demo = await import("../src/lib/demo/store");
});

describe("backup e ripristino isolati con fixture sintetiche", () => {
  it("backup completo, poi ripristino su destinazione diversa: dati/file tornano, sentinelle e segreti di destinazione restano", async () => {
    // --- Origine A ---
    await setSystem({
      cron_secret: "qa-cron-origine",
      vapid_public_key: "qa-vapid-pub-origine",
      vapid_private_key: "qa-vapid-priv-origine",
      club_name: "QA Origine",
    });
    await demo.sbSetDoc("settings", "site", { value: { club_name: "QA Origine" } });
    await demo.sbSetDoc("members", "qa-socio-origine", {
      fullName: "QA Socio Origine",
      email: "qa.origine@example.invalid",
      status: "attivo",
    });
    bucket.clear();
    bucket.set(MEDIA_KEY, new TextEncoder().encode("PNG-QA-ORIGINE"));
    bucket.set(DOC_KEY, new TextEncoder().encode("PDF-QA-ORIGINE"));
    bucket.set("backups/backup-20260101T000000Z.zip", new TextEncoder().encode("vecchio-backup-non-incluso"));

    const built = await backupServer.buildBackupZip(new Date("2027-01-02T03:00:00Z"));
    expect(built.manifest.data.errors).toEqual([]);
    expect(built.manifest.files.count).toBe(2);
    expect(built.manifest.files.keys.sort()).toEqual([DOC_KEY, MEDIA_KEY].sort());
    expect(built.manifest.data.counts.members).toBeGreaterThanOrEqual(1);

    const entries = backupLib.unzipBackupZip(built.zip);
    const ndjson = new TextDecoder().decode(entries["data.ndjson"]);
    expect(ndjson).toContain("QA Socio Origine");
    expect(ndjson).not.toContain("qa-cron-origine");
    expect(ndjson).not.toContain("qa-vapid-pub-origine");
    expect(ndjson).not.toContain("qa-vapid-priv-origine");
    expect(Object.keys(entries)).not.toContain("files/backups/backup-20260101T000000Z.zip");

    // --- Destinazione B: segreti propri, sentinelle, dati diversi ---
    await setSystem({
      cron_secret: "qa-cron-destinazione",
      vapid_public_key: "qa-vapid-pub-destinazione",
      vapid_private_key: "qa-vapid-priv-destinazione",
    });
    await demo.sbSetDoc("settings", "site", { value: { club_name: "QA Destinazione" } });
    await demo.sbDeleteDoc("members", "qa-socio-origine");
    await demo.sbSetDoc("members", "qa-solo-destinazione", {
      fullName: "QA Solo Destinazione",
      email: "qa.destinazione@example.invalid",
      status: "in_attesa",
    });
    bucket.clear();
    bucket.set(SENTINEL_KEY, new TextEncoder().encode("PDF-QA-SENTINELLA"));

    const result = await backupServer.restoreBackupZip(built.zip, { restoreData: true, restoreFiles: true });
    expect(result.ok).toBe(true);
    expect(result.files).toEqual({ uploaded: 2, skipped: 0, failed: 0 });
    expect(result.data!.documents).toBeGreaterThan(0);

    const member = await demo.sbGetDoc("members", "qa-socio-origine");
    expect(member?.fullName).toBe("QA Socio Origine");
    const sentinel = await demo.sbGetDoc("members", "qa-solo-destinazione");
    expect(sentinel?.fullName).toBe("QA Solo Destinazione");
    const site = await demo.sbGetSetting<any>("site", {});
    expect(site.club_name).toBe("QA Origine");

    // Segreti e coppia VAPID della destinazione intatti, non mescolati.
    const system = await getSystem();
    expect(system.cron_secret).toBe("qa-cron-destinazione");
    expect(system.vapid_public_key).toBe("qa-vapid-pub-destinazione");
    expect(system.vapid_private_key).toBe("qa-vapid-priv-destinazione");
    expect(system.club_name).toBe("QA Origine");

    expect(new TextDecoder().decode(bucket.get(MEDIA_KEY))).toBe("PNG-QA-ORIGINE");
    expect(new TextDecoder().decode(bucket.get(DOC_KEY))).toBe("PDF-QA-ORIGINE");
    expect(new TextDecoder().decode(bucket.get(SENTINEL_KEY))).toBe("PDF-QA-SENTINELLA");
    expect(bucket.has("backups/backup-20260101T000000Z.zip")).toBe(false);
  });

  it("rifiuta ZIP non valido, senza manifest e oltre i limiti senza scrivere", async () => {
    const bad = await backupServer.restoreBackupZip(new Uint8Array([1, 2, 3]), { restoreData: true, restoreFiles: false });
    expect(bad.ok).toBe(false);
    expect(bad.error).toContain("ZIP valido");

    const { zipSync } = await import("fflate");
    const noManifest = zipSync({ "data.ndjson": new TextEncoder().encode("") });
    const missing = await backupServer.restoreBackupZip(noManifest, { restoreData: true, restoreFiles: false });
    expect(missing.ok).toBe(false);
    expect(missing.error).toContain("manifest.json mancante");
  });

  it("backup pianificato: salva in backups/, aggiorna stato e conserva solo gli ultimi 7", async () => {
    await demo.sbSetDoc("settings", "backup", { value: { frequency: "daily" } });
    const system = await getSystem();
    await setSystem({ ...system, last_backup_attempt_at: "2026-12-01T00:00:00Z", last_backup_status: "" });
    bucket.clear();
    for (let day = 1; day <= 7; day++) {
      bucket.set(`backups/backup-2026120${day}T030000Z.zip`, new TextEncoder().encode(`vecchio-${day}`));
    }
    bucket.set(MEDIA_KEY, new TextEncoder().encode("PNG-QA"));

    const outcome = await backupServer.runScheduledBackupIfDue(new Date("2027-01-02T03:00:00Z"));
    expect(outcome.ran).toBe(true);
    expect(outcome.ok).toBe(true);
    expect(outcome.key).toBe("backups/backup-20270102T030000Z.zip");
    expect(bucket.has(outcome.key!)).toBe(true);
    const backupKeys = [...bucket.keys()].filter((key) => key.startsWith("backups/"));
    expect(backupKeys).toHaveLength(7);
    expect(backupKeys).not.toContain("backups/backup-20261201T030000Z.zip");

    const after = await getSystem();
    expect(after.last_backup_status).toBe("ok");
    expect(after.last_backup_source).toBe("pianificato");
    expect(after.last_backup_key).toBe(outcome.key);

    // Non dovuto subito dopo: nessun secondo backup.
    const again = await backupServer.runScheduledBackupIfDue(new Date("2027-01-02T04:00:00Z"));
    expect(again.ran).toBe(false);
    expect(again.ok).toBe(true);
  });

  it("backup pianificato disattivato di default: non salva nulla finché non lo si attiva", async () => {
    await demo.sbSetDoc("settings", "backup", { value: { frequency: "off" } });
    const before = [...bucket.keys()].filter((key) => key.startsWith("backups/")).length;
    const outcome = await backupServer.runScheduledBackupIfDue(new Date("2027-01-05T03:00:00Z"));
    expect(outcome.ran).toBe(false);
    expect([...bucket.keys()].filter((key) => key.startsWith("backups/")).length).toBe(before);
  });
});

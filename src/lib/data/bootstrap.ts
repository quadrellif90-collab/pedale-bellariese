import "server-only";
import * as webpush from "web-push";
import { getDoc, getSetting, setSetting, setDoc, deleteDoc, countDocs, listAllDocs, where, COLLECTIONS } from "@/lib/data/db";
import { bootstrapSeed } from "@/lib/bootstrap-seed";
import { ROLE_PRESETS } from "@/lib/permissions";
import { generateSystemSecret } from "@/lib/utils";
import { PRIVACY_RBAC_VERSION, privacyRbacMigration } from "@/lib/privacy-rbac";

export function isDataConfigured(): boolean { return Boolean(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.DATA_BACKEND === "demo"); }

/** Genera i segreti di sistema mancanti e li salva in settings/system. */
export function seedSystemSecrets(system: Record<string, any>): void {
  if (!system.cron_secret) system.cron_secret = generateSystemSecret("cron");
  if (!system.unsubscribe_secret) system.unsubscribe_secret = generateSystemSecret("unsub");
  if (!system.checkin_secret) system.checkin_secret = generateSystemSecret("checkin");
  if (!system.email_secret) system.email_secret = generateSystemSecret("email");
  if (!system.telegram_webhook_secret) system.telegram_webhook_secret = generateSystemSecret("tgwh");
  if (!system.brevo_webhook_secret) system.brevo_webhook_secret = generateSystemSecret("brevo");
  // Il webhook delle email (SendGrid) usa lo stesso segreto di quello Brevo:
  // la rotazione in Impostazioni aggiorna sempre entrambe le voci.
  if (!system.sendgrid_webhook_secret) system.sendgrid_webhook_secret = system.brevo_webhook_secret;
  if (!system.vapid_public_key || !system.vapid_private_key) {
    // Le chiavi VAPID sono una coppia EC P-256: randomBytes non vale.
    const keys = webpush.generateVAPIDKeys();
    system.vapid_public_key = keys.publicKey;
    system.vapid_private_key = keys.privateKey;
  }
}

/** Assicura che i segreti di sistema esistano (usato all'avvio). */
export async function ensureSystemSecrets(): Promise<void> {
  const system = await getSetting<any>("system", {});
  const before = JSON.stringify(system);
  seedSystemSecrets(system);
  if (JSON.stringify(system) !== before) {
    await setSetting("system", system);
  }
}

/** Semina i ruoli predefiniti se mancano (idempotente, non sovrascrive scelte del club). */
export async function seedRolePresets(): Promise<void> {
  for (const preset of ROLE_PRESETS) {
    const existing = await getDoc(COLLECTIONS.roles, preset.slug).catch(() => null);
    if (existing) continue;
    await setDoc(COLLECTIONS.roles, preset.slug, {
      name: preset.name,
      slug: preset.slug,
      description: preset.description,
      isSystem: true,
      sortOrder: preset.sortOrder,
    });
    for (const permission of preset.permissions) {
      await setDoc(COLLECTIONS.rolePermissions, `${preset.slug}__${permission}`, {
        roleId: preset.slug,
        permission,
      });
    }
  }
}

/** Inizializza dati all'avvio dell'app (secrets, ruoli, ecc.). */
/** Seed controllato solo su collezioni vuote: settings/sponsor/catalogo, mai dati personali, mai sovrascrive. */
export async function seedEmptyDatabase(): Promise<void> {
  const seed = bootstrapSeed();
  for (const [collection, docs] of Object.entries(seed)) {
    if (collection === "roles" || collection === "role_permissions") continue;
    if (await countDocs(collection).catch(() => 1)) continue;
    for (const doc of docs as any[]) { const { id, ...data } = doc; await setDoc(collection, id, data); }
  }
}
/** Restringe una tantum i ruoli di sistema troppo larghi, senza toccare ruoli custom. */
export async function migratePrivacyRbac(): Promise<void> {
  const system = await getSetting<any>("system", {});
  const plan = privacyRbacMigration(system.privacy_rbac_version);
  if (!plan.remove.length && !plan.add.length) return;
  for (const row of plan.remove) {
    const existing = await listAllDocs(COLLECTIONS.rolePermissions, [where("roleId", "==", row.roleId)], null, 100).catch(() => []);
    for (const item of existing.filter((x:any) => x.permission === row.permission)) await deleteDoc(COLLECTIONS.rolePermissions, item.id);
    await deleteDoc(COLLECTIONS.rolePermissions, `${row.roleId}__${row.permission}`).catch(() => undefined);
  }
  for (const row of plan.add) {
    await setDoc(COLLECTIONS.rolePermissions, `${row.roleId}__${row.permission}`, row);
  }
  await setSetting("system", { ...system, privacy_rbac_version: PRIVACY_RBAC_VERSION });
}

export async function ensureDataReady(): Promise<void> {
  await ensureSystemSecrets();
  await seedRolePresets().catch(() => undefined);
  await migratePrivacyRbac().catch(() => undefined);
  await seedEmptyDatabase().catch(() => undefined);
}
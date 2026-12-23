import "server-only";
import * as webpush from "web-push";
import { getDoc, getSetting, setSetting, COLLECTIONS } from "@/lib/firebase/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { ROLE_PRESETS } from "@/lib/permissions";
import { adminCredentials } from "@/lib/firebase/admin";
import { generateSystemSecret } from "@/lib/utils";

/** Vero se le credenziali Admin SDK sono presenti nelle variabili d'ambiente. */
export function isFirebaseAdminConfigured(): boolean {
  const { projectId, clientEmail, privateKey } = adminCredentials();
  return Boolean(projectId && clientEmail && privateKey);
}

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
  const db = getAdminDb();
  for (const preset of ROLE_PRESETS) {
    const existing = await getDoc(COLLECTIONS.roles, preset.slug).catch(() => null);
    if (existing) continue;
    await db.collection(COLLECTIONS.roles).doc(preset.slug).set({
      name: preset.name,
      slug: preset.slug,
      description: preset.description,
      isSystem: true,
      sortOrder: preset.sortOrder,
    });
    for (const permission of preset.permissions) {
      await db.collection(COLLECTIONS.rolePermissions).doc(`${preset.slug}__${permission}`).set({
        roleId: preset.slug,
        permission,
      });
    }
  }
}

/** Inizializza Firebase all'avvio dell'app (secrets, ruoli, ecc.). */
export async function ensureFirebaseReady(): Promise<void> {
  await ensureSystemSecrets();
  await seedRolePresets().catch(() => undefined);
}
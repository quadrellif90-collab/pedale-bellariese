import "server-only";
import * as webpush from "web-push";
import { getSetting, setSetting } from "@/lib/firebase/firestore";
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

/** Inizializza Firebase all'avvio dell'app (secrets, indici, ecc.). */
export async function ensureFirebaseReady(): Promise<void> {
  await ensureSystemSecrets();
}
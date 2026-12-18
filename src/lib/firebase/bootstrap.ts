import "server-only";
import { getSetting, setSetting } from "@/lib/firebase/firestore";
import { generateSystemSecret } from "@/lib/utils";

/** Genera i segreti di sistema mancanti e li salva in settings/system. */
export function seedSystemSecrets(system: Record<string, any>): void {
  if (!system.cron_secret) system.cron_secret = generateSystemSecret("cron");
  if (!system.unsubscribe_secret) system.unsubscribe_secret = generateSystemSecret("unsub");
  if (!system.telegram_webhook_secret) system.telegram_webhook_secret = generateSystemSecret("tgwh");
  if (!system.brevo_webhook_secret) system.brevo_webhook_secret = generateSystemSecret("brevo");
  if (!system.vapid_public_key || !system.vapid_private_key) {
    const crypto = require("crypto");
    const publicKey = crypto.randomBytes(32).toString("base64url");
    const privateKey = crypto.randomBytes(32).toString("base64url");
    system.vapid_public_key = publicKey;
    system.vapid_private_key = privateKey;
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
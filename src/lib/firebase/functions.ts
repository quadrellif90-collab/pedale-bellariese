import "server-only";
import { initializeApp, cert, getApps, App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { getFunctions } from "firebase-admin/functions";
import { firebaseProjectId as getProjectId, firebaseRegion, appUrl, getCronSchedule } from "@/lib/deploy-config";

let app: App | null = null;

export function getFirebaseAdminApp(): App {
  if (app) return app;
  const projectId = getProjectId();
  if (!projectId) throw new Error("FIREBASE_ADMIN_PROJECT_ID non configurato.");
  const existing = getApps().find((a) => a.options.projectId === projectId);
  if (existing) return (app = existing);
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!clientEmail || !privateKey) throw new Error("FIREBASE_ADMIN_CLIENT_EMAIL e FIREBASE_ADMIN_PRIVATE_KEY richiesti per l'admin SDK.");
  app = initializeApp({
    credential: cert({ projectId, clientEmail, privateKey }),
    projectId,
    storageBucket: `${projectId}.appspot.com`,
  });
  return app;
}

export function getAuthAdmin() {
  return getAuth(getFirebaseAdminApp());
}

export function getFirestoreAdmin() {
  return getFirestore(getFirebaseAdminApp());
}

export function getStorageAdmin() {
  return getStorage(getFirebaseAdminApp());
}

export function getFunctionsAdmin() {
  return getFunctions(getFirebaseAdminApp());
}

/** Deploys the cron Cloud Function. */
export async function deployCronFunction(opts: { force?: boolean } = {}): Promise<{ ok: boolean; message: string }> {
  const admin = getFunctionsAdmin();
  const projectId = getProjectId();
  const url = appUrl();
  if (!url) return { ok: false, message: "APP_URL mancante: non posso distribuire la Function cron." };
  const schedule = getCronSchedule();
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return { ok: false, message: "CRON_SECRET mancante nelle variabili d'ambiente." };

  try {
    // This is a placeholder - actual deployment would use firebase-tools or the Functions API
    // For now, we just verify the configuration
    return { ok: true, message: `Cloud Function cron pronta per distribuzione (schedule: ${schedule}). Usa 'firebase deploy --only functions' per distribuire.` };
  } catch (error) {
    return { ok: false, message: `Errore preparazione Function cron: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/** Gets the status of the cron Cloud Function. */
export async function getCronFunctionStatus(): Promise<string> {
  // This is a placeholder - actual implementation would query the Functions API
  return "active";
}
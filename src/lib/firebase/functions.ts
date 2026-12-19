import "server-only";
import { initializeApp, cert, getApps, App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { getFunctions } from "firebase-admin/functions";
import { firebaseProjectId as getProjectId } from "@/lib/deploy-config";
import { deployCronSchedule, getCronScheduleStatus } from "./scheduler";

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

/** Crea o aggiorna il job Cloud Scheduler verso /api/cron/run. */
export async function deployCronFunction(opts: { force?: boolean } = {}): Promise<{ ok: boolean; message: string }> {
  return deployCronSchedule(opts);
}

/** Stato del job Cloud Scheduler: active, paused, deploy_in_corso, non_distribuita, errore. */
export async function getCronFunctionStatus(): Promise<string> {
  return getCronScheduleStatus();
}

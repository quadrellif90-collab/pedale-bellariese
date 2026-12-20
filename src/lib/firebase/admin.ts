import "server-only";
import { initializeApp, getApps, cert, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, FieldValue as AdminFieldValue, Timestamp as AdminTimestamp, type Firestore } from "firebase-admin/firestore";
import { getStorage, type Storage } from "firebase-admin/storage";

let adminApp: App;
let adminAuth: Auth;
let adminDb: Firestore;
let adminStorage: Storage;

/**
 * Credenziali del service account, tolleranti a come vengono incollate.
 *
 * Capita spesso (soprattutto dal telefono) che nelle schede finisca **l'intero JSON**
 * della chiave invece dei singoli campi: in quel caso si leggono `client_email`,
 * `private_key` e `project_id` dal JSON. Altrimenti si usano le tre variabili
 * separate, con `\n` letterali convertiti in veri a capo.
 */
export function adminCredentials(): { projectId: string; clientEmail: string; privateKey: string } {
  const rawKey = (process.env.FIREBASE_ADMIN_PRIVATE_KEY || "").trim();
  let projectId = (process.env.FIREBASE_ADMIN_PROJECT_ID || "").trim();
  let clientEmail = (process.env.FIREBASE_ADMIN_CLIENT_EMAIL || "").trim();
  let privateKey = rawKey;

  if (rawKey.startsWith("{")) {
    try {
      const parsed = JSON.parse(rawKey);
      projectId = projectId || String(parsed.project_id || "").trim();
      clientEmail = clientEmail || String(parsed.client_email || "").trim();
      privateKey = String(parsed.private_key || "").trim();
    } catch {
      // JSON malformato: si prova comunque con i valori separati.
    }
  }

  privateKey = privateKey.replace(/\\n/g, "\n").trim();
  return { projectId, clientEmail, privateKey };
}

function getServiceAccount() {
  const { projectId, clientEmail, privateKey } = adminCredentials();

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error("Firebase Admin credentials not configured. Set FIREBASE_ADMIN_PROJECT_ID, FIREBASE_ADMIN_CLIENT_EMAIL, FIREBASE_ADMIN_PRIVATE_KEY");
  }

  return { projectId, clientEmail, privateKey };
}

export function getAdminApp(): App {
  if (!adminApp) {
    const serviceAccount = getServiceAccount();
    adminApp = getApps().length ? getApps()[0] : initializeApp({
      credential: cert(serviceAccount),
      projectId: serviceAccount.projectId,
      storageBucket: process.env.FIREBASE_STORAGE_BUCKET || `${serviceAccount.projectId}.appspot.com`,
    });
  }
  return adminApp;
}

export function getAdminAuth(): Auth {
  if (!adminAuth) {
    adminAuth = getAuth(getAdminApp());
  }
  return adminAuth;
}

export function getAdminDb(): Firestore {
  if (!adminDb) {
    adminDb = getFirestore(getAdminApp());
    // @ts-ignore - FieldValue is available via the firestore SDK
    adminDb.settings({ ignoreUndefinedProperties: true });
  }
  return adminDb;
}

export function getAdminStorage(): Storage {
  if (!adminStorage) {
    adminStorage = getStorage(getAdminApp());
  }
  return adminStorage;
}

export const FieldValue = AdminFieldValue;

export const Timestamp = AdminTimestamp;

export function generateSystemSecret(prefix: string): string {
  const crypto = require("crypto");
  return `${prefix}_${crypto.randomBytes(16).toString("hex")}`;
}
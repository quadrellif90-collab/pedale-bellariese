import "server-only";
import { initializeApp, getApps, cert, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, FieldValue as AdminFieldValue, Timestamp as AdminTimestamp, type Firestore } from "firebase-admin/firestore";
import { DEFAULT_ADMIN_CLIENT_EMAIL, DEFAULT_ADMIN_PROJECT_ID } from "@/lib/project-defaults";

let adminApp: App;
let adminAuth: Auth;
let adminDb: Firestore;

/**
 * Credenziali del service account, tolleranti a come vengono incollate.
 * Capita spesso (soprattutto dal telefono) che nelle schede finisca **l'intero JSON**
 * della chiave, un JSON malformato o il solo PEM: `extractServiceAccount` e
 * `normalizePrivateKey` ricostruiscono i tre campi. I default pubblici di
 * project ID e service account arrivano da `src/lib/project-defaults.ts`.
 */
/**
 * Estrae i campi del service account da un incolla che può essere:
 * l'intero JSON valido, un JSON malformato (a capo persi, virgolette escapate),
 * o il solo PEM. Tollerante a come arriva dal telefono.
 */
function extractServiceAccount(rawKey: string): {
  projectId?: string;
  clientEmail?: string;
  privateKey?: string;
} {
  if (rawKey.startsWith("{")) {
    try {
      const parsed = JSON.parse(rawKey);
      return {
        projectId: String(parsed.project_id || "").trim() || undefined,
        clientEmail: String(parsed.client_email || "").trim() || undefined,
        privateKey: String(parsed.private_key || "").trim() || undefined,
      };
    } catch {
      // si prosegue con l'estrazione a regex
    }
  }

  // JSON malformato: si cercano i tre campi nel testo, anche con virgolette escapate.
  const candidates = [rawKey, rawKey.replace(/\\"/g, '"')];
  for (const candidate of candidates) {
    const km = /"private_key"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(candidate);
    const em = /"client_email"\s*:\s*"([^"]+)"/.exec(candidate);
    const pm = /"project_id"\s*:\s*"([^"]+)"/.exec(candidate);
    if (km || em || pm) {
      return {
        privateKey: km ? km[1].trim() : undefined,
        clientEmail: em ? em[1].trim() : undefined,
        projectId: pm ? pm[1].trim() : undefined,
      };
    }
  }

  // Niente campi JSON: si tratta del solo PEM (o del suo corpo).
  return { privateKey: rawKey };
}

/**
 * Ricostruisce il PEM della chiave privata dai modi in cui arriva dall'incolla:
 * `\n` letterali (JSON o testo), a capo veri, oppure — tipico del telefono —
 * **riga unica** con gli a capo diventati spazi. In quest'ultimo caso si
 * rimuovono gli spazi dal corpo base64 e si va a capo ogni 64 caratteri.
 */
function normalizePrivateKey(key: string): string {
  let k = key.trim().replace(/\\n/g, "\n").trim();
  if (k.includes("-----BEGIN") && !k.includes("\n")) {
    const beginMatch = /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/.exec(k);
    const endMatch = /-----END (?:RSA |EC )?PRIVATE KEY-----/.exec(k);
    if (beginMatch && endMatch) {
      const body = k.slice(beginMatch[0].length, endMatch.index).replace(/\s+/g, "");
      if (body && /^[A-Za-z0-9+/=]+$/.test(body)) {
        k = `${beginMatch[0]}\n${(body.match(/.{1,64}/g) || []).join("\n")}\n${endMatch[0]}\n`;
      }
    }
  }
  // Solo corpo base64 senza intestazioni: si aggiungono gli END/BEGIN PKCS#8.
  if (!k.includes("-----BEGIN") && /^[A-Za-z0-9+/=]{200,}$/.test(k.replace(/\s+/g, ""))) {
    const body = k.replace(/\s+/g, "");
    k = `-----BEGIN PRIVATE KEY-----\n${(body.match(/.{1,64}/g) || []).join("\n")}\n-----END PRIVATE KEY-----\n`;
  }
  return k.trim();
}

export function adminCredentials(): { projectId: string; clientEmail: string; privateKey: string } {
  const rawKey = (process.env.FIREBASE_ADMIN_PRIVATE_KEY || "").trim();
  let projectId = (process.env.FIREBASE_ADMIN_PROJECT_ID || "").trim();
  let clientEmail = (process.env.FIREBASE_ADMIN_CLIENT_EMAIL || "").trim();
  let privateKey = "";

  const extracted = rawKey ? extractServiceAccount(rawKey) : {};
  projectId = projectId || extracted.projectId || "";
  clientEmail = clientEmail || extracted.clientEmail || "";
  privateKey = extracted.privateKey || "";

  // Project ID e service account sono dati pubblici del progetto: default in codice,
  // sovrascrivibili dalle variabili d'ambiente. La chiave privata non ha default.
  projectId = projectId || DEFAULT_ADMIN_PROJECT_ID;
  clientEmail = clientEmail || DEFAULT_ADMIN_CLIENT_EMAIL;

  privateKey = normalizePrivateKey(privateKey);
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
    let credential: App["options"]["credential"];
    try {
      credential = cert(serviceAccount);
    } catch (error) {
      // Diagnostica della forma del valore incollato: intestazioni e lunghezze
      // non sono segreti, servono a capire perché il PEM non si legge.
      const k = serviceAccount.privateKey;
      const shape = `lunghezza=${k.length} begin=${k.startsWith("-----BEGIN")} righe=${k.split("\n").length} inizio=${JSON.stringify(k.slice(0, 28))}`;
      throw new Error(`Chiave Admin non leggibile (${shape}): ${error instanceof Error ? error.message : String(error)}`);
    }
    adminApp = getApps().length ? getApps()[0] : initializeApp({
      credential,
      projectId: serviceAccount.projectId,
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

export const FieldValue = AdminFieldValue;

export const Timestamp = AdminTimestamp;

export function generateSystemSecret(prefix: string): string {
  const crypto = require("crypto");
  return `${prefix}_${crypto.randomBytes(16).toString("hex")}`;
}
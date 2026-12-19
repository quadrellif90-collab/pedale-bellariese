import "server-only";
import { cookies } from "next/headers";
import { COLLECTIONS, getDoc, updateDoc } from "@/lib/firebase/firestore";
import { randomToken } from "./utils";

export type PendingMfa = {
  sessionSecret: string;
  challengeId: string;
  factor: string;
};

export type PendingSetup = {
  secret: string;
  uri: string;
};

/** Stato MFA dell'utente, salvato nel documento `users/{uid}`. */
export type MfaRecord = {
  secret?: string;
  enabled?: boolean;
  recoveryCodes?: string[];
};

const PENDING_TTL_MS = 10 * 60 * 1000;
const SETUP_TTL_MS = 15 * 60 * 1000;
const RECOVERY_TTL_MS = 15 * 60 * 1000;

function cookieName(kind: string): string {
  return `pb_${kind}_pedale`;
}

function cookieOptions(expires: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production" || process.env.APP_URL?.startsWith("https://") === true,
    path: "/",
    expires,
  };
}

async function writeJson(name: string, value: any, ttlMs: number) {
  const store = await cookies();
  store.set(name, encodeURIComponent(JSON.stringify(value)), cookieOptions(new Date(Date.now() + ttlMs)));
}

async function readJson<T>(name: string): Promise<T | null> {
  try {
    const raw = (await cookies()).get(name)?.value || "";
    if (!raw) return null;
    return JSON.parse(decodeURIComponent(raw)) as T;
  } catch {
    return null;
  }
}

async function clear(name: string) {
  const store = await cookies();
  store.set(name, "", cookieOptions(new Date(0)));
}

/* --------------------- Sfida MFA durante l'accesso --------------------- */

export async function savePendingMfa(pending: PendingMfa) {
  await writeJson(cookieName("mfa"), pending, PENDING_TTL_MS);
}
export async function getPendingMfa(): Promise<PendingMfa | null> {
  return readJson<PendingMfa>(cookieName("mfa"));
}
export async function clearPendingMfa() {
  await clear(cookieName("mfa"));
}

/* --------------------- Configurazione TOTP in corso --------------------- */

export async function saveMfaSetup(setup: PendingSetup) {
  await writeJson(cookieName("mfa_setup"), setup, SETUP_TTL_MS);
}
export async function getMfaSetup(): Promise<PendingSetup | null> {
  return readJson<PendingSetup>(cookieName("mfa_setup"));
}
export async function clearMfaSetup() {
  await clear(cookieName("mfa_setup"));
}

/* ---------------------- Codici di recupero mostrati ---------------------- */

export async function saveMfaRecoveryCodes(codes: string[]) {
  await writeJson(cookieName("mfa_codes"), codes, RECOVERY_TTL_MS);
}
export async function getMfaRecoveryCodes(): Promise<string[] | null> {
  const value = await readJson<string[]>(cookieName("mfa_codes"));
  return Array.isArray(value) && value.length ? value : null;
}
export async function clearMfaRecoveryCodes() {
  await clear(cookieName("mfa_codes"));
}

/* --------------------------- Stato MFA su Firestore --------------------------- */

export async function getMfaRecord(userId: string): Promise<MfaRecord | null> {
  if (!userId) return null;
  try {
    const doc = await getDoc<any>(COLLECTIONS.users, userId);
    const mfa = doc?.mfa;
    if (!mfa || typeof mfa !== "object") return null;
    return mfa as MfaRecord;
  } catch {
    return null;
  }
}

export async function saveMfaRecord(userId: string, patch: Partial<MfaRecord>): Promise<void> {
  if (!userId) return;
  const current = await getMfaRecord(userId);
  await updateDoc(COLLECTIONS.users, userId, { mfa: { ...(current || {}), ...patch } }).catch(async () => {
    // il documento non esiste ancora: lo crea con i dati minimi
    const { setDoc } = await import("@/lib/firebase/firestore");
    await setDoc(COLLECTIONS.users, userId, { mfa: { ...(current || {}), ...patch } });
  });
}

/** Genera un nuovo secret TOTP e l'URI otpauth per l'app di autenticazione. */
export async function generateTotpSetup(userId: string): Promise<{ secret: string; uri: string }> {
  const secret = generateSecret();
  const issuer = "Pedale Bellariese";
  const label = `${issuer}:${userId}`;
  const uri = `otpauth://totp/${encodeURIComponent(label)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
  return { secret, uri };
}

/** Verifica un codice TOTP (finestra di tolleranza ±30 s). */
export function verifyTotpCode(secret: string, code: string): boolean {
  const crypto = require("crypto");
  const time = Math.floor(Date.now() / 30000);
  const key = base32Decode(secret);
  if (!key.length) return false;
  for (let i = -1; i <= 1; i++) {
    const counter = Buffer.alloc(8);
    counter.writeUInt32BE(0, 0);
    counter.writeUInt32BE(time + i, 4);
    const hmac = crypto.createHmac("sha1", key).update(counter).digest();
    const offset = hmac[hmac.length - 1] & 0xf;
    const otp = ((hmac.readUInt32BE(offset) & 0x7fffffff) % 1000000).toString().padStart(6, "0");
    if (otp === code) return true;
  }
  return false;
}

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** Secret TOTP in Base32 (RFC 4648, senza padding): è il formato che le app di autenticazione leggono dall'URI otpauth. */
function generateSecret(): string {
  const raw = require("crypto").randomBytes(20);
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of raw) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(input: string): Buffer {
  const clean = String(input || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) continue;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function newRecoveryCodes(count = 10): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    codes.push(randomToken(4).toUpperCase().slice(0, 10));
  }
  return codes;
}

/** Verifica un codice di recupero e lo rimuove se valido. */
export async function verifyAndConsumeRecoveryCode(userId: string, code: string): Promise<boolean> {
  const record = await getMfaRecord(userId);
  const codes = record?.recoveryCodes || [];
  const wanted = String(code || "").trim().toUpperCase();
  const idx = codes.findIndex((c) => String(c).trim().toUpperCase() === wanted);
  if (idx === -1) return false;
  codes.splice(idx, 1);
  await saveMfaRecord(userId, { recoveryCodes: codes });
  return true;
}

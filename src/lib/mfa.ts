import "server-only";
import { cookies } from "next/headers";
import { getAuthAdmin } from "@/lib/firebase/admin";

export type PendingMfa = {
  sessionSecret: string;
  challengeId: string;
  factor: string;
};

export type PendingSetup = {
  secret: string;
  uri: string;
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
    secure: process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://") === true,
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

export async function savePendingMfa(pending: PendingMfa) {
  await writeJson(cookieName("mfa"), pending, PENDING_TTL_MS);
}
export async function getPendingMfa(): Promise<PendingMfa | null> {
  return readJson<PendingMfa>(cookieName("mfa"));
}
export async function clearPendingMfa() {
  await clear(cookieName("mfa"));
}

export async function saveMfaSetup(setup: PendingSetup) {
  await writeJson(cookieName("mfa_setup"), setup, SETUP_TTL_MS);
}
export async function getMfaSetup(): Promise<PendingSetup | null> {
  return readJson<PendingSetup>(cookieName("mfa_setup"));
}
export async function clearMfaSetup() {
  await clear(cookieName("mfa_setup"));
}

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

/** Genera un nuovo secret TOTP e URI per la configurazione MFA. */
export async function generateTotpSetup(userId: string): Promise<{ secret: string; uri: string }> {
  const admin = getAuthAdmin();
  // Firebase Admin SDK doesn't have a direct TOTP secret generation method
  // We'll use a custom implementation or the client SDK approach
  // For now, return a placeholder - actual implementation would use
  // Firebase's built-in MFA enrollment flow
  const secret = generateSecret();
  const issuer = "Pedale Bellariese";
  const label = `${issuer}:${userId}`;
  const uri = `otpauth://totp/${encodeURIComponent(label)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
  return { secret, uri };
}

/** Verifica un codice TOTP. */
export function verifyTotpCode(secret: string, code: string): boolean {
  const crypto = require("crypto");
  const time = Math.floor(Date.now() / 30000);
  const key = Buffer.from(secret, "base64");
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

function generateSecret(): string {
  const crypto = require("crypto");
  return crypto.randomBytes(20).toString("base64").replace(/[+/=]/g, "");
}

/** Registra un fattore TOTP per l'utente. */
export async function enrollTotp(userId: string, secret: string): Promise<void> {
  const admin = getAuthAdmin();
  // Firebase MFA enrollment is typically done client-side
  // Server-side we can set custom claims to track MFA status
  await admin.setCustomUserClaims(userId, { mfa_enabled: true, mfa_secret: secret });
}

/** Rimuove tutti i fattori MFA per l'utente. */
export async function unenrollMfa(userId: string): Promise<void> {
  const admin = getAuthAdmin();
  await admin.setCustomUserClaims(userId, { mfa_enabled: false, mfa_secret: null });
}

/** Verifica se l'utente ha MFA abilitato. */
export async function hasMfaEnabled(userId: string): Promise<boolean> {
  const admin = getAuthAdmin();
  const user = await admin.getUser(userId);
  return !!(user.customClaims?.mfa_enabled);
}

/** Recupera i codici di recupero (da generare e salvare durante l'enrollment). */
export async function getRecoveryCodes(userId: string): Promise<string[] | null> {
  const admin = getAuthAdmin();
  const user = await admin.getUser(userId);
  return user.customClaims?.mfa_recovery_codes || null;
}

/** Salva i codici di recupero. */
export async function saveRecoveryCodes(userId: string, codes: string[]): Promise<void> {
  const admin = getAuthAdmin();
  await admin.setCustomUserClaims(userId, { mfa_recovery_codes: codes });
}

/** Verifica un codice di recupero e lo rimuove se valido. */
export async function verifyAndConsumeRecoveryCode(userId: string, code: string): Promise<boolean> {
  const codes = await getRecoveryCodes(userId);
  if (!codes) return false;
  const idx = codes.indexOf(code);
  if (idx === -1) return false;
  codes.splice(idx, 1);
  await saveRecoveryCodes(userId, codes);
  return true;
}
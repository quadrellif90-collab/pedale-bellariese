import "server-only";
import { cookies } from "next/headers";
import { getProjectId, sessionAccount } from "./appwrite/server";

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

function projectSuffix(): string {
  return (getProjectId() || "pedale").replace(/[^a-zA-Z0-9_-]/g, "");
}

function cookieName(kind: string): string {
  return `pb_${kind}_${projectSuffix()}`;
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

/** Sceglie il fattore MFA disponibile per il challenge di login. */
export async function resolveMfaFactor(secret: string): Promise<string> {
  const factors = await sessionAccount(secret).listMFAFactors();
  if (factors.totp) return "totp";
  if (factors.email) return "email";
  if (factors.recoveryCode) return "recoveryCode";
  return "";
}

export async function startMfaChallengeFor(secret: string): Promise<{ challengeId: string; factor: string }> {
  const factor = await resolveMfaFactor(secret);
  if (!factor) throw new Error("Nessun fattore MFA disponibile per questo account.");
  const challenge = await sessionAccount(secret).createMFAChallenge({ factor: factor as any });
  return { challengeId: challenge.$id, factor };
}


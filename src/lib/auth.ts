import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  getSessionUser as firebaseGetSessionUser,
  hasPermission as firebaseHasPermission,
  isStaff as firebaseIsStaff,
  requirePermission as firebaseRequirePermission,
  requireStaffPage as firebaseRequireStaffPage,
  requireMemberPage as firebaseRequireMemberPage,
  loginWithPassword as firebaseLoginWithPassword,
  registerWithPassword as firebaseRegisterWithPassword,
  resetPassword as firebaseResetPassword,
  verifyAccountToken as firebaseVerifyAccountToken,
  createOperatorAccount as firebaseCreateOperatorAccount,
  logOutCurrent as firebaseLogOutCurrent,
  getSessionCookie,
  verifySessionCookie,
  type SessionUser,
} from "@/lib/firebase/auth";
import { ALL_PERMISSION_KEYS, type PermissionKey } from "./permissions";
import { getBaseUrl, normalizeEmail, randomToken } from "./utils";
import { DEFAULT_MEMBER_PREFS } from "./defaults";

export type { SessionUser, PermissionKey };
export { ALL_PERMISSION_KEYS };

export function sessionCookieName(): string {
  return "fb_session";
}

export async function getSessionSecret(): Promise<string | null> {
  return getSessionCookie();
}

export async function setSessionCookie(secret: string, expire?: string) {
  const store = await cookies();
  let maxAge = 30 * 24 * 60 * 60;
  if (expire) {
    const d = new Date(expire);
    if (!Number.isNaN(d.getTime())) maxAge = Math.floor((d.getTime() - Date.now()) / 1000);
  }
  store.set(sessionCookieName(), secret, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" || process.env.APP_URL?.startsWith("https://") === true,
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.set(sessionCookieName(), "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const secret = await getSessionSecret();
  if (!secret) return null;
  const decoded = await verifySessionCookie(secret);
  if (!decoded) return null;
  return firebaseGetSessionUser();
}

export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  return firebaseGetSessionUser();
});

export function hasPermission(session: SessionUser | null, permission: PermissionKey | string): boolean {
  return firebaseHasPermission(session, permission);
}

export function isStaff(session: SessionUser | null): boolean {
  return firebaseIsStaff(session);
}

export async function requirePermission(permission: PermissionKey | string): Promise<SessionUser> {
  return firebaseRequirePermission(permission);
}

export async function requireStaffPage(permission?: PermissionKey | string): Promise<SessionUser> {
  return firebaseRequireStaffPage(permission);
}

export async function requireMemberPage(): Promise<SessionUser & { memberId: string }> {
  return firebaseRequireMemberPage();
}

export type LoginResult = { mfaRequired: false; user: any; staff: boolean } | { mfaRequired: true; idToken: string; uid: string };

export async function loginWithPassword(email: string, password: string): Promise<LoginResult> {
  return firebaseLoginWithPassword(email, password);
}

/** Token di verifica/reset senza stato, usato nei link delle email. */
export async function createAccountToken(userId: string, days = 7): Promise<string> {
  const mod = await import("@/lib/firebase/auth");
  return mod.createAccountToken(userId, days);
}

export async function verifyAccountToken(userId: string, token: string): Promise<boolean> {
  return firebaseVerifyAccountToken(userId, token);
}

export async function registerAthlete(input: {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  phone?: string;
  fiscalCode?: string;
  birthDate?: string;
}) {
  const displayName = `${input.firstName} ${input.lastName}`.trim();
  return firebaseRegisterWithPassword({
    email: normalizeEmail(input.email),
    password: input.password,
    displayName,
    phone: input.phone,
    fiscalCode: input.fiscalCode,
    birthDate: input.birthDate,
  });
}

export async function getRolePermissionsMap(): Promise<Record<string, string[]>> {
  const { getAdminDb } = await import("@/lib/firebase/admin");
  const db = getAdminDb();
  const snap = await db.collection("role_permissions").get();
  const map: Record<string, string[]> = {};
  for (const doc of snap.docs) {
    const data = doc.data();
    if (!data.roleId || !data.permission) continue;
    if (!map[data.roleId]) map[data.roleId] = [];
    map[data.roleId].push(data.permission);
  }
  return map;
}

export async function createOperatorAccount(input: { name: string; email: string; roleId: string }) {
  return firebaseCreateOperatorAccount(input);
}

export function adminPermissionKeys(): string[] {
  return [...ALL_PERMISSION_KEYS];
}

export async function logOutCurrent() {
  return firebaseLogOutCurrent();
}

export async function getLinkedMember(userId: string): Promise<{ id: string } | null> {
  const { getAdminDb } = await import("@/lib/firebase/admin");
  const db = getAdminDb();
  const snap = await db.collection("members").where("userId", "==", userId).limit(1).get();
  if (snap.empty) return null;
  return { id: snap.docs[0].id };
}
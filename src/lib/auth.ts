import { cache } from "react";
import { redirect } from "next/navigation";
import {
  getSessionUser as supabaseGetSessionUser,
  hasPermission as supabaseHasPermission,
  isStaff as supabaseIsStaff,
  requirePermission as supabaseRequirePermission,
  requireStaffPage as supabaseRequireStaffPage,
  requireMemberPage as supabaseRequireMemberPage,
  loginWithPassword as supabaseLoginWithPassword,
  registerWithPassword as supabaseRegisterWithPassword,
  resetPassword as supabaseResetPassword,
  verifyAccountToken as supabaseVerifyAccountToken,
  createOperatorAccount as supabaseCreateOperatorAccount,
  logOutCurrent as supabaseLogOutCurrent,
  type SessionUser,
} from "@/lib/data/auth";
import { ALL_PERMISSION_KEYS, type PermissionKey } from "./permissions";
import { getBaseUrl, normalizeEmail, randomToken } from "./utils";
import { DEFAULT_MEMBER_PREFS } from "./defaults";

export type { SessionUser, PermissionKey };
export { ALL_PERMISSION_KEYS };

export function sessionCookieName(): string {
  return "fb_session";
}

export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  return supabaseGetSessionUser();
});

export function hasPermission(session: SessionUser | null, permission: PermissionKey | string): boolean {
  return supabaseHasPermission(session, permission);
}

export function isStaff(session: SessionUser | null): boolean {
  return supabaseIsStaff(session);
}

export async function requirePermission(permission: PermissionKey | string): Promise<SessionUser> {
  return supabaseRequirePermission(permission);
}

export async function requireStaffPage(permission?: PermissionKey | string): Promise<SessionUser> {
  return supabaseRequireStaffPage(permission);
}

export async function requireMemberPage(): Promise<SessionUser & { memberId: string }> {
  return supabaseRequireMemberPage();
}

export type LoginResult = { mfaRequired: false; user: any; staff: boolean } | { mfaRequired: true; idToken: string; uid: string };

export async function loginWithPassword(email: string, password: string): Promise<LoginResult> {
  return supabaseLoginWithPassword(email, password);
}

/** Token di verifica/reset senza stato, usato nei link delle email. */
export async function createAccountToken(userId: string, days = 7): Promise<string> {
  const mod = await import("@/lib/data/auth");
  return mod.createAccountToken(userId, days);
}

export async function verifyAccountToken(userId: string, token: string): Promise<boolean> {
  return supabaseVerifyAccountToken(userId, token);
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
  return supabaseRegisterWithPassword({
    email: normalizeEmail(input.email),
    password: input.password,
    displayName,
    phone: input.phone,
    fiscalCode: input.fiscalCode,
    birthDate: input.birthDate,
  });
}

export async function getRolePermissionsMap(): Promise<Record<string, string[]>> {
  const { listDocs, COLLECTIONS } = await import("@/lib/data/db");
  const rows = await listDocs<any>(COLLECTIONS.rolePermissions).catch(() => []);
  const map: Record<string, string[]> = {};
  for (const data of rows) {
    if (!data.roleId || !data.permission) continue;
    if (!map[data.roleId]) map[data.roleId] = [];
    map[data.roleId].push(data.permission);
  }
  return map;
}

export async function createOperatorAccount(input: { name: string; email: string; roleId: string }) {
  return supabaseCreateOperatorAccount(input);
}

export function adminPermissionKeys(): string[] {
  return [...ALL_PERMISSION_KEYS];
}

export async function logOutCurrent() {
  return supabaseLogOutCurrent();
}

export async function getLinkedMember(userId: string): Promise<{ id: string } | null> {
  const { listDocs, COLLECTIONS, where } = await import("@/lib/data/db");
  const rows = await listDocs<any>(COLLECTIONS.members, [where("userId", "==", userId)], null, 1).catch(() => []);
  return rows[0] ? { id: rows[0].id } : null;
}
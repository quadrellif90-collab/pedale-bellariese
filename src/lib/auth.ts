import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ID, Query } from "node-appwrite";
import {
  adminAccount,
  adminTables,
  adminUsers,
  countRows,
  createRow,
  getProjectId,
  getRowSafe,
  isAppwriteConfigured,
  listAllRows,
  listRows,
  sessionAccount,
  updateRow,
  type AppRow,
} from "./appwrite/server";
import { ensureAppReady } from "./appwrite/bootstrap";
import { ALL_PERMISSION_KEYS, type PermissionKey } from "./permissions";
import { getBaseUrl, normalizeEmail, randomToken } from "./utils";
import { DEFAULT_MEMBER_PREFS } from "./defaults";

export type SessionUser = {
  user: any;
  member: AppRow | null;
  roles: string[];
  permissions: Set<string>;
  isAdmin: boolean;
};

export function sessionCookieName(): string {
  return `a_session_${getProjectId() || "pedale"}`;
}

export async function getSessionSecret(): Promise<string | null> {
  try {
    const store = await cookies();
    return store.get(sessionCookieName())?.value || null;
  } catch {
    return null;
  }
}

export async function setSessionCookie(secret: string, expire?: string) {
  const store = await cookies();
  let expires: Date | undefined;
  if (expire) {
    const d = new Date(expire);
    if (!Number.isNaN(d.getTime())) expires = d;
  }
  store.set(sessionCookieName(), secret, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" || process.env.APP_URL?.startsWith("https://") === true,
    sameSite: "lax",
    path: "/",
    expires: expires || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  });
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.set(sessionCookieName(), "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });
}

export async function getCurrentUser(): Promise<any | null> {
  if (!isAppwriteConfigured()) return null;
  const secret = await getSessionSecret();
  if (!secret) return null;
  try {
    return await sessionAccount(secret).get();
  } catch {
    return null;
  }
}

export async function loadPermissions(userId: string): Promise<{ roles: string[]; permissions: Set<string> }> {
  const permissions = new Set<string>();
  const roles: string[] = [];
  try {
    const userRoles = await listRows("user_roles", [inQuery("user_id", [userId])], 20);
    for (const row of userRoles) {
      if (row.role_id) roles.push(row.role_id);
    }
    if (roles.length === 0) return { roles, permissions };
    const rolePerms = await listAllRows("role_permissions", [inQuery("role_id", roles)], 500);
    for (const row of rolePerms) {
      if (row.permission) permissions.add(row.permission);
    }
  } catch (error) {
    console.error("[auth] loadPermissions:", error);
  }
  return { roles, permissions };
}

function inQuery(field: string, values: string[]): string {
  return Query.equal(field, values);
}

async function syncBootstrapAdmin(user: any): Promise<void> {
  const bootstrapEmail = normalizeEmail(process.env.BOOTSTRAP_ADMIN_EMAIL);
  if (!bootstrapEmail || normalizeEmail(user?.email) !== bootstrapEmail) return;
  if (!user?.emailVerification) return;
  try {
    const existingAdmins = await listRows("user_roles", [inQuery("role_id", ["admin"])], 1);
    if (existingAdmins.length > 0) return;
    await createRow("user_roles", {
      user_id: user.$id,
      role_id: "admin",
      user_email: user.email || "",
      user_name: user.name || "",
      created_at: new Date().toISOString(),
    });
    const members = await listRows("members", [inQuery("user_id", [user.$id])], 1);
    if (members[0]) {
      await updateRow("members", members[0].$id, {
        status: "attivo",
        joined_on: members[0].joined_on || new Date().toISOString().slice(0, 10),
        updated_at: new Date().toISOString(),
      }).catch(() => undefined);
    }
  } catch (error) {
    console.warn("[auth] syncBootstrapAdmin:", error);
  }
}

export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const user = await getCurrentUser();
  if (!user) return null;
  await ensureAppReady().catch(() => undefined);
  await syncBootstrapAdmin(user);
  let member: AppRow | null = null;
  try {
    const members = await listRows("members", [inQuery("user_id", [user.$id])], 1);
    member = members[0] || null;
  } catch {
    member = null;
  }
  const { roles, permissions } = await loadPermissions(user.$id);
  const isAdmin = roles.includes("admin");
  if (isAdmin) permissions.add("admin.access");
  return { user, member, roles, permissions, isAdmin };
});

export function hasPermission(session: SessionUser | null, permission: PermissionKey | string): boolean {
  if (!session) return false;
  if (session.isAdmin) return true;
  return session.permissions.has(permission);
}

export function isStaff(session: SessionUser | null): boolean {
  if (!session) return false;
  return session.isAdmin || session.permissions.has("admin.access");
}

export async function requirePermission(permission: PermissionKey | string): Promise<SessionUser> {
  const session = await getSessionUser();
  if (!session) throw new Error("Devi effettuare l'accesso.");
  if (!hasPermission(session, permission)) throw new Error("Non hai i permessi per questa operazione.");
  return session;
}

export async function requireStaffPage(permission?: PermissionKey | string): Promise<SessionUser> {
  const session = await getSessionUser();
  if (!session) redirect("/login?next=/gestione");
  if (!isStaff(session)) redirect("/area");
  if (permission && !hasPermission(session, permission)) redirect("/gestione?errore=accesso-negato");
  return session;
}

export async function requireMemberPage(): Promise<SessionUser & { member: AppRow }> {
  const session = await getSessionUser();
  if (!session) redirect("/login?next=/area");
  if (!session.member) {
    if (isStaff(session)) redirect("/gestione");
    redirect("/area?errore=scheda-mancante");
  }
  return session as SessionUser & { member: AppRow };
}

export type LoginResult =
  | { mfaRequired: false; session: any; user: any; staff: boolean }
  | { mfaRequired: true; pendingSecret: string };

export async function loginWithPassword(email: string, password: string): Promise<LoginResult> {
  const session = await adminAccount().createEmailPasswordSession({ email: normalizeEmail(email), password });
  const account = sessionAccount(session.secret);
  let user: any = null;
  try {
    user = await account.get();
  } catch (error: any) {
    if (error?.type === "user_more_factors_required" || /more factors required/i.test(String(error?.message || ""))) {
      return { mfaRequired: true, pendingSecret: session.secret };
    }
    throw error;
  }
  await setSessionCookie(session.secret, session.expire);
  let staff = false;
  try {
    const rows = await listRows("user_roles", [inQuery("user_id", [user.$id])], 5);
    staff = rows.some((r) => r.role_id === "admin") || rows.length > 0;
  } catch {
    staff = false;
  }
  return { mfaRequired: false, session, user, staff };
}

export async function sendVerificationEmail(secret: string): Promise<void> {
  const base = await getBaseUrl();
  await sessionAccount(secret).createVerification({ url: `${base}/verifica-email` });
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
  const email = normalizeEmail(input.email);
  const userId = ID.unique();
  const name = `${input.firstName} ${input.lastName}`.trim();
  const users = adminUsers();
  await users.create({ userId, email, password: input.password, name });
  const session = await adminAccount().createEmailPasswordSession({ email, password: input.password });
  await setSessionCookie(session.secret, session.expire);
  let member: AppRow | null = null;
  try {
    // Se la segreteria ha giÃ  importato o creato la scheda con la stessa email, la colleghiamo all'account.
    const existing = await listRows("members", [Query.equal("email", [email])], 5);
    const free = existing.find((m) => !m.user_id || m.user_id === userId);
    if (free) {
      member = await updateRow("members", free.$id, {
        user_id: userId,
        prefs: free.prefs || JSON.stringify(DEFAULT_MEMBER_PREFS),
        updated_at: new Date().toISOString(),
      });
    }
  } catch (error) {
    console.warn("[auth] ricerca scheda esistente:", error);
  }
  if (!member) {
    try {
      member = await createRow("members", {
        user_id: userId,
        status: "in_attesa",
        first_name: input.firstName.trim(),
        last_name: input.lastName.trim(),
        email,
        phone: input.phone || "",
        fiscal_code: (input.fiscalCode || "").toUpperCase(),
        birth_date: input.birthDate || "",
        prefs: JSON.stringify(DEFAULT_MEMBER_PREFS),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    } catch (error) {
      console.error("[auth] creazione scheda socio:", error);
    }
  }
  await sendVerificationEmail(session.secret).catch((error) => {
    console.warn("[auth] invio verifica email:", error?.message || error);
  });
  return { userId, member };
}

export async function getRolePermissionsMap(): Promise<Record<string, string[]>> {
  const map: Record<string, string[]> = {};
  const rows = await listAllRows("role_permissions", [], 1000).catch(() => []);
  for (const row of rows) {
    if (!row.role_id || !row.permission) continue;
    if (!map[row.role_id]) map[row.role_id] = [];
    map[row.role_id].push(row.permission);
  }
  return map;
}

export async function createOperatorAccount(input: { name: string; email: string; roleId: string }) {
  const email = normalizeEmail(input.email);
  const userId = ID.unique();
  const tempPassword = `Pb-${randomToken(8)}!Aa1`;
  await adminUsers().create({ userId, email, password: tempPassword, name: input.name });
  let emailSent = true;
  try {
    const base = await getBaseUrl();
    await adminAccount().createRecovery({ email, url: `${base}/reimposta-password` });
  } catch (error) {
    emailSent = false;
    console.warn("[auth] invito operatore:", error);
  }
  const row = await createRow("user_roles", {
    user_id: userId,
    role_id: input.roleId,
    user_email: email,
    user_name: input.name,
    created_at: new Date().toISOString(),
  });
  return { row, userId, emailSent };
}

export function adminPermissionKeys(): string[] {
  return [...ALL_PERMISSION_KEYS];
}

export async function logOutCurrent() {
  const secret = await getSessionSecret();
  if (secret) {
    try {
      await sessionAccount(secret).deleteSession({ sessionId: "current" });
    } catch {
      // sessione giÃ  scaduta
    }
  }
  await clearSessionCookie();
}

export async function getLinkedMember(userId: string): Promise<AppRow | null> {
  try {
    const rows = await listRows("members", [Query.equal("user_id", [userId])], 1);
    return rows[0] || null;
  } catch {
    return null;
  }
}


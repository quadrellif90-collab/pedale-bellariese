import "server-only";
import { cookies } from "next/headers";
import { getAdminAuth, getAdminDb, FieldValue } from "./admin";
import { identitySignIn } from "./rest";
import { COLLECTIONS, getSetting, listDocs, setSetting, where } from "./firestore";
import { addDays, generateSystemSecret, hmacToken, normalizeEmail, todayInRome, verifyHmacToken } from "@/lib/utils";
import { DEFAULT_BOOTSTRAP_ADMIN_EMAIL } from "@/lib/project-defaults";
import { getMfaRecord } from "../mfa";
import type { DecodedIdToken } from "firebase-admin/auth";
import { SESSION_COOKIE_EXPIRES_IN_MS, SESSION_COOKIE_MAX_AGE_SECONDS } from "./session-config";

const SESSION_COOKIE_NAME = "fb_session";

export async function createSessionCookie(idToken: string, expiresIn = SESSION_COOKIE_EXPIRES_IN_MS): Promise<string> {
  const auth = getAdminAuth();
  return auth.createSessionCookie(idToken, { expiresIn });
}

export async function verifySessionCookie(sessionCookie: string): Promise<DecodedIdToken | null> {
  try {
    const auth = getAdminAuth();
    return await auth.verifySessionCookie(sessionCookie, true);
  } catch {
    return null;
  }
}

export async function getSessionCookie(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE_NAME)?.value || null;
}

export async function setSessionCookieCookie(token: string, maxAge = SESSION_COOKIE_MAX_AGE_SECONDS): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function getCurrentUser(): Promise<DecodedIdToken | null> {
  const session = await getSessionCookie();
  if (!session) return null;
  return verifySessionCookie(session);
}

export interface SessionUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
  roles: string[];
  permissions: string[];
  isAdmin: boolean;
  photoURL: string | null;
  user: {
    uid: string;
    email: string | null;
    displayName: string | null;
    emailVerified: boolean;
    photoURL: string | null;
  };
  member?: any;
  memberId?: string;
}

const ROLE_PERMISSIONS: Record<string, string[]> = {
  admin: ["*"],
  segreteria: ["members.read", "members.write", "certificates.verify", "memberships.manage", "payments.manage", "import.manage", "audit.read", "admin.access"],
  vestiario: ["members.read", "clothing.manage", "payments.manage", "admin.access"],
  eventi: ["members.read", "events.manage", "payments.manage", "admin.access"],
  comunicazioni: ["members.read", "communications.send", "mailing.manage", "content.manage", "admin.access"],
  atleta: [],
};

/** Ruoli dell'utente: un documento `user_roles` per assegnazione (`userId`, `roleId`). */
export async function loadUserRoles(uid: string): Promise<string[]> {
  try {
    const rows = await listDocs(COLLECTIONS.userRoles, [where("userId", "==", uid)], null, 20);
    return rows.map((r) => String(r.roleId || "")).filter(Boolean);
  } catch {
    return [];
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const decoded = await getCurrentUser();
  if (!decoded) return null;

  const [roles, member] = await Promise.all([
    loadUserRoles(decoded.uid),
    (async () => {
      try {
        const snap = await getAdminDb().collection(COLLECTIONS.members).where("userId", "==", decoded.uid).limit(1).get();
        if (snap.empty) return undefined;
        const doc = snap.docs[0];
        return { id: doc.id, ...doc.data() };
      } catch {
        return undefined;
      }
    })(),
  ]);
  const permissions = new Set<string>();
  // Fonte unica: se per un ruolo esistono permessi salvati in Gestione → Utenti
  // e ruoli, valgono solo quelli (la revoca e efficace). I preset sono il
  // fallback per i ruoli mai seminati/salvati.
  let savedByRole = new Map<string, string[]>();
  if (roles.length) {
    try {
      const saved = await listDocs(COLLECTIONS.rolePermissions, [where("roleId", "in", roles)], null, 500);
      for (const row of saved) {
        if (!row.roleId || !row.permission) continue;
        const list = savedByRole.get(String(row.roleId)) || [];
        list.push(String(row.permission));
        savedByRole.set(String(row.roleId), list);
      }
    } catch {
      savedByRole = new Map();
    }
  }
  for (const role of roles) {
    const perms = savedByRole.get(role) ?? ROLE_PERMISSIONS[role] ?? [];
    for (const p of perms) permissions.add(p);
  }
  const isAdmin = roles.includes("admin");
  if (isAdmin) permissions.add("admin.access");

  return {
    uid: decoded.uid,
    email: decoded.email || null,
    displayName: decoded.name || null,
    emailVerified: decoded.email_verified || false,
    roles,
    member,
    memberId: member?.id,
    permissions: Array.from(permissions),
    isAdmin,
    photoURL: decoded.picture || null,
    user: {
      uid: decoded.uid,
      email: decoded.email || null,
      displayName: decoded.name || null,
      emailVerified: decoded.email_verified || false,
      photoURL: decoded.picture || null,
    },
  };
}

export function hasPermission(session: SessionUser | null, permission: string): boolean {
  if (!session) return false;
  if (session.isAdmin) return true;
  return session.permissions.includes(permission) || session.permissions.includes("*");
}

export function isStaff(session: SessionUser | null): boolean {
  if (!session) return false;
  return session.isAdmin || session.permissions.includes("admin.access");
}

export async function requirePermission(permission: string): Promise<SessionUser> {
  const session = await getSessionUser();
  if (!session) throw new Error("Devi effettuare l'accesso.");
  if (!hasPermission(session, permission)) throw new Error("Non hai i permessi per questa operazione.");
  return session;
}

export async function requireStaffPage(permission?: string): Promise<SessionUser> {
  const session = await getSessionUser();
  if (!session) throw new Error("REDIRECT:/login?next=/gestione");
  if (!isStaff(session)) throw new Error("REDIRECT:/area");
  if (permission && !hasPermission(session, permission)) throw new Error("REDIRECT:/gestione?errore=accesso-negato");
  return session;
}

export async function requireMemberPage(): Promise<SessionUser & { memberId: string }> {
  const session = await getSessionUser();
  if (!session) throw new Error("REDIRECT:/login?next=/area");
  const db = getAdminDb();
  const memberSnap = await db.collection(COLLECTIONS.members).where("userId", "==", session.uid).limit(1).get();
  if (memberSnap.empty) {
    if (isStaff(session)) throw new Error("REDIRECT:/gestione");
    throw new Error("REDIRECT:/area?errore=scheda-mancante");
  }
  const memberDoc = memberSnap.docs[0];
  const memberData = memberDoc.data();
  return {
    ...session,
    memberId: memberDoc.id,
    member: {
      id: memberDoc.id,
      userId: session.uid,
      ...memberData,
    },
  };
}

/* ------------------------------- Utenti Firestore ------------------------------ */

export type UserDocInput = {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  emailVerified: boolean;
};

async function ensureUserDoc(input: UserDocInput): Promise<void> {
  const db = getAdminDb();
  const ref = db.collection("users").doc(input.uid);
  const payload = {
    email: input.email || "",
    displayName: input.displayName || "",
    photoURL: input.photoURL || "",
    emailVerified: Boolean(input.emailVerified),
    updatedAt: FieldValue.serverTimestamp(),
  };
  const snap = await ref.get();
  if (!snap.exists) {
    await ref.set({ ...payload, createdAt: FieldValue.serverTimestamp() });
  } else {
    await ref.update(payload);
  }
}

/** Assegna il ruolo Amministratore una sola volta all'email di bootstrap, se non esistono ancora admin.
 *  Non serve l'email verificata: senza SendGrid il link di verifica non arriverebbe e il club resterebbe
 *  chiuso fuori da /gestione. La regola resta a colpo singolo: appena esiste un admin non si riassegna più. */
async function maybeAssignBootstrapAdmin(uid: string, email: string, displayName: string): Promise<void> {
  const bootstrapEmail = normalizeEmail(process.env.BOOTSTRAP_ADMIN_EMAIL || DEFAULT_BOOTSTRAP_ADMIN_EMAIL);
  if (!bootstrapEmail || bootstrapEmail !== normalizeEmail(email)) return;
  const admins = await listDocs(COLLECTIONS.userRoles, [where("roleId", "==", "admin")], null, 5);
  if (admins.length) return;
  await getAdminDb().collection(COLLECTIONS.userRoles).doc(uid).set({
    userId: uid,
    roleId: "admin",
    userEmail: email,
    userName: displayName || email,
    createdAt: new Date().toISOString(),
  }, { merge: true });
  await setCustomClaims(uid, ["admin"]);
}

async function createMemberFromAuth(uid: string, email: string, data: {
  displayName: string;
  phone?: string;
  fiscalCode?: string;
  birthDate?: string;
}): Promise<string> {
  const db = getAdminDb();
  const existing = await db.collection(COLLECTIONS.members).where("email", "==", normalizeEmail(email)).limit(1).get();
  if (!existing.empty) {
    const doc = existing.docs[0];
    await doc.ref.update({ userId: uid, updatedAt: FieldValue.serverTimestamp() });
    return doc.id;
  }
  const memberRef = db.collection(COLLECTIONS.members).doc();
  await memberRef.set({
    userId: uid,
    status: "in_attesa",
    firstName: (data.displayName || "").split(" ")[0] || "",
    lastName: (data.displayName || "").split(" ").slice(1).join(" ") || "",
    email: normalizeEmail(email),
    phone: data.phone || "",
    fiscalCode: (data.fiscalCode || "").toUpperCase(),
    birthDate: data.birthDate || "",
    prefs: JSON.stringify({
      email_service: true,
      email_marketing: false,
      telegram: false,
      push: false,
      inapp: true,
    }),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  return memberRef.id;
}

/* ---------------------------------- Accesso ----------------------------------- */

export type LoginResult =
  | { mfaRequired: false; user: { uid: string; email: string; displayName: string; emailVerified: boolean }; staff: boolean }
  | { mfaRequired: true; idToken: string; uid: string };

/** Accesso con email e password via Identity Toolkit (server-side), poi session cookie. */
export async function loginWithPassword(email: string, password: string): Promise<LoginResult> {
  const res = await identitySignIn(normalizeEmail(email), password);
  if (!res.idToken || !res.localId) throw new Error("Email o password non corretti.");
  const auth = getAdminAuth();
  const record = await auth.getUser(res.localId).catch(() => null);
  const displayName = record?.displayName || res.displayName || "";
  await ensureUserDoc({
    uid: res.localId,
    email: record?.email || res.email || normalizeEmail(email),
    displayName,
    photoURL: record?.photoURL || "",
    emailVerified: Boolean(record?.emailVerified),
  });
  await maybeAssignBootstrapAdmin(res.localId, record?.email || res.email || email, displayName);
  const mfa = await getMfaRecord(res.localId);
  if (mfa?.enabled && mfa.secret) {
    return { mfaRequired: true, idToken: res.idToken, uid: res.localId };
  }
  const sessionCookie = await createSessionCookie(res.idToken);
  await setSessionCookieCookie(sessionCookie);
  const roles = await loadUserRoles(res.localId);
  return {
    mfaRequired: false,
    user: {
      uid: res.localId,
      email: record?.email || res.email || normalizeEmail(email),
      displayName,
      emailVerified: Boolean(record?.emailVerified),
    },
    staff: roles.length > 0,
  };
}

export async function registerWithPassword(data: {
  email: string;
  password: string;
  displayName: string;
  phone?: string;
  fiscalCode?: string;
  birthDate?: string;
}): Promise<{ user: { uid: string; email: string; displayName: string; emailVerified: boolean }; memberId: string; staff: boolean }> {
  const email = normalizeEmail(data.email);
  const auth = getAdminAuth();
  const created = await auth.createUser({
    email,
    password: data.password,
    displayName: data.displayName || "",
    emailVerified: false,
  });
  await ensureUserDoc({
    uid: created.uid,
    email,
    displayName: data.displayName || "",
    photoURL: "",
    emailVerified: false,
  });
  // Il ruolo di bootstrap si assegna già alla registrazione (una sola volta, se non ci sono admin).
  await maybeAssignBootstrapAdmin(created.uid, email, data.displayName || "");
  const memberId = await createMemberFromAuth(created.uid, email, data);
  const roles = await loadUserRoles(created.uid);
  return {
    user: { uid: created.uid, email, displayName: data.displayName || "", emailVerified: false },
    memberId,
    staff: roles.length > 0,
  };
}

/* --------------- Token senza stato per verifica email e reset password -------------- */

/**
 * Token HMAC con scadenza incorporata: `SCADENZA.mac` con `mac = HMAC(userId|scadenza, email_secret)`.
 * Non richiede scritture su Firestore né configurazioni extra su Firebase Console.
 */
async function systemEmailSecret(): Promise<string> {
  const system = await getSetting<any>("system", {});
  if (system?.email_secret) return String(system.email_secret);
  const secret = generateSystemSecret("email");
  await setSetting("system", { ...(system || {}), email_secret: secret });
  return secret;
}

export type AccountTokenPurpose = "verifica-email" | "password";

/** Token monoscopo: un link di verifica non vale per il reset password e viceversa. */
export async function createAccountToken(userId: string, days = 7, purpose: AccountTokenPurpose = "password"): Promise<string> {
  const secret = await systemEmailSecret();
  const expiry = addDays(todayInRome(), days);
  return `${expiry}.${hmacToken(`${purpose}|${userId}|${expiry}`, secret)}`;
}

export async function verifyAccountToken(userId: string, token: string, purpose: AccountTokenPurpose = "password"): Promise<boolean> {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) return false;
  const [expiry, mac] = parts;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiry) || expiry < todayInRome()) return false;
  const secret = await systemEmailSecret();
  return verifyHmacToken(`${purpose}|${userId}|${expiry}`, mac, secret);
}

/** Riverifica la password corrente (re-autenticazione per azioni sensibili). */
export async function verifyCurrentPassword(email: string, password: string): Promise<boolean> {
  if (!email || !password) return false;
  try {
    const res = await identitySignIn(normalizeEmail(email), password);
    return Boolean(res.idToken);
  } catch {
    return false;
  }
}

export async function markEmailVerified(userId: string): Promise<void> {
  await getAdminAuth().updateUser(userId, { emailVerified: true });
  const db = getAdminDb();
  await db.collection("users").doc(userId).set({ emailVerified: true, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
}

export async function resetPassword(userId: string, password: string): Promise<void> {
  const auth = getAdminAuth();
  await auth.updateUser(userId, { password });
  // Il reset chiude le sessioni esistenti: chi aveva accesso con la vecchia
  // password non resta dentro.
  await auth.revokeRefreshTokens(userId).catch(() => undefined);
}

export async function createOperatorAccount(data: { name: string; email: string; roleId: string }): Promise<{ userId: string }> {
  const auth = getAdminAuth();
  const email = normalizeEmail(data.email);
  const user = await auth.createUser({ email, emailVerified: false, displayName: data.name || "" });
  await ensureUserDoc({ uid: user.uid, email, displayName: data.name || "", photoURL: "", emailVerified: false });
  await getAdminDb().collection(COLLECTIONS.userRoles).doc(user.uid).set({
    userId: user.uid,
    roleId: data.roleId,
    userEmail: email,
    userName: data.name || "",
    createdAt: new Date().toISOString(),
  });
  await setCustomClaims(user.uid, [data.roleId]);
  return { userId: user.uid };
}

export async function setCustomClaims(uid: string, roles: string[]): Promise<void> {
  const auth = getAdminAuth();
  const permissions = new Set<string>();
  for (const role of roles) {
    for (const p of ROLE_PERMISSIONS[role] || []) permissions.add(p);
  }
  if (roles.includes("admin")) permissions.add("admin.access");
  await auth.setCustomUserClaims(uid, { roles, permissions: Array.from(permissions) });
}

export async function logOutCurrent(): Promise<void> {
  const session = await getSessionCookie();
  if (session) {
    try {
      const decoded = await verifySessionCookie(session);
      if (decoded) await getAdminAuth().revokeRefreshTokens(decoded.uid);
    } catch {}
  }
  await clearSessionCookie();
}

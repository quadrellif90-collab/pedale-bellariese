import "server-only";
import { cookies } from "next/headers";
import { getAdminAuth, getAdminDb, FieldValue } from "./admin";
import { identitySignIn } from "./rest";
import { COLLECTIONS, getSetting, listDocs, setSetting, where } from "./firestore";
import { addDays, generateSystemSecret, hmacToken, normalizeEmail, todayInRome, verifyHmacToken } from "@/lib/utils";
import { DEFAULT_BOOTSTRAP_ADMIN_EMAIL } from "@/lib/project-defaults";
import {
  PERMISSIONS_UNAVAILABLE_CODE,
  PERMISSIONS_UNAVAILABLE_ERROR,
  defaultRolePermissions,
  resolveRolePermissions,
  sessionHasPermission,
  sessionIsStaff,
  withTimeout,
} from "@/lib/role-permissions";
import { getMfaRecord } from "../mfa";
import type { DecodedIdToken } from "firebase-admin/auth";
import { SESSION_COOKIE_EXPIRES_IN_MS, SESSION_COOKIE_MAX_AGE_SECONDS } from "./session-config";
import {
  checkOperatorInvite,
  signOperatorInviteToken,
  type OperatorInviteCheck,
  type OperatorInviteTokenData,
} from "@/lib/operator-invites";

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
  /** Messaggio controllato quando i permessi non sono verificabili (fail-closed). */
  permissionsError?: string;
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

const PERMISSIONS_READ_TIMEOUT_MS = 5000;

type UserRolesLoadResult = { ok: true; roles: string[] } | { ok: false };

type RolePermissionsConfigResult =
  | { ok: true; roleDefinitions: any[]; rolePermissionRows: any[] }
  | { ok: false };

function logPermissionReadError(what: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  console.warn(`[auth] ${what}:`, message);
}

/** Ruoli dell'utente: un documento `user_roles` per assegnazione (`userId`, `roleId`). */
async function loadUserRolesDetailed(uid: string): Promise<UserRolesLoadResult> {
  try {
    const rows = await withTimeout(
      listDocs(COLLECTIONS.userRoles, [where("userId", "==", uid)], null, 20),
      PERMISSIONS_READ_TIMEOUT_MS,
      "timeout lettura ruoli utente",
    );
    const roles = new Set<string>();
    for (const row of rows) {
      const roleId = String(row.roleId || "").trim();
      if (roleId) roles.add(roleId);
    }
    return { ok: true, roles: Array.from(roles) };
  } catch (error) {
    logPermissionReadError("lettura ruoli utente non riuscita", error);
    return { ok: false };
  }
}

export async function loadUserRoles(uid: string): Promise<string[]> {
  const loaded = await loadUserRolesDetailed(uid);
  return loaded.ok ? loaded.roles : [];
}

/** Legge le definizioni dei ruoli e le righe role_permissions dell'utente, con timeout. */
async function loadRolePermissionsConfig(roles: string[]): Promise<RolePermissionsConfigResult> {
  try {
    const uniqueRoles = Array.from(new Set(roles.filter(Boolean)));
    const chunks: string[][] = [];
    for (let index = 0; index < uniqueRoles.length; index += 10) {
      chunks.push(uniqueRoles.slice(index, index + 10));
    }
    const [roleDefinitions, ...permissionChunks] = await Promise.all([
      withTimeout(
        listDocs(COLLECTIONS.roles, [], null, 1),
        PERMISSIONS_READ_TIMEOUT_MS,
        "timeout lettura definizioni ruoli",
      ),
      ...chunks.map((chunk) =>
        withTimeout(
          listDocs(COLLECTIONS.rolePermissions, [where("roleId", "in", chunk)], null, 500),
          PERMISSIONS_READ_TIMEOUT_MS,
          "timeout lettura permessi ruolo",
        ),
      ),
    ]);
    return {
      ok: true,
      roleDefinitions,
      rolePermissionRows: permissionChunks.flat(),
    };
  } catch (error) {
    logPermissionReadError("lettura configurazione permessi non riuscita", error);
    return { ok: false };
  }
}

/** Il bootstrap dei ruoli è previsto solo quando l'email del primo admin è configurata. */
function roleBootstrapExpected(): boolean {
  return Boolean(String(process.env.BOOTSTRAP_ADMIN_EMAIL || DEFAULT_BOOTSTRAP_ADMIN_EMAIL || "").trim());
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const decoded = await getCurrentUser();
  if (!decoded) return null;

  const [rolesResult, member] = await Promise.all([
    loadUserRolesDetailed(decoded.uid),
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
  const roles = rolesResult.ok ? rolesResult.roles : [];
  let permissions: string[] = [];
  let permissionsError = "";
  if (!rolesResult.ok) {
    permissionsError = PERMISSIONS_UNAVAILABLE_ERROR;
  } else if (roles.length) {
    const config = await loadRolePermissionsConfig(roles);
    const resolution = resolveRolePermissions({
      roles,
      roleDefinitions: config.ok ? config.roleDefinitions : undefined,
      rolePermissionRows: config.ok ? config.rolePermissionRows : undefined,
      bootstrapExpected: roleBootstrapExpected(),
      readError: config.ok ? undefined : "lettura configurazione permessi non riuscita",
    });
    permissions = resolution.permissions;
    if (resolution.error) permissionsError = resolution.error;
  }
  const isAdmin = roles.includes("admin");
  if (!permissionsError && isAdmin) {
    permissions = Array.from(new Set([...permissions, "admin.access"]));
  }

  return {
    uid: decoded.uid,
    email: decoded.email || null,
    displayName: decoded.name || null,
    emailVerified: decoded.email_verified || false,
    roles,
    member,
    memberId: member?.id,
    permissions,
    ...(permissionsError ? { permissionsError } : {}),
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
  return sessionHasPermission(session, permission);
}

export function isStaff(session: SessionUser | null): boolean {
  return sessionIsStaff(session);
}

export async function requirePermission(permission: string): Promise<SessionUser> {
  const session = await getSessionUser();
  if (!session) throw new Error("Devi effettuare l'accesso.");
  if (session.permissionsError) throw new Error(session.permissionsError);
  if (!hasPermission(session, permission)) throw new Error("Non hai i permessi per questa operazione.");
  return session;
}

export async function requireStaffPage(permission?: string): Promise<SessionUser> {
  const session = await getSessionUser();
  if (!session) throw new Error("REDIRECT:/login?next=/gestione");
  if (session.permissionsError) throw new Error(`REDIRECT:/gestione?errore=${PERMISSIONS_UNAVAILABLE_CODE}`);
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
  // SICUREZZA: una scheda socio preesistente (importata) si collega SOLO dopo
  // la verifica dell'email. Alla registrazione l'email non e verificata:
  // collegarla subito permetterebbe a chiunque di impersonare il socio
  // registrandosi con la sua email. La scheda temporanea ricorda il target
  // in linkPendingMemberId e linkVerifiedMember() completa il collegamento.
  const existing = await db.collection(COLLECTIONS.members).where("email", "==", normalizeEmail(email)).limit(5).get();
  const linkTarget = existing.docs.find((d) => !d.data().userId);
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
    ...(linkTarget ? { linkPendingMemberId: linkTarget.id } : {}),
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
  if (record?.emailVerified) await linkVerifiedMember(res.localId).catch(() => undefined);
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

export type AccountTokenPurpose = "verifica-email" | "password" | "attivazione-socio";

/** Token monoscopo: un link di verifica non vale per il reset password e viceversa. */
async function tokenStateFingerprint(userId: string, purpose: AccountTokenPurpose): Promise<string> {
  if (purpose !== "password") return "";
  // Il reset revoca i refresh token e aggiorna tokensValidAfterTime: dopo un
  // reset riuscito lo stesso link non e piu valido (monouso effettivo).
  const record = await getAdminAuth().getUser(userId).catch(() => null);
  return record?.tokensValidAfterTime || "";
}

export async function createAccountToken(userId: string, days = 7, purpose: AccountTokenPurpose = "password"): Promise<string> {
  const secret = await systemEmailSecret();
  const expiry = addDays(todayInRome(), days);
  const state = await tokenStateFingerprint(userId, purpose);
  return `${expiry}.${hmacToken(`${purpose}|${userId}|${expiry}|${state}`, secret)}`;
}

export async function verifyAccountToken(userId: string, token: string, purpose: AccountTokenPurpose = "password"): Promise<boolean> {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) return false;
  const [expiry, mac] = parts;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiry) || expiry < todayInRome()) return false;
  const secret = await systemEmailSecret();
  const state = await tokenStateFingerprint(userId, purpose);
  return verifyHmacToken(`${purpose}|${userId}|${expiry}|${state}`, mac, secret);
}

/** Firma il token del link `/invito/<token>` con il segreto email dell'app. */
export async function createOperatorInviteToken(invite: OperatorInviteTokenData): Promise<string> {
  const secret = await systemEmailSecret();
  return signOperatorInviteToken(invite, secret);
}

/** Controlla firma, scadenza e stato dell'invito operatore. */
export async function verifyOperatorInviteLink(invite: any, token: string): Promise<OperatorInviteCheck> {
  const secret = await systemEmailSecret();
  return checkOperatorInvite({ invite, token, secret, today: todayInRome() });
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

/** Completa il collegamento alla scheda socio importata, solo a email verificata. */
export async function linkVerifiedMember(userId: string): Promise<void> {
  const db = getAdminDb();
  const mine = await db.collection(COLLECTIONS.members).where("userId", "==", userId).limit(5).get();
  for (const doc of mine.docs) {
    const targetId = doc.data().linkPendingMemberId;
    if (!targetId) continue;
    const targetRef = db.collection(COLLECTIONS.members).doc(String(targetId));
    const linked = await db.runTransaction(async (tx) => {
      const target = await tx.get(targetRef);
      if (!target.exists || target.data()?.userId) return false;
      tx.update(targetRef, { userId, updatedAt: FieldValue.serverTimestamp() });
      tx.delete(doc.ref);
      return true;
    }).catch(() => false);
    if (linked) return;
  }
}

export async function markEmailVerified(userId: string): Promise<void> {
  await getAdminAuth().updateUser(userId, { emailVerified: true });
  const db = getAdminDb();
  await db.collection("users").doc(userId).set({ emailVerified: true, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await linkVerifiedMember(userId).catch(() => undefined);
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

export type AcceptOperatorInviteResult = {
  userId: string;
  email: string;
  name: string;
  roleId: string;
  inviteId: string;
  created: boolean;
};

/**
 * Accetta un invito operatore: consuma l'invito in transazione (monouso),
 * crea o aggiorna l'account Firebase Auth con la password scelta e assegna il
 * ruolo. Se l'account o il ruolo falliscono, l'invito torna disponibile.
 */
export async function acceptOperatorInvite(input: {
  inviteId: string;
  token: string;
  password: string;
}): Promise<AcceptOperatorInviteResult> {
  const { inviteId, token, password } = input;
  const secret = await systemEmailSecret();
  const today = todayInRome();
  const db = getAdminDb();
  const inviteRef = db.collection(COLLECTIONS.operatorInvites).doc(inviteId);
  type InviteClaim = { ok: boolean; status: OperatorInviteCheck; invite: any };
  const claim: InviteClaim = await db.runTransaction(async (tx) => {
    const snap = await tx.get(inviteRef);
    if (!snap.exists) return { ok: false, status: "invalid" as const, invite: null };
    const data = snap.data() as any;
    const inviteRecord = { id: snap.id, ...data };
    const status = checkOperatorInvite({ invite: inviteRecord, token, secret, today });
    if (status !== "valid") return { ok: false, status, invite: null };
    tx.update(inviteRef, {
      status: "usato",
      usedAt: new Date().toISOString(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true, status: "valid" as const, invite: inviteRecord };
  });
  if (!claim.ok) {
    if (claim.status === "expired") throw new Error("INVITO_SCADUTO");
    if (claim.status === "used") throw new Error("INVITO_USATO");
    throw new Error("INVITO_NON_VALIDO");
  }
  const invite = claim.invite;
  const email = normalizeEmail(invite.email);
  const name = String(invite.name || "").trim();
  const roleId = String(invite.roleId || "").trim();
  try {
    const roleSnap = await db.collection(COLLECTIONS.roles).doc(roleId).get();
    if (!roleSnap.exists) throw new Error("RUOLO_NON_VALIDO");
    const auth = getAdminAuth();
    let userId = "";
    let created = false;
    const existing = await auth.getUserByEmail(email).catch(() => null);
    if (existing) {
      userId = existing.uid;
      await auth.updateUser(userId, {
        password,
        displayName: name || existing.displayName || "",
        emailVerified: true,
      });
    } else {
      const user = await auth.createUser({
        email,
        password,
        displayName: name || "",
        emailVerified: true,
      });
      userId = user.uid;
      created = true;
    }
    await ensureUserDoc({ uid: userId, email, displayName: name || "", photoURL: "", emailVerified: true });
    const roleRows = await listDocs(COLLECTIONS.userRoles, [where("userId", "==", userId)], null, 20);
    if (!roleRows.some((row) => String(row.roleId || "") === roleId)) {
      const roleRow = {
        userId,
        roleId,
        userEmail: email,
        userName: name || "",
        createdAt: new Date().toISOString(),
      };
      if (!roleRows.length) {
        await db.collection(COLLECTIONS.userRoles).doc(userId).set(roleRow);
      } else {
        await db.collection(COLLECTIONS.userRoles).add(roleRow);
      }
    }
    const refreshedRows = await listDocs(COLLECTIONS.userRoles, [where("userId", "==", userId)], null, 20);
    const roles = Array.from(
      new Set([...refreshedRows.map((row) => String(row.roleId || "")).filter(Boolean), roleId]),
    );
    await setCustomClaims(userId, roles);
    await inviteRef
      .update({
        usedByUserId: userId,
        usedByName: name || "",
        updatedAt: FieldValue.serverTimestamp(),
      })
      .catch(() => undefined);
    return { userId, email, name, roleId, inviteId, created };
  } catch (error) {
    await inviteRef
      .update({
        status: "in_attesa",
        usedAt: FieldValue.delete(),
        usedByUserId: FieldValue.delete(),
        usedByName: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      })
      .catch(() => undefined);
    throw error;
  }
}

export async function setCustomClaims(uid: string, roles: string[]): Promise<void> {
  const auth = getAdminAuth();
  const defaults = defaultRolePermissions();
  const permissions = new Set<string>();
  for (const role of roles) {
    for (const p of defaults[role] || []) permissions.add(p);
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


/**
 * Wizard attivazione socio da invito email: aggiorna la scheda con i dati
 * confermati dal socio, registra i consensi obbligatori e crea/collega
 * l'account con email verificata (il link monouso prova il possesso email).
 * I dati restano solo su Firestore: mai nel repository.
 */
export async function activateMemberWizard(memberId: string, data: {
  firstName: string; lastName: string; phone: string; birthDate: string;
  fiscalCode: string; address: string; city: string; postalCode: string;
  emergencyName: string; emergencyPhone: string; clothingSize: string;
  consents: { privacy: boolean; regolamento: boolean; certificato: boolean; marketing: boolean };
}, password: string): Promise<{ userId: string }> {
  const db = getAdminDb();
  const ref = db.collection(COLLECTIONS.members).doc(memberId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Scheda socio non trovata.");
  const member = snap.data() as any;
  const email = normalizeEmail(member.email || "");
  if (!email) throw new Error("La scheda non ha un'email: contatta la segreteria.");
  if (!data.consents.privacy || !data.consents.regolamento || !data.consents.certificato) {
    throw new Error("Spunta privacy, regolamento e certificato medico per continuare.");
  }
  if (String(password || "").length < 8) throw new Error("Password di almeno 8 caratteri.");
  const auth = getAdminAuth();
  let user = await auth.getUserByEmail(email).catch(() => null);
  if (user) {
    await auth.updateUser(user.uid, { password, emailVerified: true, displayName: `${data.firstName} ${data.lastName}`.trim() });
  } else {
    user = await auth.createUser({ email, password, emailVerified: true, displayName: `${data.firstName} ${data.lastName}`.trim() });
  }
  await ensureUserDoc({ uid: user.uid, email, displayName: `${data.firstName} ${data.lastName}`.trim(), photoURL: "", emailVerified: true });
  await ref.update({
    userId: user.uid,
    firstName: data.firstName, lastName: data.lastName, phone: data.phone,
    birthDate: data.birthDate, fiscalCode: data.fiscalCode.toUpperCase(),
    address: data.address, city: data.city, postalCode: data.postalCode,
    emergencyName: data.emergencyName, emergencyPhone: data.emergencyPhone,
    clothingSize: data.clothingSize,
    consents: { ...data.consents, acceptedAt: new Date().toISOString() },
    wizardCompletedAt: new Date().toISOString(),
    status: member.status === "in_attesa" ? "attivo" : member.status || "attivo",
    updatedAt: FieldValue.serverTimestamp(),
  });
  return { userId: user.uid };
}

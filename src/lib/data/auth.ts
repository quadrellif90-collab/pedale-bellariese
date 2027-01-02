import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { FieldValue } from "./db";
import { COLLECTIONS, createDoc, deleteDoc, docRef, getDoc, getSetting, listAllDocs, listDocs, runTransaction, setDoc, setSetting, updateDoc, where } from "./db";
import { isDemoAuth, isSupabaseAuth } from "@/lib/backend";
import * as sbauth from "@/lib/supabase/auth";
import * as demoauth from "@/lib/demo/auth";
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
import { ALL_PERMISSION_KEYS } from "@/lib/permissions";
type DecodedIdToken = { uid:string; email?:string; name?:string; email_verified?:boolean; picture?:string };
import { SESSION_COOKIE_EXPIRES_IN_MS, SESSION_COOKIE_MAX_AGE_SECONDS } from "./session-config";
import {
  checkOperatorInvite, cleanInviteRoleIds, cleanPermissionOverrides,
  signOperatorInviteToken,
  type OperatorInviteCheck,
  type OperatorInviteTokenData,
} from "@/lib/operator-invites";
import { activationIdentityDecision, duplicateIdentityConflicts, normEmail, suggestedMemberMatches } from "@/lib/member-linking";
import { legacyMemberInviteFingerprints, memberActivationClaimIsStale, memberInviteFingerprint, memberInviteTokenHashMatches } from "@/lib/member-activation";

const SESSION_COOKIE_NAME = "pb_session";

/* Provider auth: Supabase, demo locale guardata. */
type AuthIdentity = { uid: string; email: string; displayName: string; emailVerified: boolean; photoURL: string };
async function authSignIn(email: string, password: string): Promise<AuthIdentity & { cookie: string }> {
  if (isDemoAuth()) {
    const { identity, cookie } = await demoauth.demoSignIn(email, password);
    return { uid: identity.uid, email: identity.email, displayName: identity.name, emailVerified: identity.emailVerified, photoURL: identity.picture, cookie };
  }
  if (isSupabaseAuth()) {
    const { identity, cookie } = await sbauth.sbSignIn(email, password);
    return { uid: identity.uid, email: identity.email, displayName: identity.name, emailVerified: identity.emailVerified, photoURL: identity.picture, cookie };
  }
  throw new Error("Backend auth non configurato.");
}
async function authCreate(email: string, password: string | undefined, displayName: string, emailVerified: boolean): Promise<AuthIdentity> {
  if (isDemoAuth()) {
    const i = await demoauth.demoCreateUser(email, password, displayName, emailVerified);
    return { uid: i.uid, email: i.email, displayName: i.name, emailVerified: i.emailVerified, photoURL: i.picture };
  }
  if (isSupabaseAuth()) {
    const i = await sbauth.sbCreateUser(email, password, displayName, emailVerified);
    return { uid: i.uid, email: i.email, displayName: i.name, emailVerified: i.emailVerified, photoURL: i.picture };
  }
  throw new Error("Backend auth non configurato.");
}
async function authFindByEmail(email: string): Promise<AuthIdentity | null> {
  if (isDemoAuth()) {
    const i = await demoauth.demoFindUserByEmail(email);
    return i ? { uid: i.uid, email: i.email, displayName: i.name, emailVerified: i.emailVerified, photoURL: i.picture } : null;
  }
  if (isSupabaseAuth()) {
    const i = await sbauth.sbFindUserByEmail(email);
    return i ? { uid: i.uid, email: i.email, displayName: i.name, emailVerified: i.emailVerified, photoURL: i.picture } : null;
  }
  return null;
}
async function authUpdate(uid: string, patch: { password?: string; displayName?: string; emailVerified?: boolean }): Promise<void> {
  if (isDemoAuth()) return demoauth.demoUpdateUser(uid, patch);
  if (isSupabaseAuth()) return sbauth.sbUpdateUser(uid, patch);
  throw new Error("Backend auth non configurato.");
}

export async function createSessionCookie(idToken: string): Promise<string> { return idToken; }

export async function verifySessionCookie(sessionCookie: string): Promise<DecodedIdToken | null> {
  if (isDemoAuth()) {
    const i = await demoauth.demoVerifyCookie(sessionCookie);
    return i ? ({ uid: i.uid, email: i.email, name: i.name, email_verified: i.emailVerified, picture: i.picture } as unknown as DecodedIdToken) : null;
  }
  if (isSupabaseAuth()) {
    const i = await sbauth.sbVerifyCookie(sessionCookie);
    return i ? ({ uid: i.uid, email: i.email, name: i.name, email_verified: i.emailVerified, picture: i.picture } as unknown as DecodedIdToken) : null;
  }
  return null;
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

  const [rolesResult, userDoc, member] = await Promise.all([
    loadUserRolesDetailed(decoded.uid),
    getDoc(COLLECTIONS.users, decoded.uid).catch(() => null),
    (async () => {
      try {
        const rows = await listDocs(COLLECTIONS.members, [where("userId", "==", decoded.uid)], null, 1);
        return rows[0] || undefined;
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
  } else if (roles.length || userDoc?.permissionOverrides) {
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
    if (!permissionsError && !roles.includes("admin")) {
      const o = cleanPermissionOverrides(userDoc?.permissionOverrides, ALL_PERMISSION_KEYS);
      permissions = [...new Set([...permissions, ...o.grant])].filter((x) => !o.deny.includes(x));
    }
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
  if (!hasPermission(session, "admin.access") || !hasPermission(session, permission)) throw new Error("Non hai i permessi per questa operazione.");
  return session;
}

export async function requireStaffPage(permission?: string): Promise<SessionUser> {
  const session = await getSessionUser();
  if (!session) redirect("/login?next=/gestione");
  if (session.permissionsError) redirect(`/gestione?errore=${PERMISSIONS_UNAVAILABLE_CODE}`);
  if (!isStaff(session)) redirect("/area");
  if (permission && !hasPermission(session, permission)) redirect("/gestione?errore=accesso-negato");
  return session;
}

export async function requireMemberPage(): Promise<SessionUser & { memberId: string }> {
  const session = await getSessionUser();
  if (!session) redirect("/login?next=/area");
  const memberRows = await listDocs(COLLECTIONS.members, [where("userId", "==", session.uid)], null, 1);
  if (!memberRows.length) {
    if (isStaff(session)) redirect("/gestione");
    redirect("/area?errore=scheda-mancante");
  }
  const memberDoc = memberRows[0];
  const { id: _memberRowId, ...memberData } = memberDoc as any;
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

/* ------------------------------- Utenti database ------------------------------ */

export type UserDocInput = {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  emailVerified: boolean;
};

async function ensureUserDoc(input: UserDocInput): Promise<void> {
  const payload = {
    email: input.email || "",
    displayName: input.displayName || "",
    photoURL: input.photoURL || "",
    emailVerified: Boolean(input.emailVerified),
    updatedAt: FieldValue.serverTimestamp(),
  };
  const existing = await getDoc("users", input.uid);
  if (!existing) await setDoc("users", input.uid, { ...payload, createdAt: FieldValue.serverTimestamp() });
  else await updateDoc("users", input.uid, payload);
}

/** Assegna il ruolo Amministratore una sola volta all'email di bootstrap, se non esistono ancora admin.
 *  Non serve l'email verificata: senza SendGrid il link di verifica non arriverebbe e il club resterebbe
 *  chiuso fuori da /gestione. La regola resta a colpo singolo: appena esiste un admin non si riassegna più. */
async function maybeAssignBootstrapAdmin(uid: string, email: string, displayName: string): Promise<void> {
  const bootstrapEmail = normalizeEmail(process.env.BOOTSTRAP_ADMIN_EMAIL || DEFAULT_BOOTSTRAP_ADMIN_EMAIL);
  if (!bootstrapEmail || bootstrapEmail !== normalizeEmail(email)) return;
  const admins = await listDocs(COLLECTIONS.userRoles, [where("roleId", "==", "admin")], null, 5);
  if (admins.length) return;
  await setDoc(COLLECTIONS.userRoles, uid, {
    userId: uid,
    roleId: "admin",
    userEmail: email,
    userName: displayName || email,
    createdAt: new Date().toISOString(),
  }, true);
  await setCustomClaims(uid, ["admin"]);
}

async function createMemberFromAuth(uid: string, email: string, data: {
  displayName: string;
  phone?: string;
  fiscalCode?: string;
  birthDate?: string;
  cardNumber?: string;
}): Promise<string> {
  // SICUREZZA: registrazione libera = richiesta separata in attesa.
  // Matching solo suggerito allo staff autorizzato: nessun auto-collegamento
  // a scheda/tessere/certificati, nemmeno dopo verifica email.
  const [existing, memberships] = await Promise.all([
    listAllDocs(COLLECTIONS.members, [], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.memberships, [], null, 5000).catch(() => []),
  ]);
  const suggestions = suggestedMemberMatches(existing as any[], { email, phone: data.phone, fiscalCode: data.fiscalCode, birthDate: data.birthDate, cardNumber: data.cardNumber }, memberships as any[]);
  const linkTarget = suggestions[0]?.member;
  const memberId = await createDoc(COLLECTIONS.members, {
    userId: uid,
    status: "in_attesa",
    firstName: (data.displayName || "").split(" ")[0] || "",
    lastName: (data.displayName || "").split(" ").slice(1).join(" ") || "",
    email: normalizeEmail(email),
    phone: data.phone || "",
    fiscalCode: (data.fiscalCode || "").toUpperCase(),
    birthDate: data.birthDate || "",
    cardNumber: data.cardNumber || "",
    source: "registrazione-libera",
    linkRequestStatus: linkTarget ? "in_attesa_admin" : "nessun_match",
    ...(linkTarget ? { linkPendingMemberId: linkTarget.id, linkSuggestedMemberId: linkTarget.id, linkMatchReasons: suggestions[0].reasons, linkMatchScore: suggestions[0].score } : {}),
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
  return memberId;
}

/* ---------------------------------- Accesso ----------------------------------- */

export type LoginResult =
  | { mfaRequired: false; user: { uid: string; email: string; displayName: string; emailVerified: boolean }; staff: boolean }
  | { mfaRequired: true; idToken: string; uid: string };

/** Accesso con email e password via Identity Toolkit (server-side), poi session cookie. */
export async function loginWithPassword(email: string, password: string): Promise<LoginResult> {
  const res = await authSignIn(normalizeEmail(email), password);
  await ensureUserDoc({ uid: res.uid, email: res.email, displayName: res.displayName, photoURL: res.photoURL, emailVerified: res.emailVerified });
  await maybeAssignBootstrapAdmin(res.uid, res.email, res.displayName);
  if (res.emailVerified) await linkVerifiedMember(res.uid).catch(() => undefined);
  const mfa = await getMfaRecord(res.uid);
  if (mfa?.enabled && mfa.secret) return { mfaRequired: true, idToken: res.cookie, uid: res.uid };
  await setSessionCookieCookie(await createSessionCookie(res.cookie));
  const roles = await loadUserRoles(res.uid);
  return { mfaRequired: false, user: { uid: res.uid, email: res.email, displayName: res.displayName, emailVerified: res.emailVerified }, staff: roles.length > 0 };
}

export async function registerWithPassword(data: {
  email: string;
  password: string;
  displayName: string;
  phone?: string;
  fiscalCode?: string;
  birthDate?: string;
  cardNumber?: string;
}): Promise<{ user: { uid: string; email: string; displayName: string; emailVerified: boolean }; memberId: string; staff: boolean }> {
  const email = normalizeEmail(data.email);
  const created = await authCreate(email, data.password, data.displayName || "", false);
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
 * Non richiede scritture su database né configurazioni extra su Supabase Console.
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
  if (purpose === "attivazione-socio") {
    const m:any = await getDoc(COLLECTIONS.members, userId).catch(() => null);
    return memberInviteFingerprint(m);
  }
  if (purpose !== "password") return "";
  // Il reset revoca i refresh token e aggiorna tokensValidAfterTime: dopo un
  // reset riuscito lo stesso link non e piu valido (monouso effettivo).
  if (isDemoAuth()) return "";
  if (isSupabaseAuth()) return sbauth.sbPasswordUpdatedAt(userId).catch(() => "");
  return "";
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
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiry)) return false;
  if (purpose === "attivazione-socio") {
    const member:any = await getDoc(COLLECTIONS.members, userId).catch(() => null);
    if (!member || member.inviteStatus === "annullato") return false;
    // Dopo il consumo il nonce viene cancellato: l'hash riconosce lo stesso
    // link solo per mostrare "già attivato", senza riaprire il wizard.
    if (memberInviteTokenHashMatches(member, token)) return true;
    if (expiry < todayInRome()) return false;
    const secret = await systemEmailSecret();
    const states = [memberInviteFingerprint(member), ...legacyMemberInviteFingerprints(member)];
    return states.some((state) => verifyHmacToken(`${purpose}|${userId}|${expiry}|${state}`, mac, secret));
  }
  if (expiry < todayInRome()) return false;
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
    const res = await authSignIn(normalizeEmail(email), password);
    return Boolean(res.uid);
  } catch {
    return false;
  }
}

/** Email verificata: rende la richiesta pronta per admin, mai auto-collegamento. */
export async function linkVerifiedMember(userId: string): Promise<void> {
  const mine = await listDocs(COLLECTIONS.members, [where("userId", "==", userId)], null, 5);
  for (const doc of mine as any[]) {
    if (!doc.linkPendingMemberId) continue;
    await updateDoc(COLLECTIONS.members, doc.id, {
      linkRequestStatus: "pronta_admin",
      linkEmailVerifiedAt: new Date().toISOString(),
      updatedAt: FieldValue.serverTimestamp(),
    }).catch(() => undefined);
  }
}

export async function markEmailVerified(userId: string): Promise<void> {
  await authUpdate(userId, { emailVerified: true });
  await setDoc("users", userId, { emailVerified: true, updatedAt: FieldValue.serverTimestamp() }, true);
  await linkVerifiedMember(userId).catch(() => undefined);
}

export async function resetPassword(userId: string, password: string): Promise<void> {
  await authUpdate(userId, { password });
  // Il reset chiude le sessioni esistenti (Supabase); su Supabase i refresh
  // token esistenti vanno revocati lato provider al taglio (vedi ROADMAP).
}

export async function createOperatorAccount(data: { name: string; email: string; roleId: string }): Promise<{ userId: string }> {
  const email = normalizeEmail(data.email);
  const user = await authCreate(email, undefined, data.name || "", false);
  await ensureUserDoc({ uid: user.uid, email, displayName: data.name || "", photoURL: "", emailVerified: false });
  await setDoc(COLLECTIONS.userRoles, user.uid, {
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
  roleIds: string[];
  inviteId: string;
  created: boolean;
};

/**
 * Accetta un invito operatore: consuma l'invito in transazione (monouso),
 * crea o aggiorna l'account Supabase Auth con la password scelta e assegna il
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
  const inviteRef = docRef(COLLECTIONS.operatorInvites, inviteId);
  type InviteClaim = { ok: boolean; status: OperatorInviteCheck; invite: any };
  const claim: InviteClaim = await runTransaction(async (tx) => {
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
  const roleIds = cleanInviteRoleIds(invite);
  const roleId = roleIds[0] || "";
  try {
    for (const rid of roleIds) if (!(await getDoc(COLLECTIONS.roles, rid))) throw new Error("RUOLO_NON_VALIDO");
    let userId = "";
    let created = false;
    const existing = await authFindByEmail(email);
    if (existing) {
      userId = existing.uid;
      await authUpdate(userId, { password, displayName: name || existing.displayName || "", emailVerified: true });
    } else {
      const user = await authCreate(email, password, name || "", true);
      userId = user.uid;
      created = true;
    }
    await ensureUserDoc({ uid: userId, email, displayName: name || "", photoURL: "", emailVerified: true });
    let roleRows = await listDocs(COLLECTIONS.userRoles, [where("userId", "==", userId)], null, 50);
    for (const rid of roleIds) {
      if (roleRows.some((row) => String(row.roleId || "") === rid)) continue;
      const roleRow = { userId, roleId: rid, userEmail: email, userName: name || "", createdAt: new Date().toISOString(), sourceInviteId: inviteId };
      if (!roleRows.length) await setDoc(COLLECTIONS.userRoles, userId, roleRow); else await createDoc(COLLECTIONS.userRoles, roleRow);
      roleRows = [...roleRows, roleRow];
    }
    const overrides = roleIds.includes("admin") ? { grant: [], deny: [] } : cleanPermissionOverrides(invite.permissionOverrides, ALL_PERMISSION_KEYS);
    await updateDoc(COLLECTIONS.users, userId, { permissionOverrides: overrides, onboardingPending: true, updatedAt: FieldValue.serverTimestamp() }).catch(() => undefined);
    if (invite.memberId) await updateDoc(COLLECTIONS.members, String(invite.memberId), { userId, inviteStatus: "usato", updatedAt: FieldValue.serverTimestamp() }).catch(() => undefined);
    const refreshedRows = await listDocs(COLLECTIONS.userRoles, [where("userId", "==", userId)], null, 50);
    const roles = Array.from(new Set([...refreshedRows.map((row) => String(row.roleId || "")).filter(Boolean), ...roleIds]));
    await setCustomClaims(userId, roles);
    await updateDoc(COLLECTIONS.operatorInvites, inviteId, {
        usedByUserId: userId,
        usedByName: name || "",
        updatedAt: FieldValue.serverTimestamp(),
      })
      .catch(() => undefined);
    return { userId, email, name, roleId, roleIds, inviteId, created };
  } catch (error) {
    await updateDoc(COLLECTIONS.operatorInvites, inviteId, {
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
  const defaults = defaultRolePermissions();
  const permissions = new Set<string>();
  for (const role of roles) {
    for (const p of defaults[role] || []) permissions.add(p);
  }
  if (roles.includes("admin")) permissions.add("admin.access");
  if (isDemoAuth()) return;
  if (isSupabaseAuth()) await sbauth.sbUpdateUser(uid, { roles, permissions: Array.from(permissions) });
}

export async function logOutCurrent(): Promise<void> {
  const session = await getSessionCookie();
  if (session) {
    try {
      if (isDemoAuth()) { /* sessione demo: solo cookie */ }
      else if (isSupabaseAuth()) await sbauth.sbSignOut(session);
    } catch {}
  }
  await clearSessionCookie();
}


/**
 * Wizard attivazione socio da invito email: aggiorna la scheda con i dati
 * confermati dal socio, registra i consensi obbligatori e crea/collega
 * l'account con email verificata (il link monouso prova il possesso email).
 * I dati restano solo su database: mai nel repository.
 */
export async function activateMemberWizard(memberId: string, data: {
  firstName: string; lastName: string; phone: string; birthDate: string;
  fiscalCode: string; address: string; city: string; postalCode: string;
  emergencyName: string; emergencyPhone: string; clothingSize: string; cardNumber?: string;
  consents: { privacy: boolean; regolamento: boolean; certificato: boolean; marketing: boolean };
}, password: string): Promise<{ userId: string }> {
  const member = await getDoc(COLLECTIONS.members, memberId) as any;
  if (!member) throw new Error("Scheda socio non trovata.");
  if (!member.inviteNonce || (member.inviteStatus !== "in_attesa" && !memberActivationClaimIsStale(member))) throw new Error("Invito già usato, revocato o non valido.");
  if (member.userId) throw new Error("Scheda già collegata a un account: contatta la segreteria.");
  const email = normalizeEmail(member.inviteEmail || member.email || "");
  if (!email) throw new Error("La scheda non ha un'email: contatta la segreteria.");
  if (!data.consents.privacy || !data.consents.regolamento || !data.consents.certificato) {
    throw new Error("Spunta privacy, regolamento e certificato medico per continuare.");
  }
  if (String(password || "").length < 8) throw new Error("Password di almeno 8 caratteri.");
  const memberships = await listDocs(COLLECTIONS.memberships, [where("memberId", "==", memberId)], null, 50).catch(() => []);
  const identity = activationIdentityDecision(member, data, memberships as any[]);
  if (!identity.ok) {
    await updateDoc(COLLECTIONS.members, memberId, { identityMismatchAt: new Date().toISOString(), identityMismatchReasons: identity.mismatches.length ? identity.mismatches : ["identita-non-confermata"] }).catch(() => undefined);
    throw new Error("Dati identità non combaciano con la scheda: attivazione bloccata, la segreteria deve verificare.");
  }
  const allMembers = await listAllDocs(COLLECTIONS.members, [], null, 5000).catch(() => []);
  if (duplicateIdentityConflicts(allMembers as any[], { ...member, email, fiscalCode: data.fiscalCode || member.fiscalCode }).length) {
    throw new Error("Possibile doppione email/CF: attivazione bloccata, la segreteria deve verificare.");
  }
  const existingAccount = await authFindByEmail(email).catch(() => null);
  if (existingAccount && (allMembers as any[]).some((m:any) => String(m.id) !== String(memberId) && String(m.userId || "") === String(existingAccount.uid))) {
    throw new Error("Account già collegato a un'altra scheda: la segreteria deve verificare.");
  }
  const claimed = await runTransaction(async (tx) => {
    const ref = docRef(COLLECTIONS.members, memberId);
    const snap = await tx.get(ref);
    const current:any = snap.data();
    if (!snap.exists || current.inviteNonce !== member.inviteNonce || current.userId) return false;
    if (current.inviteStatus !== "in_attesa" && !memberActivationClaimIsStale(current)) return false;
    tx.update(ref, { inviteStatus: "elaborazione", inviteClaimedAt: new Date().toISOString(), updatedAt: FieldValue.serverTimestamp() });
    return true;
  }).catch(() => false);
  if (!claimed) throw new Error("Invito già usato o in elaborazione.");
  let user;
  try {
      user = await authFindByEmail(email);
      if (user) {
        await authUpdate(user.uid, { password, emailVerified: true, displayName: `${data.firstName} ${data.lastName}`.trim() });
      } else {
        user = await authCreate(email, password, `${data.firstName} ${data.lastName}`.trim(), true);
      }
    await ensureUserDoc({ uid: user.uid, email, displayName: `${data.firstName} ${data.lastName}`.trim(), photoURL: "", emailVerified: true });
    const pendingRoles = cleanInviteRoleIds({ roleIds: member.inviteRoleIds || ["atleta"] });
    let existingRoleRows = await listDocs(COLLECTIONS.userRoles, [where("userId", "==", user.uid)], null, 50).catch(() => []);
    for (const rid of pendingRoles) {
      if (!(await getDoc(COLLECTIONS.roles, rid).catch(() => null))) continue;
      if (existingRoleRows.some((r:any) => r.roleId === rid)) continue;
      const row={userId:user.uid,roleId:rid,userEmail:email,userName:`${data.firstName} ${data.lastName}`.trim(),createdAt:new Date().toISOString(),sourceMemberInviteId:memberId};
      if(!existingRoleRows.length) await setDoc(COLLECTIONS.userRoles,user.uid,row); else await createDoc(COLLECTIONS.userRoles,row);
      existingRoleRows=[...existingRoleRows,row];
    }
    await updateDoc(COLLECTIONS.users,user.uid,{permissionOverrides:pendingRoles.includes("admin")?{grant:[],deny:[]}:cleanPermissionOverrides(member.invitePermissionOverrides, ALL_PERMISSION_KEYS),onboardingPending:true,updatedAt:FieldValue.serverTimestamp()}).catch(()=>undefined);
    await setCustomClaims(user.uid, existingRoleRows.map((r:any)=>String(r.roleId)).filter(Boolean)).catch(()=>undefined);
    await updateDoc(COLLECTIONS.members, memberId, {
      inviteStatus: "usato", inviteNonce: "", inviteClaimedAt: FieldValue.delete(), inviteConsumedAt: new Date().toISOString(),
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
  } catch (e) {
    // Account/roles possono essere parziali: sono idempotenti al retry.
    // Ripristina lo stesso invito invece di consumarlo su un errore tecnico.
    const current:any = await getDoc(COLLECTIONS.members, memberId).catch(() => null);
    if (current && !current.wizardCompletedAt) {
      await updateDoc(COLLECTIONS.members, memberId, {
        inviteStatus: "in_attesa",
        inviteClaimedAt: FieldValue.delete(),
        userId: current.userId || "",
        updatedAt: FieldValue.serverTimestamp(),
      }).catch(() => undefined);
    }
    throw e;
  }
  return { userId: user.uid };
}

export const findUserByEmail=authFindByEmail;
export async function deleteAuthUser(uid:string){ if(isDemoAuth()) return; await sbauth.sbDeleteUser(uid); }

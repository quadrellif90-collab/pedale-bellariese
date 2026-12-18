import "server-only";
import { getAdminAuth, getAdminDb, FieldValue } from "./admin";
import { getFirebaseAuth, getFirebaseApp } from "./client";
import type { Auth, UserRecord, DecodedIdToken, UserMetadata } from "firebase-admin/auth";
import type { UserCredential, User } from "firebase/auth";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  GithubAuthProvider,
  OAuthProvider,
  signOut as clientSignOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  updatePassword,
  updateProfile,
  getAuth as getClientAuth,
  onAuthStateChanged,
  type AuthProvider,
} from "firebase/auth";
import { cookies } from "next/headers";
import { getFirestoreDb } from "./client";
import { doc, setDoc, getDoc, serverTimestamp } from "firebase/firestore";

const SESSION_COOKIE_NAME = "fb_session";

export async function createSessionCookie(idToken: string, expiresIn = 60 * 60 * 24 * 30 * 1000): Promise<string> {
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

export async function setSessionCookieCookie(token: string, maxAge = 60 * 60 * 24 * 30): Promise<void> {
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
  store.set(SESSION_COOKIE_NAME, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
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
  member?: {
    id: string;
    userId: string;
    firstName: string;
    lastName: string;
    email: string;
    status: string;
  };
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

async function loadUserRoles(uid: string): Promise<string[]> {
  try {
    const db = getAdminDb();
    const snap = await db.collection("user_roles").doc(uid).get();
    if (!snap.exists) return [];
    const data = snap.data();
    return data?.roles || [];
  } catch {
    return [];
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const decoded = await getCurrentUser();
  if (!decoded) return null;

  const roles = await loadUserRoles(decoded.uid);
  const permissions = new Set<string>();
  for (const role of roles) {
    const perms = ROLE_PERMISSIONS[role] || [];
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
  const memberSnap = await db.collection("members").where("userId", "==", session.uid).limit(1).get();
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
      firstName: memberData.firstName || "",
      lastName: memberData.lastName || "",
      email: memberData.email || "",
      status: memberData.status || "in_attesa",
    }
  };
}

export async function loginWithPassword(email: string, password: string): Promise<{ user: UserCredential; staff: boolean }> {
  const auth = getClientAuth(getFirebaseApp());
  const res = await signInWithEmailAndPassword(auth, email, password);
  await ensureUserDoc(res.user);
  const sessionCookie = await createSessionCookie(await res.user.getIdToken());
  await setSessionCookieCookie(sessionCookie);
  const decoded = await verifySessionCookie(sessionCookie);
  const roles = await loadUserRoles(decoded!.uid);
  const staff = roles.includes("admin") || roles.length > 0;
  return { user: res, staff };
}

export async function registerWithPassword(data: {
  email: string;
  password: string;
  displayName: string;
  phone?: string;
  fiscalCode?: string;
  birthDate?: string;
}): Promise<{ user: UserCredential; memberId: string }> {
  const auth = getClientAuth(getFirebaseApp());
  const res = await createUserWithEmailAndPassword(auth, data.email, data.password);
  await updateProfile(res.user, { displayName: data.displayName });
  await sendEmailVerification(res.user);
  await ensureUserDoc(res.user);
  const memberId = await createMemberFromAuth(res.user, data);
  const sessionCookie = await createSessionCookie(await res.user.getIdToken());
  await setSessionCookieCookie(sessionCookie);
  return { user: res, memberId };
}

async function ensureUserDoc(user: User): Promise<void> {
  const db = getAdminDb();
  const ref = db.collection("users").doc(user.uid);
  const snap = await ref.get();
  if (!snap.exists) {
    await ref.set({
      email: user.email,
      displayName: user.displayName,
      photoURL: user.photoURL,
      emailVerified: user.emailVerified,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  } else {
    await ref.update({
      email: user.email,
      displayName: user.displayName,
      photoURL: user.photoURL,
      emailVerified: user.emailVerified,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
}

async function createMemberFromAuth(user: User, data: any): Promise<string> {
  const db = getAdminDb();
  const email = user.email || data.email;
  const existing = await db.collection("members").where("email", "==", email).limit(1).get();
  if (!existing.empty) {
    const doc = existing.docs[0];
    await doc.ref.update({ userId: user.uid, updatedAt: FieldValue.serverTimestamp() });
    return doc.id;
  }
  const memberRef = db.collection("members").doc();
  await memberRef.set({
    userId: user.uid,
    status: "in_attesa",
    firstName: data.displayName?.split(" ")[0] || "",
    lastName: data.displayName?.split(" ").slice(1).join(" ") || "",
    email,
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

export async function sendVerificationEmail(user: User): Promise<void> {
  await sendEmailVerification(user);
}

export async function sendPasswordReset(email: string): Promise<void> {
  const auth = getClientAuth(getFirebaseApp());
  await sendPasswordResetEmail(auth, email);
}

export async function resetPassword(userId: string, secret: string, password: string): Promise<void> {
  const auth = getAdminAuth();
  await auth.updateUser(userId, { password });
}

export async function createOperatorAccount(data: { name: string; email: string; roleId: string }): Promise<{ userId: string; emailSent: boolean }> {
  const auth = getAdminAuth();
  const tempPassword = `Pb-${Math.random().toString(36).slice(2, 10)}!Aa1`;
  const user = await auth.createUser({ email: data.email, password: tempPassword, displayName: data.name });
  await setCustomClaims(user.uid, [data.roleId]);
  await getAdminDb().collection("user_roles").doc(user.uid).set({ roles: [data.roleId], updatedAt: FieldValue.serverTimestamp() });
  let emailSent = true;
  try {
    const link = await auth.generatePasswordResetLink(data.email);
    // TODO: send email with link via Brevo
  } catch {
    emailSent = false;
  }
  return { userId: user.uid, emailSent };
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
      if (decoded) {
        await getAdminAuth().revokeRefreshTokens(decoded.uid);
      }
    } catch {}
  }
  await clearSessionCookie();
  const auth = getClientAuth(getFirebaseApp());
  await auth.signOut().catch(() => {});
}

// Social Login Helpers
export function getGoogleProvider(): AuthProvider {
  return new GoogleAuthProvider();
}

export function getGithubProvider(): AuthProvider {
  return new GithubAuthProvider();
}

export function getAppleProvider(): AuthProvider {
  return new OAuthProvider("apple.com");
}

export function getMicrosoftProvider(): AuthProvider {
  return new OAuthProvider("microsoft.com");
}

export async function signInWithSocial(provider: AuthProvider): Promise<UserCredential> {
  const auth = getClientAuth(getFirebaseApp());
  return signInWithPopup(auth, provider);
}

export async function signOut(): Promise<void> {
  const auth = getClientAuth(getFirebaseApp());
  await clientSignOut(auth);
  await clearSessionCookie();
}
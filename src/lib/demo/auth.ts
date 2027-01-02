import "server-only";

/**
 * Auth demo locale: utenti fittizi, password unica documentata "demo1234".
 * Cookie pb_session = JSON {demo: uid}. Solo sviluppo (guard backend.ts).
 * Login demo:
 *  admin@pedale.demo / demo1234       (admin)
 *  socio@pedale.demo / demo1234       (socio base)
 *  segreteria@pedale.demo / demo1234  (segreteria + comunicazioni)
 *  vestiario@pedale.demo / demo1234   (vestiario + eventi)
 */
export interface DemoIdentity { uid: string; email: string; name: string; emailVerified: boolean; picture: string }
type DemoUser = DemoIdentity & { password: string };
const globalUsers = globalThis as any;
function users(): Map<string, DemoUser> {
  if (!globalUsers.__pedaleDemoUsers) {
    const seed: DemoUser[] = [
      { uid: "demo-admin", email: "admin@pedale.demo", name: "Mario Demo", emailVerified: true, picture: "", password: "demo1234" },
      { uid: "demo-socio", email: "socio@pedale.demo", name: "Sara Esempio", emailVerified: true, picture: "", password: "demo1234" },
      { uid: "demo-segreteria", email: "segreteria@pedale.demo", name: "Luca Prova", emailVerified: true, picture: "", password: "demo1234" },
      { uid: "demo-vestiario", email: "vestiario@pedale.demo", name: "Anna Finta", emailVerified: true, picture: "", password: "demo1234" },
    ];
    globalUsers.__pedaleDemoUsers = new Map(seed.map((u) => [u.uid, u]));
  }
  return globalUsers.__pedaleDemoUsers;
}
const pub = (u: DemoUser): DemoIdentity => ({ uid: u.uid, email: u.email, name: u.name, emailVerified: u.emailVerified, picture: u.picture });

export async function demoSignIn(email: string, password: string): Promise<{ identity: DemoIdentity; cookie: string }> {
  const user = [...users().values()].find((u) => u.email === email.trim().toLowerCase());
  if (!user || user.password !== password) throw new Error("Email o password non corretti. (Demo: admin@pedale.demo / demo1234)");
  return { identity: pub(user), cookie: JSON.stringify({ demo: user.uid }) };
}
export async function demoVerifyCookie(cookie: string): Promise<DemoIdentity | null> {
  try {
    const parsed = JSON.parse(cookie);
    const user = parsed?.demo ? users().get(parsed.demo) : null;
    return user ? pub(user) : null;
  } catch { return null; }
}
export async function demoCreateUser(email: string, password: string | undefined, displayName: string, emailVerified: boolean): Promise<DemoIdentity> {
  const uid = "demo-" + Math.random().toString(36).slice(2, 12);
  const user: DemoUser = { uid, email: email.toLowerCase(), name: displayName, emailVerified, picture: "", password: password || "demo1234" };
  users().set(uid, user);
  return pub(user);
}
export async function demoFindUserByEmail(email: string): Promise<DemoIdentity | null> {
  const user = [...users().values()].find((u) => u.email === email.trim().toLowerCase());
  return user ? pub(user) : null;
}
export async function demoUpdateUser(uid: string, patch: { password?: string; displayName?: string; emailVerified?: boolean }): Promise<void> {
  const user = users().get(uid);
  if (!user) return;
  if (patch.password) user.password = patch.password;
  if (patch.displayName !== undefined) user.name = patch.displayName;
  if (patch.emailVerified !== undefined) user.emailVerified = patch.emailVerified;
}

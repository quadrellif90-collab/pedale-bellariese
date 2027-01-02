import "server-only";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { supabasePublishableKey, supabaseUrl } from "./config";
import { supabaseAdmin } from "./documents";

/**
 * Auth Supabase server-side (AUTH_BACKEND=supabase). Il cookie esistente
 * `pb_session` trasporta JSON {access, refresh}: verify con getUser e
 * refresh trasparente. Ruoli/permessi restano nei documenti applicativi.
 * Hash password Supabase NON migrabili: utenti esistenti ricreati via
 * invito/reset (vedi docs/ROADMAP.md).
 */
export interface SupabaseIdentity {
  uid: string; email: string; name: string; emailVerified: boolean; picture: string;
}
function anonClient(): SupabaseClient {
  return createClient(supabaseUrl(), supabasePublishableKey(), { auth: { persistSession: false, autoRefreshToken: false } });
}
export function identityOf(user: User): SupabaseIdentity {
  return {
    uid: user.id,
    email: user.email || "",
    name: String(user.user_metadata?.display_name || user.user_metadata?.name || ""),
    emailVerified: Boolean(user.email_confirmed_at),
    picture: String(user.user_metadata?.avatar_url || ""),
  };
}
export async function sbSignIn(email: string, password: string): Promise<{ identity: SupabaseIdentity; cookie: string }> {
  const { data, error } = await anonClient().auth.signInWithPassword({ email, password });
  if (error || !data.user || !data.session) throw new Error("Email o password non corretti.");
  return { identity: identityOf(data.user), cookie: JSON.stringify({ access: data.session.access_token, refresh: data.session.refresh_token }) };
}
export async function sbVerifyCookie(cookie: string): Promise<SupabaseIdentity | null> {
  try {
    const parsed = JSON.parse(cookie);
    const admin = supabaseAdmin();
    const { data } = await admin.auth.getUser(parsed.access);
    if (data.user) return identityOf(data.user);
    if (parsed.refresh) {
      const refreshed = await anonClient().auth.refreshSession({ refresh_token: parsed.refresh });
      if (refreshed.data.user) return identityOf(refreshed.data.user);
    }
    return null;
  } catch { return null; }
}
export async function sbCreateUser(email: string, password: string | undefined, displayName: string, emailVerified: boolean): Promise<SupabaseIdentity> {
  const { data, error } = await supabaseAdmin().auth.admin.createUser({
    email, password, email_confirm: emailVerified,
    user_metadata: { display_name: displayName || "" },
  });
  if (error || !data.user) throw new Error(error?.message || "Creazione account non riuscita.");
  return identityOf(data.user);
}
export async function sbFindUserByEmail(email: string): Promise<SupabaseIdentity | null> {
  // Scala club: listUsers paginato lato admin.
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabaseAdmin().auth.admin.listUsers({ page, perPage: 200 });
    if (error) return null;
    const found = (data.users as User[]).find((u) => (u.email || "").toLowerCase() === email.toLowerCase());
    if (found) return identityOf(found);
    if (data.users.length < 200) return null;
  }
  return null;
}
export async function sbUpdateUser(uid: string, patch: { password?: string; displayName?: string; emailVerified?: boolean; roles?: string[]; permissions?: string[] }): Promise<void> {
  const { error } = await supabaseAdmin().auth.admin.updateUserById(uid, {
    ...(patch.password ? { password: patch.password } : {}),
    ...(patch.emailVerified !== undefined ? { email_confirm: patch.emailVerified } : {}),
    ...(patch.displayName !== undefined ? { user_metadata: { display_name: patch.displayName } } : {}),
    ...(patch.roles ? { app_metadata: { roles: patch.roles, permissions: patch.permissions || [] } } : {}),
  });
  if (error) throw new Error(error.message);
}
export async function sbSignOut(cookie: string): Promise<void> {
  try {
    const parsed = JSON.parse(cookie);
    await supabaseAdmin().auth.admin.signOut(parsed.access).catch(() => undefined);
  } catch { /* cookie non Supabase */ }
}
export async function sbPasswordUpdatedAt(uid: string): Promise<string> {
  const { data } = await supabaseAdmin().auth.admin.getUserById(uid);
  return data.user?.updated_at || "";
}

export async function sbDeleteUser(uid:string){ const {error}=await supabaseAdmin().auth.admin.deleteUser(uid); if(error) throw new Error(error.message); }

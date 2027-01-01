/**
 * Flag backend dati/auth.
 * - firestore/firebase: default produzione attuale
 * - supabase/supabase: taglio dopo import verificato
 * - demo/demo: SOLO sviluppo locale, seed fittizio in memoria.
 * La demo non puo mai attivarsi in produzione: richiede NODE_ENV != production
 * oppure il flag esplicito DEMO_LOCALE=1 su un host locale (mai impostarlo
 * sull'hosting). Se DATA_BACKEND=demo in produzione senza flag locale,
 * si ricade su firestore.
 */
export function demoAllowed(): boolean {
  if (process.env.NODE_ENV !== "production") return true;
  return process.env.DEMO_LOCALE === "1" && /^(https?:\/\/)?(localhost|127\.0\.0\.1|pedale-demo\.onrender\.com)(:|\/|$)/.test(process.env.APP_URL || "");
}
export function dataBackend(): "firestore" | "supabase" | "demo" {
  if (process.env.DATA_BACKEND === "demo" && demoAllowed()) return "demo";
  return process.env.DATA_BACKEND === "supabase" ? "supabase" : "firestore";
}
export function authBackend(): "firebase" | "supabase" | "demo" {
  if (process.env.AUTH_BACKEND === "demo" && demoAllowed()) return "demo";
  return process.env.AUTH_BACKEND === "supabase" ? "supabase" : "firebase";
}
export const isSupabaseData = () => dataBackend() === "supabase";
export const isSupabaseAuth = () => authBackend() === "supabase";
export const isDemoData = () => dataBackend() === "demo";
export const isDemoAuth = () => authBackend() === "demo";

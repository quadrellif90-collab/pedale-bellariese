/** Backend: Supabase produzione, demo solo locale guardata. */
export function demoAllowed(): boolean {
  if (process.env.NODE_ENV !== "production") return true;
  return process.env.DEMO_LOCALE === "1" && /^(https?:\/\/)?(localhost|127\.0\.0\.1)(:|\/|$)/.test(process.env.APP_URL || "");
}
export function dataBackend(): "supabase" | "demo" {
  return process.env.DATA_BACKEND === "demo" && demoAllowed() ? "demo" : "supabase";
}
export function authBackend(): "supabase" | "demo" {
  return process.env.AUTH_BACKEND === "demo" && demoAllowed() ? "demo" : "supabase";
}
export const isSupabaseData = () => dataBackend() === "supabase";
export const isSupabaseAuth = () => authBackend() === "supabase";
export const isDemoData = () => dataBackend() === "demo";
export const isDemoAuth = () => authBackend() === "demo";

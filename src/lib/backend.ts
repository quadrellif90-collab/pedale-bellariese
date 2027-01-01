/**
 * Flag di migrazione Firebase -> Supabase (Filippo, 2027-01-01).
 * Default invariati (firestore/firebase): il taglio avviene solo impostando
 * DATA_BACKEND=supabase e AUTH_BACKEND=supabase sull'hosting, dopo import e
 * verifica. Rollback = rimettere i flag a firestore/firebase.
 */
export function dataBackend(): "firestore" | "supabase" {
  return process.env.DATA_BACKEND === "supabase" ? "supabase" : "firestore";
}
export function authBackend(): "firebase" | "supabase" {
  return process.env.AUTH_BACKEND === "supabase" ? "supabase" : "firebase";
}
export const isSupabaseData = () => dataBackend() === "supabase";
export const isSupabaseAuth = () => authBackend() === "supabase";

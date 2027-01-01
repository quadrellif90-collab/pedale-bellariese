import { NextResponse } from "next/server";
import { adminCredentials, getAdminDb } from "@/lib/firebase/admin";
import { getStorageConfiguration } from "@/lib/storage-config";
import { dataBackend } from "@/lib/backend";
import { sbGetDoc } from "@/lib/supabase/documents";

export const dynamic = "force-dynamic";

/** Probe Firestore con timeout: health resta 200 (niente restart loop su Render),
 *  ma i componenti dicono la verita sullo stato reale del backend. */
async function firestoreProbe(): Promise<"ok" | "errore" | "non-configurato"> {
  try {
    const db = getAdminDb();
    await Promise.race([
      db.collection("settings").doc("system").get(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 3000)),
    ]);
    return "ok";
  } catch {
    return "errore";
  }
}

export async function GET() {
  const admin = adminCredentials();
  const storage = getStorageConfiguration();
  const backendConfigured = dataBackend() === "demo" ? true : dataBackend() === "supabase"
    ? Boolean(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)
    : Boolean(admin.projectId && admin.clientEmail && admin.privateKey);
  const firestore = dataBackend() === "demo" ? "demo" as const : dataBackend() === "supabase"
    ? await Promise.race([sbGetDoc("settings", "system").then(() => "ok" as const), new Promise<"errore">((r) => setTimeout(() => r("errore"), 3000))]).catch(() => "errore" as const)
    : backendConfigured ? await firestoreProbe() : "non-configurato";
  return NextResponse.json({
    ok: true,
    backendConfigured,
    storageConfigured: Boolean(storage.config),
    storageMissing: storage.missing,
    components: {
      dataBackend: dataBackend(),
      firestore,
      storage: storage.config ? "ok" : "non-configurato",
    },
    service: "pedale-bellariese",
    at: new Date().toISOString(),
  });
}

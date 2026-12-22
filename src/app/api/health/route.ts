import { NextResponse } from "next/server";
import { adminCredentials, getAdminDb } from "@/lib/firebase/admin";
import { getStorageConfiguration } from "@/lib/storage-config";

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
  const backendConfigured = Boolean(admin.projectId && admin.clientEmail && admin.privateKey);
  const firestore = backendConfigured ? await firestoreProbe() : "non-configurato";
  return NextResponse.json({
    ok: true,
    backendConfigured,
    storageConfigured: Boolean(storage.config),
    storageMissing: storage.missing,
    components: {
      firestore,
      storage: storage.config ? "ok" : "non-configurato",
    },
    service: "pedale-bellariese",
    at: new Date().toISOString(),
  });
}

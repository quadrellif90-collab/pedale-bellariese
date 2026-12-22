import { NextResponse } from "next/server";
import { adminCredentials } from "@/lib/firebase/admin";
import { getStorageConfiguration } from "@/lib/storage-config";

export const dynamic = "force-dynamic";

export async function GET() {
  // backendConfigured: credenziali Admin complete (i dati pubblici hanno default in codice,
  // la chiave privata arriva dalle schede); storageConfigured: credenziali dell'archivio S3 presenti.
  const admin = adminCredentials();
  const storage = getStorageConfiguration();
  const backendConfigured = Boolean(admin.projectId && admin.clientEmail && admin.privateKey);
  return NextResponse.json({
    ok: true,
    backendConfigured,
    storageConfigured: Boolean(storage.config),
    storageMissing: storage.missing,
    service: "pedale-bellariese",
    at: new Date().toISOString(),
  });
}
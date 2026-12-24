import { NextRequest, NextResponse } from "next/server";
import { ensureFirebaseReady } from "@/lib/firebase/bootstrap";
import { setSetting } from "@/lib/firebase/firestore";
import { getSystemConfig, processQueue, releaseScheduledMessages } from "@/lib/notifications";
import { runReminders } from "@/lib/reminders";
import { cleanupStaleImportFiles } from "@/lib/import";
import { purgeExpiredRateLimits } from "@/lib/rate-limit";
import { runScheduledBackupIfDue } from "@/lib/backup-server";
import { getErrorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function run(req: NextRequest) {
  try {
    await ensureFirebaseReady();
    const system = await getSystemConfig();
    const secret = req.headers.get("x-cron-secret") || "";
    if (!system?.cron_secret || secret !== system.cron_secret) {
      return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
    }
    const released = await releaseScheduledMessages();
    const reminders = await runReminders();
    const processed = await processQueue(60);
    const importCleanup = await cleanupStaleImportFiles(7).catch((error) => {
      console.warn("[cron] pulizia import:", getErrorMessage(error));
      return { batches: 0, files: 0 };
    });
    const rateLimitPurge = await purgeExpiredRateLimits().catch(() => 0);
    const backup = await runScheduledBackupIfDue().catch((error) => {
      console.warn("[cron] backup:", getErrorMessage(error));
      return { ran: false, ok: false, message: getErrorMessage(error) };
    });
    const at = new Date().toISOString();
    // L'ultimo ciclo chiesto da GitHub Actions (header x-cron-source): la Messa
    // in esercizio lo usa se l'API pubblica di GitHub non risponde all'hosting.
    if ((req.headers.get("x-cron-source") || "").trim().toLowerCase() === "github-actions") {
      await setSetting("system", { ...system, github_cron_at: at }).catch((error) => {
        console.warn("[cron] ultimo ciclo GitHub:", getErrorMessage(error));
      });
    }
    return NextResponse.json({ ok: true, released, reminders, processed, importCleanup, rateLimitPurge, backup, at });
  } catch (error) {
    console.error("[cron]", error);
    return NextResponse.json({ ok: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  return run(req);
}

export async function GET(req: NextRequest) {
  return run(req);
}
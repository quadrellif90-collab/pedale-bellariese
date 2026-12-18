import { NextRequest, NextResponse } from "next/server";
import { ensureFirebaseReady } from "@/lib/firebase/bootstrap";
import { getSystemConfig, processQueue, releaseScheduledMessages } from "@/lib/notifications";
import { runReminders } from "@/lib/reminders";
import { cleanupStaleImportFiles } from "@/lib/import";
import { purgeExpiredRateLimits } from "@/lib/rate-limit";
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
    return NextResponse.json({ ok: true, released, reminders, processed, importCleanup, rateLimitPurge, at: new Date().toISOString() });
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
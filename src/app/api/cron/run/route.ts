import { NextRequest, NextResponse } from "next/server";
import { ensureFirebaseReady } from "@/lib/firebase/bootstrap";
import { setSetting } from "@/lib/firebase/firestore";
import { getSystemConfig } from "@/lib/notifications";
import { runCronCycle } from "@/lib/cron-cycle";
import { getErrorMessage, safeEqual } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function run(req: NextRequest) {
  try {
    await ensureFirebaseReady();
    const system = await getSystemConfig();
    const secret = req.headers.get("x-cron-secret") || "";
    if (!system?.cron_secret || !safeEqual(secret, system.cron_secret)) {
      return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
    }
    const cycle = await runCronCycle();
    // L'ultimo ciclo chiesto da un cron esterno (header x-cron-source: GitHub
    // Actions, ecc.): la Messa in esercizio lo usa se l'API pubblica di GitHub
    // non risponde all'hosting. Si rilegge system dopo il ciclo per non
    // sovrascrivere i campi aggiornati dal backup pianificato.
    const source = (req.headers.get("x-cron-source") || "").trim().slice(0, 40);
    if (source) {
      const current = await getSystemConfig().catch(() => ({}) as Record<string, any>);
      await setSetting("system", {
        ...current,
        github_cron_at: cycle.at,
        cron_external_source: source,
      }).catch((error) => {
        console.warn("[cron] ultimo ciclo esterno:", getErrorMessage(error));
      });
    }
    return NextResponse.json({ ok: true, ...cycle });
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

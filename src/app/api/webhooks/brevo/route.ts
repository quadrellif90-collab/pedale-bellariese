import { NextRequest, NextResponse } from "next/server";
import { Query } from "node-appwrite";
import { ensureAppReady } from "@/lib/appwrite/bootstrap";
import { listAllRows, listRows, updateRow } from "@/lib/appwrite/server";
import { getSystemConfig } from "@/lib/notifications";
import { logAudit } from "@/lib/audit";
import { getErrorMessage, normalizeEmail, parseJson } from "@/lib/utils";
import { normalizeBrevoEvent } from "@/lib/webhook-sync";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const HARD_EVENTS = new Set(["hard_bounce", "blocked", "spam", "invalid_email", "unsubscribed"]);
const SOFT_EVENTS = new Set(["soft_bounce", "deferred"]);

export async function POST(req: NextRequest) {
  try {
    await ensureAppReady();
    const system = await getSystemConfig();
    const expected = String(system?.brevo_webhook_secret || "");
    const received =
      req.nextUrl.searchParams.get("token") ||
      req.headers.get("x-brevo-token") ||
      req.headers.get("x-webhook-token") ||
      "";
    if (!expected || received !== expected) {
      return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
    }
    let payload: any = null;
    try {
      payload = await req.json();
    } catch {
      return NextResponse.json({ ok: true, skipped: "empty" });
    }
    const items: any[] = Array.isArray(payload) ? payload : [payload];
    let processed = 0;
    const now = new Date().toISOString();
    for (const item of items) {
      const event = normalizeBrevoEvent(item?.event || item?.eventName || item?.msg_status || "");
      const email = normalizeEmail(item?.email);
      if (!event || !email) continue;
      processed++;
      const isHard = HARD_EVENTS.has(event);
      const isSoft = SOFT_EVENTS.has(event);
      if (isHard) {
        const subs = await listAllRows("mailing_subscribers", [Query.equal("email", [email])], 50).catch(() => []);
        for (const sub of subs) {
          if (sub.status === "disiscritto") continue;
          await updateRow("mailing_subscribers", sub.$id, {
            status: "disiscritto",
            consent: false,
            unsubscribed_at: now,
          }).catch(() => undefined);
        }
        const members = await listRows("members", [Query.equal("email", [email])], 5).catch(() => []);
        for (const member of members) {
          const prefs = parseJson<any>(member.prefs, {});
          if (prefs.email_marketing === false && prefs.email_service === false) continue;
          await updateRow("members", member.$id, {
            prefs: JSON.stringify({ ...prefs, email_marketing: false }),
            updated_at: now,
          }).catch(() => undefined);
        }
      }
      if (isHard || isSoft) {
        const deliveries = await listRows(
          "message_deliveries",
          [Query.equal("address", [email]), Query.equal("channel", ["email"])],
          50,
        ).catch(() => []);
        for (const delivery of deliveries) {
          if (delivery.status === "fallita" || delivery.status === "saltata") continue;
          const patch: Record<string, any> = {
            last_error: `Brevo: ${event}${item?.reason ? ` (${String(item.reason).slice(0, 120)})` : ""}`,
          };
          if (isHard) patch.status = "fallita";
          await updateRow("message_deliveries", delivery.$id, patch).catch(() => undefined);
        }
      }
      await logAudit({
        actorName: "Brevo",
        action: "brevo.webhook",
        entityType: "email",
        entityId: email,
        summary: `Evento Brevo ${event}`,
        metadata: { event, messageId: item?.messageId || item?.["message-id"] || "" },
      });
    }
    return NextResponse.json({ ok: true, processed, at: now });
  } catch (error) {
    console.error("[brevo webhook]", error);
    return NextResponse.json({ ok: false, error: getErrorMessage(error) }, { status: 500 });
  }
}


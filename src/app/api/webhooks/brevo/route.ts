import { NextRequest, NextResponse } from "next/server";
import { ensureFirebaseReady } from "@/lib/firebase/bootstrap";
import { listAllDocs, listDocs, updateDoc, where, COLLECTIONS } from "@/lib/firebase/firestore";
import { getSystemConfig } from "@/lib/notifications";
import { logAudit } from "@/lib/audit";
import { mergePrefs } from "@/lib/defaults";
import { getErrorMessage, normalizeEmail } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const HARD_EVENTS = new Set(["hard_bounce", "blocked", "spam", "invalid_email", "unsubscribed"]);
const SOFT_EVENTS = new Set(["soft_bounce", "deferred"]);

/** Mappa gli eventi SendGrid e Brevo ai nostri nomi interni. */
function normalizeEvent(raw: unknown): string {
  const original = String(raw ?? "").toLowerCase();
  const key = original.replace(/[^a-z]/g, "");
  return {
    hardbounce: "hard_bounce",
    softbounce: "soft_bounce",
    hard_bounce: "hard_bounce",
    soft_bounce: "soft_bounce",
    bounced: "bounced",
    bounced_spam: "spam",
    unbounced: "delivered",
    invalid: "invalid_email",
    invalid_email: "invalid_email",
    unsubscribe: "unsubscribed",
    unsubscribed: "unsubscribed",
    spam: "spam",
    blocked: "blocked",
    deferred: "deferred",
    delivered: "delivered",
    opened: "opened",
    clicked: "clicked",
    request: "sent",
    sent: "sent",
  }[key] || original;
}

export async function POST(req: NextRequest) {
  try {
    await ensureFirebaseReady();
    const system = await getSystemConfig();
    const expected = String(system?.sendgrid_webhook_secret || system?.brevo_webhook_secret || "");
    const received =
      req.nextUrl.searchParams.get("token") ||
      req.headers.get("x-sendgrid-token") ||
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
    // SendGrid invia un array di eventi; Brevo un singolo evento per chiamata.
    const items: any[] = Array.isArray(payload) ? payload : [payload];
    let processed = 0;
    const now = new Date().toISOString();
    for (const item of items) {
      const event = normalizeEvent(item?.event || item?.msg_type || "");
      const email = normalizeEmail(item?.email);
      if (!event || !email) continue;
      processed++;
      const isHard = HARD_EVENTS.has(event);
      const isSoft = SOFT_EVENTS.has(event);
      if (isHard) {
        const subs = await listAllDocs(COLLECTIONS.mailingSubscribers, [where("email", "==", email)], null, 50).catch(() => []);
        for (const sub of subs) {
          if (sub.status === "disiscritto") continue;
          await updateDoc(COLLECTIONS.mailingSubscribers, sub.id, {
            status: "disiscritto",
            consent: false,
            unsubscribedAt: now,
          }).catch(() => undefined);
        }
        const members = await listDocs(COLLECTIONS.members, [where("email", "==", email)], null, 5).catch(() => []);
        for (const member of members) {
          const prefs = mergePrefs(member.prefs);
          if (!prefs.email_marketing) continue;
          await updateDoc(COLLECTIONS.members, member.id, {
            prefs: JSON.stringify({ ...prefs, email_marketing: false }),
          }).catch(() => undefined);
        }
      }
      if (isHard || isSoft) {
        const deliveries = await listDocs(
          COLLECTIONS.messageDeliveries,
          [where("address", "==", email), where("channel", "==", "email")],
          null,
          50,
        ).catch(() => []);
        for (const delivery of deliveries) {
          if (delivery.status === "fallita" || delivery.status === "saltata") continue;
          const patch: Record<string, any> = {
            lastError: `Webhook email: ${event}${item?.reason ? ` (${String(item.reason).slice(0, 120)})` : ""}`,
          };
          if (isHard) patch.status = "fallita";
          await updateDoc(COLLECTIONS.messageDeliveries, delivery.id, patch).catch(() => undefined);
        }
      }
      await logAudit({
        actorName: "Webhook email",
        action: "email.webhook",
        entityType: "email",
        entityId: email,
        summary: `Evento email ${event}`,
        metadata: { event, messageId: item?.messageId || item?.["message-id"] || item?.sg_message_id || "" },
      });
    }
    return NextResponse.json({ ok: true, processed, at: now });
  } catch (error) {
    console.error("[sendgrid webhook]", error);
    return NextResponse.json({ ok: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
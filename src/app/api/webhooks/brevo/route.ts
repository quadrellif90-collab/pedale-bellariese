import { NextRequest, NextResponse } from "next/server";
import { ensureFirebaseReady } from "@/lib/firebase/bootstrap";
import { docRef, getDoc, listAllDocs, listDocs, runTransaction, updateDoc, where, COLLECTIONS } from "@/lib/firebase/firestore";
import { getSystemConfig, recomputeMessageStats } from "@/lib/notifications";
import { logAudit } from "@/lib/audit";
import { mergePrefs } from "@/lib/defaults";
import { deliveryEngagementPatch, engagementEventKind } from "@/lib/communication-metrics";
import { getErrorMessage, normalizeEmail, safeEqual } from "@/lib/utils";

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
    open: "opened",
    opened: "opened",
    uniqueopened: "opened",
    click: "clicked",
    clicked: "clicked",
    uniqueclicked: "clicked",
    request: "sent",
    sent: "sent",
  }[key] || original;
}

/** Consegna email da aggiornare per un evento di apertura o click: prima per id
 *  della consegna passato nei custom_args del provider, altrimenti l'ultima
 *  email inviata a quell'indirizzo. */
async function findEmailDeliveryForEvent(item: any, email: string): Promise<any | null> {
  const customArgs = item?.custom_args && typeof item.custom_args === "object" ? item.custom_args : {};
  const deliveryId = String(item?.deliveryId || customArgs?.deliveryId || customArgs?.delivery_id || "").trim();
  if (deliveryId) {
    const row = await getDoc(COLLECTIONS.messageDeliveries, deliveryId).catch(() => null);
    if (row && row.channel === "email" && normalizeEmail(row.address) === email) return row;
  }
  const deliveries = await listDocs(
    COLLECTIONS.messageDeliveries,
    [where("address", "==", email), where("channel", "==", "email")],
    null,
    50,
  ).catch(() => []);
  const sent = deliveries
    .filter((row) => row.status === "inviata")
    .sort((a, b) => String(b.sentAt || "").localeCompare(String(a.sentAt || "")));
  return sent[0] || null;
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
    if (!expected || !safeEqual(received, expected)) {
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
    const touchedMessages = new Set<string>();
    for (const item of items) {
      const event = normalizeEvent(item?.event || item?.msg_type || "");
      const email = normalizeEmail(item?.email);
      if (!event || !email) continue;
      processed++;
      const isHard = HARD_EVENTS.has(event);
      const isSoft = SOFT_EVENTS.has(event);
      const kind = engagementEventKind(item?.event || item?.msg_type || "");
      if (kind) {
        const target = await findEmailDeliveryForEvent(item, email);
        if (target) {
          // Contatori in transazione: aperture e click ravvicinati non si sovrascrivono.
          await runTransaction(async (tx) => {
            const ref = docRef(COLLECTIONS.messageDeliveries, target.id);
            const snap = await tx.get(ref);
            if (!snap.exists) return;
            const patch = deliveryEngagementPatch(snap.data(), kind, now);
            if (patch) tx.update(ref, patch);
          }).catch(() => undefined);
          if (target.messageId) touchedMessages.add(String(target.messageId));
        }
      }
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
    for (const messageId of touchedMessages) {
      await recomputeMessageStats(messageId).catch((error) => console.warn("[sendgrid webhook] stats:", getErrorMessage(error)));
    }
    return NextResponse.json({ ok: true, processed, at: now });
  } catch (error) {
    console.error("[sendgrid webhook]", error);
    return NextResponse.json({ ok: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
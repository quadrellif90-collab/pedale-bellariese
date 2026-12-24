import { NextRequest, NextResponse } from "next/server";
import { createDoc, listDocs, updateDoc, where, COLLECTIONS } from "@/lib/firebase/firestore";
import { getSessionUser } from "@/lib/auth";
import { getErrorMessage, isPublicHttpsUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const session = await getSessionUser();
    if (!session) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const sub = body?.subscription;
    if (!sub?.endpoint || !isPublicHttpsUrl(sub.endpoint) || !sub?.keys?.p256dh || !sub?.keys?.auth) {
      return NextResponse.json({ error: "Sottoscrizione push non valida" }, { status: 400 });
    }
    const endpoint = String(sub.endpoint).slice(0, 500);
    const p256dh = String(sub.keys.p256dh).slice(0, 200);
    const auth = String(sub.keys.auth).slice(0, 100);
    const now = new Date().toISOString();
    const existing = await listDocs(COLLECTIONS.pushSubscriptions, [where("userId", "==", session.uid)], null, 50);
    const found = existing.find((row) => row.endpoint === endpoint);
    if (found) {
      await updateDoc(COLLECTIONS.pushSubscriptions, found.id, {
        p256dh,
        auth,
        active: true,
        lastSeenAt: now,
      });
    } else {
      await createDoc(COLLECTIONS.pushSubscriptions, {
        userId: session.uid,
        endpoint,
        p256dh,
        auth,
        userAgent: String(req.headers.get("user-agent") || "").slice(0, 250),
        active: true,
        createdAt: now,
        lastSeenAt: now,
      });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getSessionUser();
    if (!session) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const endpoint = String(body?.endpoint || "");
    if (!endpoint) return NextResponse.json({ error: "Endpoint mancante" }, { status: 400 });
    const existing = await listDocs(COLLECTIONS.pushSubscriptions, [where("userId", "==", session.uid)], null, 50);
    for (const row of existing.filter((r) => r.endpoint === endpoint)) {
      await updateDoc(COLLECTIONS.pushSubscriptions, row.id, { active: false, lastSeenAt: new Date().toISOString() });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
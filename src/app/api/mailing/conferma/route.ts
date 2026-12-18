import { NextRequest, NextResponse } from "next/server";
import { listDocs, updateDoc, where, COLLECTIONS } from "@/lib/firebase/firestore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const origin = process.env.APP_URL || req.nextUrl.origin;
  const token = req.nextUrl.searchParams.get("token") || "";
  let target = "/contatti?mailing=token-non-valido";
  try {
    if (token) {
      const rows = await listDocs(COLLECTIONS.mailingSubscribers, [where("token", "==", token)], null, 1);
      if (rows[0]) {
        await updateDoc(COLLECTIONS.mailingSubscribers, rows[0].id, {
          status: "confermato",
          consent: true,
          confirmed_at: new Date().toISOString(),
          unsubscribed_at: null,
        });
        target = "/contatti?mailing=confermato";
      }
    }
  } catch {
    target = "/contatti?mailing=errore";
  }
  return NextResponse.redirect(new URL(target, origin));
}
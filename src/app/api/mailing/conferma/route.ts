import { NextRequest, NextResponse } from "next/server";
import { Query, listRows, updateRow } from "@/lib/appwrite/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const origin = process.env.APP_URL || req.nextUrl.origin;
  const token = req.nextUrl.searchParams.get("token") || "";
  let target = "/contatti?mailing=token-non-valido";
  try {
    if (token) {
      const rows = await listRows("mailing_subscribers", [Query.equal("token", [token])], 1);
      if (rows[0]) {
        await updateRow("mailing_subscribers", rows[0].$id, {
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


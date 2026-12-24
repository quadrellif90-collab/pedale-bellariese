import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { getSessionCookie, getSessionUser, isStaff } from "@/lib/firebase/auth";
import { cachedContent } from "@/lib/content-cache";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * Stato di accesso per l'header del sito pubblico: legge il cookie di sessione
 * e risponde con `loggedIn`/`isStaff`. Le pagine pubbliche non leggono più la
 * sessione lato server, così il loro contenuto resta in cache condivisa.
 */
export async function GET() {
  try {
    const cookie = await getSessionCookie();
    if (!cookie) return NextResponse.json({ loggedIn: false, isStaff: false }, { headers: NO_STORE });
    const key = `session:${createHash("sha256").update(cookie).digest("hex").slice(0, 24)}`;
    const state = await cachedContent(key, { ttlSeconds: 30, tags: ["session"] }, async () => {
      const session = await getSessionUser();
      return { loggedIn: Boolean(session), isStaff: isStaff(session) };
    });
    return NextResponse.json(state, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ loggedIn: false, isStaff: false }, { headers: NO_STORE });
  }
}

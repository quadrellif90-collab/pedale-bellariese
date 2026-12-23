import { NextResponse } from "next/server";
import { getPublishedEvents } from "@/lib/content";
import { FEED_CACHE_CONTROL, buildIcs } from "@/lib/feeds";
import { siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Calendario pubblico degli eventi pubblicati: /eventi.ics (iCalendar, Europe/Rome).
 * Nessuna sessione: il feed è pubblico, con cache breve, e si aggiorna quando si
 * pubblica o modifica un evento.
 */
export async function GET() {
  const base = siteUrl();
  try {
    const events = await getPublishedEvents(200);
    const body = buildIcs(events, { baseUrl: base });
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="eventi.ics"',
        "Cache-Control": FEED_CACHE_CONTROL,
      },
    });
  } catch (error) {
    console.error("[feed eventi.ics]", error);
    return new NextResponse("Calendario non disponibile", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
}

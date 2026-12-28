import { NextResponse } from "next/server";
import { getEventBySlug } from "@/lib/content";
import { FEED_CACHE_CONTROL, buildEventIcs } from "@/lib/feeds";
import { siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Singolo evento pubblico in iCalendar: /eventi/<slug>/evento.ics (Europe/Rome).
 * Nessuna sessione: il file è pubblico, con cache breve, e 404 se l'evento non
 * esiste, non è pubblicato o non ha una data di inizio.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    const event = await getEventBySlug(slug);
    if (!event) {
      return new NextResponse("Evento non trovato", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    const body = buildEventIcs(event, { baseUrl: siteUrl() });
    if (!body) {
      return new NextResponse("Evento senza data", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'attachment; filename="evento.ics"',
        "Cache-Control": FEED_CACHE_CONTROL,
      },
    });
  } catch (error) {
    console.error("[evento evento.ics]", error);
    return new NextResponse("Calendario non disponibile", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
}

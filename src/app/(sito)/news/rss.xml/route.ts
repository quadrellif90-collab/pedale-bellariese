import { NextResponse } from "next/server";
import { getPublishedNews } from "@/lib/content";
import { FEED_CACHE_CONTROL, buildRss } from "@/lib/feeds";
import { SITE_DESCRIPTION, SITE_NAME, siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Feed RSS pubblico delle news pubblicate: /news/rss.xml.
 * Nessuna sessione: è pubblico, con cache breve, e si aggiorna quando si
 * pubblica o modifica una news.
 */
export async function GET() {
  const base = siteUrl();
  try {
    const posts = await getPublishedNews(50);
    const body = buildRss(posts, {
      baseUrl: base,
      title: `${SITE_NAME} — News`,
      description: SITE_DESCRIPTION,
    });
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "application/rss+xml; charset=utf-8",
        "Cache-Control": FEED_CACHE_CONTROL,
      },
    });
  } catch (error) {
    console.error("[feed news rss]", error);
    return new NextResponse("Feed non disponibile", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
}

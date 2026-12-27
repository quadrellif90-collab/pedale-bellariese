import { DEFAULT_SITE } from "@/lib/defaults";
import { buildLlmsTxt } from "@/lib/guide";
import { loadGuideDocument } from "@/lib/guide-server";
import { siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

/** Elenco in testo semplice delle sezioni della guida e dei link utili per gli assistenti. */
export async function GET() {
  const guide = await loadGuideDocument();
  const body = buildLlmsTxt({
    guide,
    baseUrl: siteUrl(),
    clubName: DEFAULT_SITE.club_name,
  });
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

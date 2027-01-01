import { getPublishedEvents, getPublishedNews } from "@/lib/content";
import { siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

const STATIC_ROUTES: { path: string; priority: number; changeFrequency: string }[] = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  { path: "/eventi", priority: 0.9, changeFrequency: "weekly" },
  { path: "/news", priority: 0.8, changeFrequency: "weekly" },
  { path: "/club", priority: 0.8, changeFrequency: "monthly" },
  { path: "/diventa-socio", priority: 0.8, changeFrequency: "monthly" },
  { path: "/vestiario", priority: 0.6, changeFrequency: "monthly" },
  { path: "/mappa", priority: 0.6, changeFrequency: "monthly" },
  { path: "/contatti", priority: 0.6, changeFrequency: "monthly" },
  { path: "/privacy", priority: 0.3, changeFrequency: "yearly" },
];

type SitemapEntry = { url: string; lastModified?: string; changeFrequency: string; priority: number };

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Converte date Firestore (Timestamp, Date o stringa) in ISO 8601, oppure undefined. */
function isoDate(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === "string") {
    const time = Date.parse(value);
    return Number.isFinite(time) ? new Date(time).toISOString() : undefined;
  }
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString() : undefined;
  if (typeof (value as { toDate?: () => Date }).toDate === "function") {
    const date = (value as { toDate: () => Date }).toDate();
    return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
  }
  return undefined;
}

function renderSitemap(entries: SitemapEntry[]): string {
  const rows = entries.map((entry) => {
    const parts = [`<loc>${escapeXml(entry.url)}</loc>`];
    if (entry.lastModified) parts.push(`<lastmod>${escapeXml(entry.lastModified)}</lastmod>`);
    parts.push(`<changefreq>${escapeXml(entry.changeFrequency)}</changefreq>`);
    parts.push(`<priority>${entry.priority.toFixed(1)}</priority>`);
    return `<url>${parts.join("")}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join("\n")}\n</urlset>\n`;
}

/** Sitemap XML con cache breve (una rotta esplicita permette l'header Cache-Control,
 *  che `sitemap.ts` non consente). */
export async function GET() {
  const base = siteUrl();
  const entries: SitemapEntry[] = STATIC_ROUTES.map((route) => ({
    url: `${base}${route.path}`,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
  try {
    const [events, news] = await Promise.all([getPublishedEvents(100), getPublishedNews(100)]);
    for (const event of events) {
      if (event?.slug) entries.push({ url: `${base}/eventi/${event.slug}`, changeFrequency: "weekly", priority: 0.7 });
    }
    for (const post of news) {
      if (post?.slug) {
        entries.push({
          url: `${base}/news/${post.slug}`,
          lastModified: isoDate(post.updatedAt || post.publishedAt),
          changeFrequency: "monthly",
          priority: 0.6,
        });
      }
    }
  } catch {
    // Senza backend la sitemap resta con le pagine statiche.
  }
  return new Response(renderSitemap(entries), {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  });
}

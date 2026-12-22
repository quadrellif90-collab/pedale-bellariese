import type { MetadataRoute } from "next";
import { getPublishedEvents, getPublishedNews } from "@/lib/content";
import { siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

const STATIC_ROUTES: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  { path: "/eventi", priority: 0.9, changeFrequency: "weekly" },
  { path: "/news", priority: 0.8, changeFrequency: "weekly" },
  { path: "/club", priority: 0.8, changeFrequency: "monthly" },
  { path: "/diventa-socio", priority: 0.8, changeFrequency: "monthly" },
  { path: "/vestiario", priority: 0.6, changeFrequency: "monthly" },
  { path: "/contatti", priority: 0.6, changeFrequency: "monthly" },
  { path: "/privacy", priority: 0.3, changeFrequency: "yearly" },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const entries: MetadataRoute.Sitemap = STATIC_ROUTES.map((r) => ({
    url: `${base}${r.path}`,
    changeFrequency: r.changeFrequency,
    priority: r.priority,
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
          lastModified: post.updatedAt || post.publishedAt || undefined,
          changeFrequency: "monthly",
          priority: 0.6,
        });
      }
    }
  } catch {
    // Senza backend la sitemap resta con le pagine statiche.
  }
  return entries;
}

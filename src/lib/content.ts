import "server-only";
import { cache } from "react";
import { Query, getRowSafe, getSetting, isAppwriteConfigured, listRows, safeListRows, type AppRow } from "./appwrite/server";
import { ensureAppReady } from "./appwrite/bootstrap";
import { DEFAULT_PAGES, DEFAULT_SITE, type SiteSettings } from "./defaults";

async function ready() {
  if (!isAppwriteConfigured()) return;
  await ensureAppReady().catch(() => undefined);
}

export const getSiteSettings = cache(async (): Promise<SiteSettings> => {
  await ready();
  const raw = await getSetting<any>("site", {});
  return { ...DEFAULT_SITE, ...(raw || {}) };
});

export async function getSitePage(slug: string): Promise<{
  slug: string;
  title: string;
  subtitle: string;
  body_md: string;
  cover_file_id?: string;
}> {
  await ready();
  let row: AppRow | null = null;
  try {
    row = await getRowSafe("site_pages", slug);
  } catch {
    row = null;
  }
  if (row && row.status !== "draft") {
    return {
      slug: row.slug || slug,
      title: row.title || "",
      subtitle: row.subtitle || "",
      body_md: row.body_md || "",
      cover_file_id: row.cover_file_id || "",
    };
  }
  const fallback = DEFAULT_PAGES.find((p) => p.slug === slug);
  if (fallback) return fallback;
  return { slug, title: "Pagina", subtitle: "", body_md: "" };
}

export async function getPublishedNews(limit = 12): Promise<AppRow[]> {
  await ready();
  const rows = await safeListRows<AppRow>("news_posts", [Query.equal("status", ["published"])], 100);
  return rows
    .sort((a, b) => String(b.published_at || b.created_at || "").localeCompare(String(a.published_at || a.created_at || "")))
    .slice(0, limit);
}

export async function getNewsBySlug(slug: string): Promise<AppRow | null> {
  await ready();
  const rows = await safeListRows<AppRow>("news_posts", [Query.equal("slug", [slug])], 10);
  return rows.find((r) => r.status === "published") || null;
}

export async function getPublishedEvents(limit = 50): Promise<AppRow[]> {
  await ready();
  const rows = await safeListRows<AppRow>("events", [Query.equal("status", ["published"])], 100);
  return rows
    .sort((a, b) => String(a.start_at || "").localeCompare(String(b.start_at || "")))
    .slice(0, limit);
}

export async function getEventBySlug(slug: string): Promise<AppRow | null> {
  await ready();
  const rows = await safeListRows<AppRow>("events", [Query.equal("slug", [slug])], 10);
  return rows.find((r) => r.status === "published") || null;
}

export async function getSponsors(): Promise<AppRow[]> {
  await ready();
  const rows = await safeListRows<AppRow>("sponsors", [Query.equal("active", [true])], 50);
  return rows.sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0));
}

export async function getOpenCampaigns(): Promise<AppRow[]> {
  await ready();
  const rows = await safeListRows<AppRow>("order_campaigns", [Query.equal("status", ["open"])], 50);
  return rows.sort((a, b) => String(a.closes_at || "").localeCompare(String(b.closes_at || "")));
}

export async function getCampaignItems(campaignId: string): Promise<AppRow[]> {
  const rows = await safeListRows<AppRow>("campaign_items", [Query.equal("campaign_id", [campaignId])], 100);
  return rows.filter((r) => r.active !== false).sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0));
}

export async function getGarment(garmentId: string): Promise<AppRow | null> {
  if (!garmentId) return null;
  try {
    return await getRowSafe("garments", garmentId);
  } catch {
    return null;
  }
}

export async function getVariantsForGarment(garmentId: string): Promise<AppRow[]> {
  const rows = await safeListRows<AppRow>("garment_variants", [Query.equal("garment_id", [garmentId])], 100);
  return rows.filter((r) => r.active !== false).sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0));
}

export async function getMyNotifications(userId: string, limit = 30): Promise<AppRow[]> {
  const rows = await safeListRows<AppRow>("notifications", [Query.equal("user_id", [userId])], 100);
  return rows
    .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))
    .slice(0, limit);
}

export async function getUnreadNotificationCount(userId: string): Promise<number> {
  const rows = await getMyNotifications(userId, 100);
  return rows.filter((n) => !n.read_at).length;
}

export async function getMemberCertificates(memberId: string): Promise<AppRow[]> {
  const rows = await safeListRows<AppRow>("medical_certificates", [Query.equal("member_id", [memberId])], 100);
  return rows.sort((a, b) => String(b.uploaded_at || "").localeCompare(String(a.uploaded_at || "")));
}

export async function getMemberDocuments(memberId: string): Promise<AppRow[]> {
  const rows = await safeListRows<AppRow>("member_documents", [Query.equal("member_id", [memberId])], 100);
  return rows.sort((a, b) => String(b.uploaded_at || "").localeCompare(String(a.uploaded_at || "")));
}

export async function getMemberMemberships(memberId: string): Promise<AppRow[]> {
  const rows = await safeListRows<AppRow>("memberships", [Query.equal("member_id", [memberId])], 100);
  return rows.sort((a, b) => Number(b.season_year || 0) - Number(a.season_year || 0));
}


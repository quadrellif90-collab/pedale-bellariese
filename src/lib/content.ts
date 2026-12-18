import "server-only";
import { cache } from "react";
import { getDoc, getSetting, listDocs, where, orderBy, COLLECTIONS } from "@/lib/firebase/firestore";
import { DEFAULT_PAGES, DEFAULT_SITE, type SiteSettings } from "./defaults";

export const getSiteSettings = cache(async (): Promise<SiteSettings> => {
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
  let row: any = null;
  try {
    row = await getDoc(COLLECTIONS.sitePages, slug);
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

export async function getPublishedNews(limit = 12): Promise<any[]> {
  const rows = await listDocs<any>(COLLECTIONS.newsPosts, [where("status", "==", "published")], orderBy("publishedAt", "desc"), limit);
  return rows;
}

export async function getNewsBySlug(slug: string): Promise<any | null> {
  const rows = await listDocs<any>(COLLECTIONS.newsPosts, [where("slug", "==", slug)], null, 10);
  return rows.find((r) => r.status === "published") || null;
}

export async function getPublishedEvents(limit = 50): Promise<any[]> {
  const rows = await listDocs<any>(COLLECTIONS.events, [where("status", "==", "published")], orderBy("startAt", "asc"), limit);
  return rows;
}

export async function getEventBySlug(slug: string): Promise<any | null> {
  const rows = await listDocs<any>(COLLECTIONS.events, [where("slug", "==", slug)], null, 10);
  return rows.find((r) => r.status === "published") || null;
}

export async function getSponsors(): Promise<any[]> {
  const rows = await listDocs<any>(COLLECTIONS.sponsors, [where("active", "==", true)], orderBy("sortOrder", "asc"), 50);
  return rows;
}

export async function getOpenCampaigns(): Promise<any[]> {
  const rows = await listDocs<any>(COLLECTIONS.orderCampaigns, [where("status", "==", "open")], orderBy("closesAt", "asc"), 50);
  return rows;
}

export async function getCampaignItems(campaignId: string): Promise<any[]> {
  const rows = await listDocs<any>(COLLECTIONS.campaignItems, [where("campaignId", "==", campaignId)], orderBy("sortOrder", "asc"), 100);
  return rows.filter((r) => r.active !== false);
}

export async function getGarment(garmentId: string): Promise<any | null> {
  if (!garmentId) return null;
  try {
    return await getDoc(COLLECTIONS.garments, garmentId);
  } catch {
    return null;
  }
}

export async function getVariantsForGarment(garmentId: string): Promise<any[]> {
  const rows = await listDocs<any>(COLLECTIONS.garmentVariants, [where("garmentId", "==", garmentId)], orderBy("sortOrder", "asc"), 100);
  return rows.filter((r) => r.active !== false);
}

export async function getMyNotifications(userId: string, limit = 30): Promise<any[]> {
  const rows = await listDocs<any>(COLLECTIONS.notifications, [where("userId", "==", userId)], orderBy("createdAt", "desc"), limit);
  return rows;
}

export async function getUnreadNotificationCount(userId: string): Promise<number> {
  const rows = await getMyNotifications(userId, 100);
  return rows.filter((n) => !n.readAt).length;
}

export async function getMemberCertificates(memberId: string): Promise<any[]> {
  const rows = await listDocs<any>(COLLECTIONS.medicalCertificates, [where("memberId", "==", memberId)], orderBy("uploadedAt", "desc"), 100);
  return rows;
}

export async function getMemberDocuments(memberId: string): Promise<any[]> {
  const rows = await listDocs<any>(COLLECTIONS.memberDocuments, [where("memberId", "==", memberId)], orderBy("uploadedAt", "desc"), 100);
  return rows;
}

export async function getMemberMemberships(memberId: string): Promise<any[]> {
  const rows = await listDocs<any>(COLLECTIONS.memberships, [where("memberId", "==", memberId)], orderBy("seasonYear", "desc"), 100);
  return rows;
}


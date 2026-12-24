import "server-only";
import { cache } from "react";
import { getDoc, getSetting, listDocs, where, orderBy, COLLECTIONS } from "@/lib/firebase/firestore";
import { DEFAULT_PAGES, DEFAULT_SITE, type SiteSettings } from "./defaults";

function warnContent(what: string, error: unknown): void {
  console.warn(`[content] ${what}:`, error instanceof Error ? error.message : error);
}

/** Impostazioni del sito: se il backend non risponde si usa il testo di riserva,
 *  così il sito pubblico resta in piedi (il dettaglio dell'errore va nei log). */
export const getSiteSettings = cache(async (): Promise<SiteSettings> => {
  try {
    const raw = await getSetting<any>("site", {});
    return { ...DEFAULT_SITE, ...(raw || {}) };
  } catch (error) {
    warnContent("impostazioni sito non leggibili, uso i valori predefiniti", error);
    return { ...DEFAULT_SITE };
  }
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
      body_md: row.bodyMd || "",
      cover_file_id: row.coverFileId || "",
    };
  }
  const fallback = DEFAULT_PAGES.find((p) => p.slug === slug);
  if (fallback) return fallback;
  return { slug, title: "Pagina", subtitle: "", body_md: "" };
}

export async function getPublishedNews(limit = 12): Promise<any[]> {
  try {
    const rows = await listDocs<any>(COLLECTIONS.newsPosts, [where("status", "==", "published")], orderBy("publishedAt", "desc"), limit);
    return rows;
  } catch (error) {
    warnContent("news pubblicate non leggibili", error);
    return [];
  }
}

export async function getNewsBySlug(slug: string): Promise<any | null> {
  try {
    const rows = await listDocs<any>(COLLECTIONS.newsPosts, [where("slug", "==", slug)], null, 10);
    return rows.find((r) => r.status === "published") || null;
  } catch (error) {
    warnContent("news non leggibile", error);
    return null;
  }
}

export async function getPublishedEvents(limit = 50): Promise<any[]> {
  try {
    const rows = await listDocs<any>(COLLECTIONS.events, [where("status", "==", "published")], orderBy("startAt", "asc"), limit);
    return rows;
  } catch (error) {
    warnContent("eventi pubblicati non leggibili", error);
    return [];
  }
}

export async function getEventBySlug(slug: string): Promise<any | null> {
  try {
    const rows = await listDocs<any>(COLLECTIONS.events, [where("slug", "==", slug)], null, 10);
    return rows.find((r) => r.status === "published") || null;
  } catch (error) {
    warnContent("evento non leggibile", error);
    return null;
  }
}

export async function getSponsors(): Promise<any[]> {
  try {
    const rows = await listDocs<any>(COLLECTIONS.sponsors, [where("active", "==", true)], orderBy("sortOrder", "asc"), 50);
    return rows;
  } catch (error) {
    warnContent("sponsor non leggibili", error);
    return [];
  }
}

export async function getOpenCampaigns(): Promise<any[]> {
  try {
    const rows = await listDocs<any>(COLLECTIONS.orderCampaigns, [where("status", "==", "open")], orderBy("closesAt", "asc"), 50);
    return rows;
  } catch (error) {
    warnContent("campagne vestiario non leggibili", error);
    return [];
  }
}

export async function getCampaignItems(campaignId: string): Promise<any[]> {
  // Ordinamento in memoria: l'indice composto campaignId + sortOrder non è in firestore.indexes.json.
  const rows = await listDocs<any>(COLLECTIONS.campaignItems, [where("campaignId", "==", campaignId)], null, 100);
  return rows
    .filter((r) => r.active !== false)
    .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0));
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
  try {
    const rows = await listDocs<any>(COLLECTIONS.garmentVariants, [where("garmentId", "==", garmentId)], null, 100);
    return rows
      .filter((r) => r.active !== false)
      .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0));
  } catch (error) {
    warnContent("varianti capo non leggibili", error);
    return [];
  }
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
  // L'indice composto memberId + uploadedAt DESC non è in firestore.indexes.json:
  // si legge per socio (lista corta) e si ordina in memoria.
  const rows = await listDocs<any>(COLLECTIONS.medicalCertificates, [where("memberId", "==", memberId)], null, 100);
  return rows.sort((a, b) => String(b.uploadedAt || "").localeCompare(String(a.uploadedAt || "")));
}

export async function getMemberDocuments(memberId: string): Promise<any[]> {
  const rows = await listDocs<any>(COLLECTIONS.memberDocuments, [where("memberId", "==", memberId)], null, 100);
  return rows.sort((a, b) => String(b.uploadedAt || "").localeCompare(String(a.uploadedAt || "")));
}

export async function getMemberMemberships(memberId: string): Promise<any[]> {
  // L'indice memberId + seasonYear è solo ASC: si ordina in memoria dalla stagione più recente.
  const rows = await listDocs<any>(COLLECTIONS.memberships, [where("memberId", "==", memberId)], null, 100);
  return rows.sort((a, b) => Number(b.seasonYear || 0) - Number(a.seasonYear || 0));
}


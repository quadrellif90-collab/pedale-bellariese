import "server-only";
import { getDoc, getSetting, listDocs, countDocs, where, orderBy, COLLECTIONS } from "@/lib/firebase/firestore";
import { cachedContent } from "./content-cache";
import { DEFAULT_PAGES, DEFAULT_SITE, type SiteSettings } from "./defaults";

/** Durate della cache condivisa dei contenuti pubblici: i salvataggi nelle azioni
 *  invalidano subito i tag interessati, il TTL è solo una rete di sicurezza. */
const TTL_LIST_SECONDS = 120;
const TTL_DETAIL_SECONDS = 300;
const TTL_SETTINGS_SECONDS = 300;
const TTL_COUNT_SECONDS = 60;

function warnContent(what: string, error: unknown): void {
  console.warn(`[content] ${what}:`, error instanceof Error ? error.message : error);
}

/** Impostazioni del sito: se il backend non risponde si usa il testo di riserva,
 *  così il sito pubblico resta in piedi (il dettaglio dell'errore va nei log). */
export async function getSiteSettings(): Promise<SiteSettings> {
  try {
    return await cachedContent("site:settings", { ttlSeconds: TTL_SETTINGS_SECONDS, tags: ["site"] }, async () => {
      const raw = await getSetting<any>("site", {});
      return { ...DEFAULT_SITE, ...(raw || {}) } as SiteSettings;
    });
  } catch (error) {
    warnContent("impostazioni sito non leggibili, uso i valori predefiniti", error);
    return { ...DEFAULT_SITE };
  }
}

function fallbackPage(slug: string) {
  const fallback = DEFAULT_PAGES.find((p) => p.slug === slug);
  if (fallback) return fallback;
  return { slug, title: "Pagina", subtitle: "", body_md: "" };
}

export async function getSitePage(slug: string): Promise<{
  slug: string;
  title: string;
  subtitle: string;
  body_md: string;
  cover_file_id?: string;
}> {
  try {
    return await cachedContent(`site:page:${slug}`, { ttlSeconds: TTL_SETTINGS_SECONDS, tags: ["pages"] }, async () => {
      const row: any = await getDoc(COLLECTIONS.sitePages, slug);
      if (row && row.status !== "draft") {
        return {
          slug: row.slug || slug,
          title: row.title || "",
          subtitle: row.subtitle || "",
          body_md: row.bodyMd || "",
          cover_file_id: row.coverFileId || "",
        };
      }
      return fallbackPage(slug);
    });
  } catch (error) {
    warnContent("pagina non leggibile", error);
    return fallbackPage(slug);
  }
}

export async function getPublishedNews(limit = 12): Promise<any[]> {
  try {
    return await cachedContent(`news:list:${limit}`, { ttlSeconds: TTL_LIST_SECONDS, tags: ["news"] }, () =>
      listDocs<any>(COLLECTIONS.newsPosts, [where("status", "==", "published")], orderBy("publishedAt", "desc"), limit),
    );
  } catch (error) {
    warnContent("news pubblicate non leggibili", error);
    return [];
  }
}

export async function getNewsBySlug(slug: string): Promise<any | null> {
  try {
    return await cachedContent(`news:slug:${slug}`, { ttlSeconds: TTL_DETAIL_SECONDS, tags: ["news"] }, async () => {
      const rows = await listDocs<any>(COLLECTIONS.newsPosts, [where("slug", "==", slug)], null, 10);
      return rows.find((r) => r.status === "published") || null;
    });
  } catch (error) {
    warnContent("news non leggibile", error);
    return null;
  }
}

export async function getPublishedEvents(limit = 50): Promise<any[]> {
  try {
    return await cachedContent(`events:list:${limit}`, { ttlSeconds: TTL_LIST_SECONDS, tags: ["events"] }, () =>
      listDocs<any>(COLLECTIONS.events, [where("status", "==", "published")], orderBy("startAt", "asc"), limit),
    );
  } catch (error) {
    warnContent("eventi pubblicati non leggibili", error);
    return [];
  }
}

export async function getEventBySlug(slug: string): Promise<any | null> {
  try {
    return await cachedContent(`events:slug:${slug}`, { ttlSeconds: TTL_DETAIL_SECONDS, tags: ["events"] }, async () => {
      const rows = await listDocs<any>(COLLECTIONS.events, [where("slug", "==", slug)], null, 10);
      return rows.find((r) => r.status === "published") || null;
    });
  } catch (error) {
    warnContent("evento non leggibile", error);
    return null;
  }
}

export async function getSponsors(): Promise<any[]> {
  try {
    return await cachedContent("sponsors:active", { ttlSeconds: TTL_SETTINGS_SECONDS, tags: ["sponsors"] }, () =>
      listDocs<any>(COLLECTIONS.sponsors, [where("active", "==", true)], orderBy("sortOrder", "asc"), 50),
    );
  } catch (error) {
    warnContent("sponsor non leggibili", error);
    return [];
  }
}

export async function getOpenCampaigns(): Promise<any[]> {
  try {
    return await cachedContent("campaigns:open", { ttlSeconds: TTL_LIST_SECONDS, tags: ["campaigns"] }, () =>
      listDocs<any>(COLLECTIONS.orderCampaigns, [where("status", "==", "open")], orderBy("closesAt", "asc"), 50),
    );
  } catch (error) {
    warnContent("campagne vestiario non leggibili", error);
    return [];
  }
}

export async function getCampaignItems(campaignId: string): Promise<any[]> {
  try {
    return await cachedContent(`campaign:${campaignId}:items`, { ttlSeconds: TTL_LIST_SECONDS, tags: ["campaigns"] }, async () => {
      // Ordinamento in memoria: l'indice composto campaignId + sortOrder non è in firestore.indexes.json.
      const rows = await listDocs<any>(COLLECTIONS.campaignItems, [where("campaignId", "==", campaignId)], null, 100);
      return rows
        .filter((r) => r.active !== false)
        .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0));
    });
  } catch (error) {
    warnContent("righe campagna non leggibili", error);
    return [];
  }
}

export async function getGarment(garmentId: string): Promise<any | null> {
  if (!garmentId) return null;
  try {
    return await cachedContent(`garment:${garmentId}`, { ttlSeconds: TTL_DETAIL_SECONDS, tags: ["campaigns"] }, () =>
      getDoc(COLLECTIONS.garments, garmentId),
    );
  } catch {
    return null;
  }
}

export async function getVariantsForGarment(garmentId: string): Promise<any[]> {
  try {
    return await cachedContent(`variants:${garmentId}`, { ttlSeconds: TTL_LIST_SECONDS, tags: ["campaigns"] }, async () => {
      const rows = await listDocs<any>(COLLECTIONS.garmentVariants, [where("garmentId", "==", garmentId)], null, 100);
      return rows
        .filter((r) => r.active !== false)
        .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0));
    });
  } catch (error) {
    warnContent("varianti capo non leggibili", error);
    return [];
  }
}

/** Numero di soci attivi mostrato nella home: query di aggregazione in cache,
 *  così la home non legge Firestore a ogni visita. */
export async function getActiveMembersCount(): Promise<number> {
  try {
    return await cachedContent("members:active-count", { ttlSeconds: TTL_COUNT_SECONDS, tags: ["members"] }, () =>
      countDocs(COLLECTIONS.members, [where("status", "==", "attivo")]),
    );
  } catch (error) {
    warnContent("conteggio soci attivi non disponibile", error);
    return 0;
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

export async function getMemberPayments(memberId: string): Promise<any[]> {
  const rows = await listDocs<any>(COLLECTIONS.payments, [where("memberId", "==", memberId)], null, 200);
  return rows.sort((a, b) => String(b.paidOn || b.createdAt || "").localeCompare(String(a.paidOn || a.createdAt || "")));
}

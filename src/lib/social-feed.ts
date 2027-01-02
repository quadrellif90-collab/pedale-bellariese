import "server-only";
import {
  mergeSocialGallery,
  normalizeCuratedSocialPost,
  normalizeFacebookApiPost,
  normalizeInstagramApiMedia,
  type SocialGalleryItem,
} from "./social-gallery";
import { COLLECTIONS, listDocs, orderBy, where } from "@/lib/data/db";

async function fetchJson(url: string, accessToken: string): Promise<any | null> {
  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * Feed ufficiale facoltativo. I token restano server-only nelle env Render e
 * non vengono mai inviati al browser. Senza Meta app/token approvati resta
 * attiva la gallery curata e moderata dallo staff.
 */
export async function getMemberSocialGallery(limit = 24): Promise<{ items: SocialGalleryItem[]; apiConfigured: boolean }> {
  const curatedRows = await listDocs<any>(
    COLLECTIONS.socialPosts,
    [where("status", "==", "published")],
    orderBy("publishedAt", "desc"),
    50,
  ).catch(() => []);
  const items = curatedRows.map(normalizeCuratedSocialPost).filter(Boolean) as SocialGalleryItem[];

  const instagramUserId = String(process.env.META_INSTAGRAM_USER_ID || "").trim();
  const instagramToken = String(process.env.META_INSTAGRAM_ACCESS_TOKEN || "").trim();
  const facebookPageId = String(process.env.META_FACEBOOK_PAGE_ID || "").trim();
  const facebookToken = String(process.env.META_FACEBOOK_PAGE_ACCESS_TOKEN || "").trim();
  const apiConfigured = Boolean((instagramUserId && instagramToken) || (facebookPageId && facebookToken));

  const requests: Array<Promise<void>> = [];
  if (instagramUserId && instagramToken) {
    const fields = "id,caption,media_type,media_url,permalink,thumbnail_url,timestamp";
    const url = `https://graph.facebook.com/v25.0/${encodeURIComponent(instagramUserId)}/media?fields=${encodeURIComponent(fields)}&limit=12`;
    requests.push(fetchJson(url, instagramToken).then((data) => {
      for (const row of Array.isArray(data?.data) ? data.data : []) {
        const item = normalizeInstagramApiMedia(row);
        if (item) items.push(item);
      }
    }));
  }
  if (facebookPageId && facebookToken) {
    const fields = "id,message,story,full_picture,permalink_url,created_time";
    const url = `https://graph.facebook.com/v25.0/${encodeURIComponent(facebookPageId)}/posts?fields=${encodeURIComponent(fields)}&limit=12`;
    requests.push(fetchJson(url, facebookToken).then((data) => {
      for (const row of Array.isArray(data?.data) ? data.data : []) {
        const item = normalizeFacebookApiPost(row);
        if (item) items.push(item);
      }
    }));
  }
  await Promise.all(requests);
  return { items: mergeSocialGallery(items, limit), apiConfigured };
}

export function socialApiStatus() {
  return {
    instagram: Boolean(process.env.META_INSTAGRAM_USER_ID && process.env.META_INSTAGRAM_ACCESS_TOKEN),
    facebook: Boolean(process.env.META_FACEBOOK_PAGE_ID && process.env.META_FACEBOOK_PAGE_ACCESS_TOKEN),
  };
}

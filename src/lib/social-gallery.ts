export type SocialPlatform = "instagram" | "facebook";
export type SocialPostStatus = "draft" | "published" | "hidden";

export type SocialGalleryItem = {
  id: string;
  platform: SocialPlatform;
  url: string;
  embedUrl: string;
  title: string;
  caption: string;
  imageUrl: string;
  publishedAt: string;
  source: "curated" | "instagram-api" | "facebook-api";
  consentConfirmed: boolean;
};

const INSTAGRAM_HOSTS = new Set(["instagram.com", "www.instagram.com"]);
const FACEBOOK_HOSTS = new Set(["facebook.com", "www.facebook.com", "m.facebook.com", "fb.watch"]);

function clean(value: unknown, max = 500): string {
  return String(value || "").trim().slice(0, max);
}

export function parseSocialUrl(raw: unknown): { platform: SocialPlatform; url: string; embedUrl: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(clean(raw, 1000));
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase();
  parsed.hash = "";

  if (INSTAGRAM_HOSTS.has(host)) {
    const match = parsed.pathname.match(/^\/(p|reel|tv)\/([A-Za-z0-9_-]+)\/?$/);
    if (!match) return null;
    const url = `https://www.instagram.com/${match[1]}/${match[2]}/`;
    return { platform: "instagram", url, embedUrl: `${url}embed/` };
  }

  if (FACEBOOK_HOSTS.has(host)) {
    const path = parsed.pathname.replace(/\/+$/, "") || "/";
    const isGroup = /^\/groups\/[^/]+(?:\/posts\/[^/]+|\/permalink\/[^/]+)?$/.test(path);
    const isPost = /^\/(?:[^/]+\/posts\/[^/]+|permalink\.php|photo(?:\.php)?|watch|reel\/[^/]+|share\/(?:p|r|v)\/[^/]+)$/.test(path) || host === "fb.watch";
    if (!isGroup && !isPost) return null;
    const url = parsed.toString();
    // Meta documents Embedded Posts for public Page/profile posts, not group feeds.
    // Group links stay click-through cards; never pretend a private group can embed.
    const embedUrl = isGroup
      ? ""
      : `https://www.facebook.com/plugins/${path.includes("/watch") || path.includes("/reel/") || host === "fb.watch" ? "video" : "post"}.php?href=${encodeURIComponent(url)}&show_text=true&width=500`;
    return { platform: "facebook", url, embedUrl };
  }
  return null;
}

export function normalizeCuratedSocialPost(row: any): SocialGalleryItem | null {
  if (!row || row.status !== "published" || row.consentConfirmed !== true) return null;
  const parsed = parseSocialUrl(row.url);
  if (!parsed) return null;
  return {
    id: clean(row.id, 120),
    platform: parsed.platform,
    url: parsed.url,
    embedUrl: parsed.embedUrl,
    title: clean(row.title, 160) || (parsed.platform === "instagram" ? "Post Instagram del club" : "Post Facebook del club"),
    caption: clean(row.caption, 600),
    imageUrl: "",
    publishedAt: clean(row.publishedAt || row.createdAt, 40),
    source: "curated",
    consentConfirmed: true,
  };
}

export function normalizeInstagramApiMedia(row: any): SocialGalleryItem | null {
  const parsed = parseSocialUrl(row?.permalink);
  if (!parsed || parsed.platform !== "instagram") return null;
  const imageUrl = clean(row.thumbnail_url || row.media_url, 1000);
  return {
    id: `ig-${clean(row.id, 120)}`,
    platform: "instagram",
    url: parsed.url,
    embedUrl: parsed.embedUrl,
    title: "Instagram Pedale Bellariese",
    caption: clean(row.caption, 600),
    imageUrl: /^https:\/\//.test(imageUrl) ? imageUrl : "",
    publishedAt: clean(row.timestamp, 40),
    source: "instagram-api",
    consentConfirmed: true,
  };
}

export function normalizeFacebookApiPost(row: any): SocialGalleryItem | null {
  const parsed = parseSocialUrl(row?.permalink_url);
  if (!parsed || parsed.platform !== "facebook") return null;
  const imageUrl = clean(row.full_picture, 1000);
  return {
    id: `fb-${clean(row.id, 120)}`,
    platform: "facebook",
    url: parsed.url,
    embedUrl: parsed.embedUrl,
    title: "Facebook Pedale Bellariese",
    caption: clean(row.message || row.story, 600),
    imageUrl: /^https:\/\//.test(imageUrl) ? imageUrl : "",
    publishedAt: clean(row.created_time, 40),
    source: "facebook-api",
    consentConfirmed: true,
  };
}

export function mergeSocialGallery(items: SocialGalleryItem[], limit = 24): SocialGalleryItem[] {
  const seen = new Set<string>();
  return items
    .filter((item) => {
      if (!item.url || seen.has(item.url)) return false;
      seen.add(item.url);
      return true;
    })
    .sort((a, b) => String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")))
    .slice(0, limit);
}

export const OFFICIAL_FACEBOOK_URL = "https://www.facebook.com/groups/245362227733681";
export const OFFICIAL_INSTAGRAM_URL = "https://www.instagram.com/pedalebellariese/";

export type SocialPlatform = "facebook" | "instagram";
export type SocialVisibility = "private" | "staff";

export type SocialFollowState = {
  following: boolean;
  profileUrl: string;
  profileHandle: string;
  visibility: SocialVisibility;
  confirmedAt: string;
  updatedAt: string;
};

export type SocialFollows = Record<SocialPlatform, SocialFollowState>;

const EMPTY_STATE: SocialFollowState = {
  following: false,
  profileUrl: "",
  profileHandle: "",
  visibility: "private",
  confirmedAt: "",
  updatedAt: "",
};

export const SOCIAL_PLATFORMS: Array<{
  id: SocialPlatform;
  label: string;
  officialUrl: string;
  actionLabel: string;
  profilePlaceholder: string;
}> = [
  {
    id: "facebook",
    label: "Facebook",
    officialUrl: OFFICIAL_FACEBOOK_URL,
    actionLabel: "Segui su Facebook",
    profilePlaceholder: "facebook.com/tuonome oppure nome profilo",
  },
  {
    id: "instagram",
    label: "Instagram",
    officialUrl: OFFICIAL_INSTAGRAM_URL,
    actionLabel: "Segui su Instagram",
    profilePlaceholder: "@tuonome oppure instagram.com/tuonome",
  },
];

function cleanString(value: unknown, max = 300): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function normalizeState(raw: any): SocialFollowState {
  const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  return {
    following: source.following === true,
    profileUrl: cleanString(source.profileUrl),
    profileHandle: cleanString(source.profileHandle, 120),
    visibility: source.visibility === "staff" ? "staff" : "private",
    confirmedAt: cleanString(source.confirmedAt, 64),
    updatedAt: cleanString(source.updatedAt, 64),
  };
}

export function normalizeSocialFollows(raw: any): SocialFollows {
  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw || "{}");
    } catch {
      parsed = {};
    }
  }
  const source = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  return {
    facebook: normalizeState(source.facebook),
    instagram: normalizeState(source.instagram),
  };
}

export function socialFollowComplete(state: SocialFollowState): boolean {
  return state.following === true;
}

export function allSocialFollowsComplete(raw: any): boolean {
  const follows = normalizeSocialFollows(raw);
  return SOCIAL_PLATFORMS.every((platform) => socialFollowComplete(follows[platform.id]));
}

export function staffVisibleSocialFollows(raw: any): Array<{
  platform: SocialPlatform;
  label: string;
  profileUrl: string;
  profileHandle: string;
  confirmedAt: string;
}> {
  const follows = normalizeSocialFollows(raw);
  return SOCIAL_PLATFORMS.flatMap((platform) => {
    const state = follows[platform.id];
    if (!state.following || state.visibility !== "staff") return [];
    return [{
      platform: platform.id,
      label: platform.label,
      profileUrl: state.profileUrl,
      profileHandle: state.profileHandle,
      confirmedAt: state.confirmedAt,
    }];
  });
}

function parseProfileUrl(platform: SocialPlatform, value: string): URL | null {
  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(candidate);
    const host = url.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
    const allowed = platform === "facebook"
      ? ["facebook.com", "fb.com"]
      : ["instagram.com"];
    if (!allowed.includes(host)) return null;
    if (url.username || url.password) return null;
    url.protocol = "https:";
    url.hash = "";
    return url;
  } catch {
    return null;
  }
}

function handleFromUrl(platform: SocialPlatform, url: URL): string {
  const parts = url.pathname.split("/").map((part) => decodeURIComponent(part).trim()).filter(Boolean);
  if (!parts.length) return "";
  if (platform === "instagram") return `@${parts[0].replace(/^@/, "")}`;
  if (parts[0] === "profile.php") {
    const id = url.searchParams.get("id") || "";
    return id ? `Profilo Facebook ${id}` : "Profilo Facebook";
  }
  return parts[0];
}

export function normalizeSocialProfile(platform: SocialPlatform, input: unknown): {
  profileUrl: string;
  profileHandle: string;
} {
  const value = cleanString(input);
  if (!value) return { profileUrl: "", profileHandle: "" };

  const looksLikeUrl = /^(https?:\/\/)?(www\.|m\.)?(facebook\.com|fb\.com|instagram\.com)\//i.test(value);
  if (looksLikeUrl) {
    const url = parseProfileUrl(platform, value);
    if (!url) {
      throw new Error(platform === "facebook"
        ? "Inserisci un URL profilo Facebook valido oppure lascia il campo vuoto."
        : "Inserisci un URL profilo Instagram valido oppure lascia il campo vuoto.");
    }
    return {
      profileUrl: url.toString(),
      profileHandle: handleFromUrl(platform, url),
    };
  }

  const handle = value.replace(/^@/, "").trim();
  const valid = platform === "instagram"
    ? /^[A-Za-z0-9._]{1,30}$/.test(handle) && !handle.startsWith(".") && !handle.endsWith(".") && !handle.includes("..")
    : /^[A-Za-z0-9._-]{1,80}$/.test(handle);
  if (!valid) {
    throw new Error(platform === "facebook"
      ? "Inserisci URL o nome profilo Facebook senza spazi, oppure lascia il campo vuoto."
      : "Inserisci handle Instagram valido, ad esempio @tuonome, oppure lascia il campo vuoto.");
  }
  return {
    profileUrl: platform === "instagram"
      ? `https://www.instagram.com/${encodeURIComponent(handle)}/`
      : `https://www.facebook.com/${encodeURIComponent(handle)}`,
    profileHandle: platform === "instagram" ? `@${handle}` : handle,
  };
}

export function updateSocialFollow(
  raw: any,
  platform: SocialPlatform,
  input: { profile?: unknown; visibility?: unknown },
  now = new Date().toISOString(),
): SocialFollows {
  if (!SOCIAL_PLATFORMS.some((item) => item.id === platform)) {
    throw new Error("Piattaforma social non valida.");
  }
  const follows = normalizeSocialFollows(raw);
  const previous = follows[platform];
  const profile = normalizeSocialProfile(platform, input.profile);
  follows[platform] = {
    following: true,
    profileUrl: profile.profileUrl,
    profileHandle: profile.profileHandle,
    visibility: input.visibility === "staff" ? "staff" : "private",
    confirmedAt: previous.confirmedAt || now,
    updatedAt: now,
  };
  return follows;
}

export function unlinkSocialFollow(raw: any, platform: SocialPlatform): SocialFollows {
  if (!SOCIAL_PLATFORMS.some((item) => item.id === platform)) {
    throw new Error("Piattaforma social non valida.");
  }
  const follows = normalizeSocialFollows(raw);
  follows[platform] = { ...EMPTY_STATE };
  return follows;
}

export function officialSocialUrl(platform: SocialPlatform, configured?: string): string {
  const value = cleanString(configured);
  if (!value) return platform === "facebook" ? OFFICIAL_FACEBOOK_URL : OFFICIAL_INSTAGRAM_URL;
  const parsed = parseProfileUrl(platform, value);
  return parsed ? parsed.toString() : platform === "facebook" ? OFFICIAL_FACEBOOK_URL : OFFICIAL_INSTAGRAM_URL;
}

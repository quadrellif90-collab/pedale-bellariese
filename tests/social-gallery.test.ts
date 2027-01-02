import { describe, expect, it } from "vitest";
import { mergeSocialGallery, normalizeCuratedSocialPost, parseSocialUrl } from "../src/lib/social-gallery";
import { BOOTSTRAP_SPONSORS } from "../src/lib/bootstrap-seed";
import { toSponsorCarouselItems } from "../src/lib/sponsors";

describe("social gallery privacy e embed ufficiali", () => {
  it("accetta solo post Instagram diretti e genera embed ufficiale", () => {
    expect(parseSocialUrl("https://www.instagram.com/p/ABC_123/?utm_source=x")).toEqual({
      platform: "instagram",
      url: "https://www.instagram.com/p/ABC_123/",
      embedUrl: "https://www.instagram.com/p/ABC_123/embed/",
    });
    expect(parseSocialUrl("https://www.instagram.com/pedalebellariese/")).toBeNull();
    expect(parseSocialUrl("http://www.instagram.com/p/ABC/")).toBeNull();
    expect(parseSocialUrl("https://evil.example/p/ABC/")).toBeNull();
  });

  it("Facebook gruppo resta link, post pubblico usa plugin ufficiale", () => {
    const group = parseSocialUrl("https://www.facebook.com/groups/245362227733681/posts/123");
    expect(group?.platform).toBe("facebook");
    expect(group?.embedUrl).toBe("");
    const post = parseSocialUrl("https://www.facebook.com/pedalebellariese/posts/123");
    expect(post?.embedUrl).toContain("https://www.facebook.com/plugins/post.php?href=");
  });

  it("pubblica solo contenuti approvati con consenso confermato", () => {
    const base = { id: "1", url: "https://www.instagram.com/reel/ABC/", status: "published", consentConfirmed: true };
    expect(normalizeCuratedSocialPost(base)?.url).toContain("/reel/ABC/");
    expect(normalizeCuratedSocialPost({ ...base, status: "draft" })).toBeNull();
    expect(normalizeCuratedSocialPost({ ...base, consentConfirmed: false })).toBeNull();
  });

  it("deduplica API e curati per URL", () => {
    const item = normalizeCuratedSocialPost({ id: "1", url: "https://www.instagram.com/p/ABC/", status: "published", consentConfirmed: true })!;
    expect(mergeSocialGallery([item, { ...item, id: "2", source: "instagram-api" }])).toHaveLength(1);
  });
});

describe("sponsor carousel", () => {
  it("mantiene tutti i 19 sponsor bootstrap con logo", () => {
    const items = toSponsorCarouselItems(BOOTSTRAP_SPONSORS.map((name, i) => ({ id: String(i), name, active: true, url: "" })));
    expect(items).toHaveLength(19);
    expect(items.every((item) => item.logoUrl.startsWith("/images/sponsor/"))).toBe(true);
  });
});

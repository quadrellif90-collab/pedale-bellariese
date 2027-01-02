import { describe, expect, it } from "vitest";
import {
  OFFICIAL_FACEBOOK_URL,
  OFFICIAL_INSTAGRAM_URL,
  allSocialFollowsComplete,
  normalizeSocialFollows,
  normalizeSocialProfile,
  officialSocialUrl,
  staffVisibleSocialFollows,
  unlinkSocialFollow,
  updateSocialFollow,
} from "@/lib/social-follow";

describe("social follow", () => {
  it("usa URL ufficiali e corregge configurazioni non valide", () => {
    expect(officialSocialUrl("facebook")).toBe(OFFICIAL_FACEBOOK_URL);
    expect(officialSocialUrl("instagram", "https://example.com/fake")).toBe(OFFICIAL_INSTAGRAM_URL);
    expect(officialSocialUrl("instagram", "instagram.com/pedalebellariese")).toBe("https://instagram.com/pedalebellariese");
  });

  it("normalizza handle e URL personali validati", () => {
    expect(normalizeSocialProfile("instagram", "@socio.test")).toEqual({
      profileUrl: "https://www.instagram.com/socio.test/",
      profileHandle: "@socio.test",
    });
    expect(normalizeSocialProfile("facebook", "facebook.com/socio.test")).toEqual({
      profileUrl: "https://facebook.com/socio.test",
      profileHandle: "socio.test",
    });
    expect(() => normalizeSocialProfile("instagram", "https://facebook.com/socio")).toThrow();
    expect(() => normalizeSocialProfile("facebook", "nome con spazi")).toThrow();
  });

  it("salva conferma manuale privata di default e nasconde a staff", () => {
    const follows = updateSocialFollow({}, "instagram", { profile: "@socio" }, "2027-01-02T18:00:00.000Z");
    expect(follows.instagram).toMatchObject({
      following: true,
      profileHandle: "@socio",
      visibility: "private",
      confirmedAt: "2027-01-02T18:00:00.000Z",
    });
    expect(staffVisibleSocialFollows(follows)).toEqual([]);
    expect(allSocialFollowsComplete(follows)).toBe(false);
  });

  it("mostra a staff solo profili con consenso esplicito", () => {
    let follows = updateSocialFollow({}, "facebook", { profile: "socio", visibility: "staff" });
    follows = updateSocialFollow(follows, "instagram", { profile: "@socio", visibility: "private" });
    expect(staffVisibleSocialFollows(follows)).toEqual([
      expect.objectContaining({ platform: "facebook", profileHandle: "socio" }),
    ]);
    expect(allSocialFollowsComplete(follows)).toBe(true);
  });

  it("scollega e ripulisce dati malformati", () => {
    const follows = updateSocialFollow({}, "facebook", { profile: "socio", visibility: "staff" });
    expect(unlinkSocialFollow(follows, "facebook").facebook).toMatchObject({
      following: false,
      profileUrl: "",
      profileHandle: "",
      visibility: "private",
    });
    expect(normalizeSocialFollows("{bad").instagram.following).toBe(false);
  });
});

import { afterEach, describe, expect, it } from "vitest";
import { siteUrl, sportsClubJsonLd } from "../src/lib/seo";

describe("seo", () => {
  afterEach(() => {
    delete process.env.APP_URL;
  });

  it("usa APP_URL senza barra finale", () => {
    process.env.APP_URL = "https://esempio.it/";
    expect(siteUrl()).toBe("https://esempio.it");
  });

  it("senza APP_URL ripiega sull'indirizzo Render", () => {
    delete process.env.APP_URL;
    expect(siteUrl()).toBe("https://pedale-bellariese.onrender.com");
  });

  it("dati strutturati SportsClub coerenti con l'URL", () => {
    process.env.APP_URL = "https://esempio.it";
    const ld = sportsClubJsonLd();
    expect(ld["@type"]).toBe("SportsClub");
    expect(ld.url).toBe("https://esempio.it");
    expect(ld.image).toBe("https://esempio.it/opengraph-image");
  });
});

import "server-only";

/** URL pubblico canonico del sito, per metadata, sitemap e dati strutturati.
 *  In produzione arriva da APP_URL (impostata sull'host); il ripiego e
 *  l'indirizzo Render attuale, da aggiornare quando ci sara il dominio vero. */
export function siteUrl(): string {
  return (process.env.APP_URL || "https://pedale-bellariese.onrender.com").trim().replace(/\/+$/, "");
}

export const SITE_NAME = "Pedale Bellariese";
export const SITE_TITLE = "Pedale Bellariese · Ciclismo a Bellaria-Igea Marina";
export const SITE_DESCRIPTION =
  "ASD Pedale Bellariese: uscite in gruppo, eventi, tesseramento e area soci. Sito e gestionale del club di Bellaria-Igea Marina.";

/** Dati strutturati schema.org del club, per Google e condivisioni. */
export function sportsClubJsonLd() {
  const base = siteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "SportsClub",
    name: "ASD Pedale Bellariese",
    alternateName: SITE_NAME,
    description: SITE_DESCRIPTION,
    url: base,
    logo: `${base}/apple-touch-icon.png`,
    image: `${base}/opengraph-image`,
    sport: "Cycling",
    address: {
      "@type": "PostalAddress",
      addressLocality: "Bellaria-Igea Marina",
      addressRegion: "RN",
      addressCountry: "IT",
    },
  };
}

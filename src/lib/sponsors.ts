export type SponsorCarouselItem = {
  id: string;
  name: string;
  url: string;
  tier: string;
  logoUrl: string;
};

const SPONSOR_LOGOS: Record<string, string> = {
  alexander: "/images/sponsor/Alexander.svg",
  allfood: "/images/sponsor/Allfood.svg",
  "bellaria-express": "/images/sponsor/Bellaria-Express.svg",
  "bim-color": "/images/sponsor/BIM-Color.svg",
  "blu-di-igea": "/images/sponsor/Blu-di-Igea.svg",
  "capitan-bagati": "/images/sponsor/Capitan-Bagati.svg",
  "edil-bl": "/images/sponsor/Edil-BL.svg",
  "epila-mbra": "/images/sponsor/Epila-Mbra.svg",
  "gam-plastic": "/images/sponsor/GAM-Plastic.svg",
  gasperoni: "/images/sponsor/Gasperoni.svg",
  groupama: "/images/sponsor/Groupama.svg",
  "igea-carni": "/images/sponsor/Igea-Carni.svg",
  "igea-e-blu": "/images/sponsor/Igea-e-Blu-maglia-nera.svg",
  inox: "/images/sponsor/Inox-BIM.svg",
  "inox-bim": "/images/sponsor/Inox-BIM.svg",
  machef: "/images/sponsor/MaChef.svg",
  manica: "/images/sponsor/Manica.svg",
  morri: "/images/sponsor/Morri.svg",
  newtritions: "/images/sponsor/Newtritions.svg",
  romagnabanca: "/images/sponsor/RomagnaBanca.svg",
};

export function sponsorLogoUrl(sponsor: any): string {
  if (sponsor?.logoFileId) return `/api/media?fileId=${encodeURIComponent(String(sponsor.logoFileId))}`;
  const key = String(sponsor?.name || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return SPONSOR_LOGOS[key] || "";
}

export function toSponsorCarouselItems(rows: any[]): SponsorCarouselItem[] {
  return rows
    .filter((row) => row && row.active !== false && String(row.name || "").trim())
    .map((row) => ({
      id: String(row.id || row.name),
      name: String(row.name).trim(),
      url: /^https:\/\//.test(String(row.url || "")) ? String(row.url) : "",
      tier: String(row.tier || "").trim(),
      logoUrl: sponsorLogoUrl(row),
    }));
}

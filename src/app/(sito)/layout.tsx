import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { getSiteSettings, getSponsors } from "@/lib/content";
import { toSponsorCarouselItems } from "@/lib/sponsors";

export const dynamic = "force-dynamic";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [settings, sponsors] = await Promise.all([getSiteSettings(), getSponsors()]);
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#contenuto" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-cyano focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-nero">Salta al contenuto</a>
      <SiteHeader settings={settings} />
      <main id="contenuto" className="flex-1">{children}</main>
      <SiteFooter settings={settings} sponsors={toSponsorCarouselItems(sponsors)} />
    </div>
  );
}


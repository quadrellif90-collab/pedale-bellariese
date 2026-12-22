import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { getSiteSettings } from "@/lib/content";
import { getSessionUser, isStaff } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSiteSettings();
  const session = await getSessionUser();
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#contenuto" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-cyano focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-nero">Salta al contenuto</a>
      <SiteHeader settings={settings} loggedIn={Boolean(session)} isStaff={isStaff(session)} />
      <main id="contenuto" className="flex-1">{children}</main>
      <SiteFooter settings={settings} />
    </div>
  );
}


import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { getSiteSettings } from "@/lib/content";
import { getSessionUser, isStaff } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSiteSettings();
  const session = await getSessionUser();
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader settings={settings} loggedIn={Boolean(session)} isStaff={isStaff(session)} />
      <main className="flex-1">{children}</main>
      <SiteFooter settings={settings} />
    </div>
  );
}


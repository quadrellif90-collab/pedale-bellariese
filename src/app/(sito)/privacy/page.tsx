import { Markdown } from "@/components/ui";
import { getSitePage, getSiteSettings } from "@/lib/content";

export const dynamic = "force-dynamic";

export const metadata = { title: "Privacy e consensi" };

export default async function PrivacyPage() {
  const [page, settings] = await Promise.all([getSitePage("privacy"), getSiteSettings()]);
  const body = String(page.body_md || "").replaceAll("{email}", settings.email || "");
  return (
    <div className="container-pb py-14 sm:py-20">
      <div className="mb-10 max-w-3xl">
        <div className="kicker mb-3">Trasparenza</div>
        <h1 className="display text-5xl sm:text-6xl">{page.title || "Privacy e consensi."}</h1>
        {page.subtitle ? <p className="mt-4 text-lg leading-relaxed text-nero/65">{page.subtitle}</p> : null}
      </div>
      <article className="max-w-3xl">
        <Markdown content={body} />
      </article>
    </div>
  );
}


import { Markdown } from "@/components/ui";
import { loadGuideDocument } from "@/lib/guide-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Guida del gestionale",
  description:
    "Istruzioni brevi per usare il gestionale del Pedale Bellariese: soci, certificati, quote, eventi, vestiario e comunicazioni.",
  alternates: { canonical: "/guida" },
};

export default async function GuidePage() {
  const guide = await loadGuideDocument();
  const hasSections = guide.sections.length > 0;

  return (
    <div className="bg-cream">
      <section className="border-b border-nero/10 bg-cream">
        <div className="container-pb py-14 sm:py-20">
          <div className="kicker mb-4">Guida del club</div>
          <h1 className="display text-5xl text-nero sm:text-6xl">{guide.title}</h1>
          {guide.intro ? (
            <Markdown content={guide.intro} className="mt-5 max-w-3xl text-[17px] leading-relaxed" />
          ) : null}
        </div>
      </section>

      <div
        className={
          hasSections
            ? "container-pb grid gap-10 py-12 sm:py-16 lg:grid-cols-[250px_1fr] lg:items-start"
            : "container-pb py-12 sm:py-16"
        }
      >
        {hasSections ? (
          <>
            <aside className="hidden lg:sticky lg:top-24 lg:block">
              <div className="card-flat">
                <div className="eyebrow mb-3">Indice</div>
                <nav aria-label="Indice della guida" className="space-y-1">
                  {guide.sections.map((section) => (
                    <a
                      key={section.id}
                      href={`#${section.id}`}
                      className="block rounded-lg px-3 py-2 text-sm font-semibold text-nero/70 transition-colors hover:bg-nero/5 hover:text-nero"
                    >
                      {section.title}
                    </a>
                  ))}
                </nav>
              </div>
            </aside>

            <details className="card-flat lg:hidden">
              <summary className="cursor-pointer list-none text-sm font-bold uppercase tracking-[0.12em] text-nero">
                Indice della guida
              </summary>
              <nav aria-label="Indice della guida" className="mt-3 flex flex-col gap-1">
                {guide.sections.map((section) => (
                  <a
                    key={section.id}
                    href={`#${section.id}`}
                    className="rounded-lg px-2 py-2 text-sm font-semibold text-nero/75 hover:bg-nero/5 hover:text-nero"
                  >
                    {section.title}
                  </a>
                ))}
              </nav>
            </details>
          </>
        ) : null}

        <article className="min-w-0 max-w-3xl">
          {hasSections ? (
            guide.sections.map((section) => (
              <section
                key={section.id}
                id={section.id}
                className="mb-10 scroll-mt-28 border-b border-nero/10 pb-10 last:mb-0 last:border-0 last:pb-0"
              >
                <h2 className="display mb-4 text-3xl text-nero sm:text-4xl">{section.title}</h2>
                <Markdown content={section.markdown} />
              </section>
            ))
          ) : (
            <p className="text-sm text-nero/65">La guida del gestionale non è ancora disponibile.</p>
          )}
        </article>
      </div>
    </div>
  );
}

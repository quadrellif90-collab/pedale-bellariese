import Link from "next/link";
import { Markdown } from "@/components/ui";
import { getSitePage, getSiteSettings } from "@/lib/content";

export const dynamic = "force-dynamic";

export const metadata = { title: "Il Club" };

export default async function ClubPage() {
  const [page, settings] = await Promise.all([getSitePage("chi-siamo"), getSiteSettings()]);
  return (
    <>
      <section className="border-b border-nero/10 bg-cream">
        <div className="container-pb grid gap-8 py-16 sm:py-20 lg:grid-cols-[1.15fr_0.85fr] lg:items-end">
          <div>
            <div className="kicker mb-4">Il club · dal {settings.founded_year}</div>
            <h1 className="display text-5xl sm:text-7xl">{page.title}</h1>
            {page.subtitle ? <p className="mt-5 max-w-2xl text-lg leading-relaxed text-nero/85">{page.subtitle}</p> : null}
          </div>
          <div className="relative overflow-hidden rounded-3xl border border-nero/10 bg-paper p-6">
            <div className="eyebrow mb-4">Il Pedale in breve</div>
            <dl className="space-y-3 text-sm">
              {[
                ["Dove", settings.city],
                ["Ritrovo", settings.weekly_ride || "Lungomare di Bellaria"],
                ["Anno di fondazione", settings.founded_year || "—"],
                ["Contatti", settings.email],
              ].map(([k, v]) => (
                <div key={k} className="flex items-start justify-between gap-4 border-b border-nero/10 pb-3 last:border-0 last:pb-0">
                  <dt className="text-[11px] font-bold uppercase tracking-[0.12em] text-nero/85">{k}</dt>
                  <dd className="text-right font-semibold text-nero">{v || "—"}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>
      <section className="container-pb grid gap-12 py-16 lg:grid-cols-[1fr_300px]">
        <article className="max-w-3xl">
          <Markdown content={page.body_md || "Contenuto in arrivo."} />
        </article>
        <aside className="space-y-4">
          <div className="card-dark">
            <div className="kicker mb-2">Vuoi provare?</div>
            <div className="font-display text-3xl font-bold uppercase leading-none">La prima uscita si fa insieme.</div>
            <p className="mt-3 text-sm leading-relaxed text-paper/90">Scrivici e organiziamo un giro di conoscenza con il gruppo.</p>
            <div className="mt-5 flex flex-col gap-2">
              <Link href="/registrati" className="btn-primary btn-sm w-full">Diventa socio</Link>
              <Link href="/contatti" className="btn-outline btn-sm w-full border-paper/30 text-paper hover:bg-paper hover:text-nero">Scrivici</Link>
            </div>
          </div>
          <div className="card-flat text-sm leading-relaxed text-nero/85">
            <div className="eyebrow mb-2">Allenamento & sicurezza</div>
            Per partecipare alle uscite organizzate servono tessera in regola e certificato medico valido. La segreteria ti ricorda le scadenze con email, Telegram e notifiche push.
            <ul className="mt-3 space-y-1.5 font-semibold text-nero">
              <li>· Gruppo e rispetto della strada</li>
              <li>· Certificato e tessera sempre in regola</li>
              <li>· Avvisi chiari prima di ogni uscita</li>
            </ul>
          </div>
        </aside>
      </section>
    </>
  );
}


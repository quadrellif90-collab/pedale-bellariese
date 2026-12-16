import Link from "next/link";
import { Icon, Markdown } from "@/components/ui";
import { getSitePage, getSiteSettings } from "@/lib/content";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata = { title: "Diventa socio" };

export default async function JoinPage() {
  const [page, settings, session] = await Promise.all([getSitePage("diventa-socio"), getSiteSettings(), getSessionUser()]);
  return (
    <>
      <section className="border-b border-nero/10 bg-cream">
        <div className="container-pb grid gap-8 py-16 sm:py-20 lg:grid-cols-[1.1fr_0.9fr] lg:items-end">
          <div>
            <div className="kicker mb-4">Diventa socio</div>
            <h1 className="display text-5xl sm:text-7xl">{page.title}</h1>
            {page.subtitle ? <p className="mt-5 max-w-2xl text-lg leading-relaxed text-nero/65">{page.subtitle}</p> : null}
            <div className="mt-7 flex flex-wrap gap-3">
              {session ? (
                <Link href="/area" className="btn-primary">Vai alla tua area soci <Icon name="arrow" /></Link>
              ) : (
                <>
                  <Link href="/registrati" className="btn-primary">Registrati ora <Icon name="arrow" /></Link>
                  <Link href="/login" className="btn-outline">Ho giÃ  un account</Link>
                </>
              )}
            </div>
          </div>
          <div className="card-dark">
            <div className="kicker mb-2">Quota e tesseramento</div>
            <div className="font-display text-3xl font-bold uppercase leading-none">{settings.membership_note}</div>
            <p className="mt-3 text-sm leading-relaxed text-paper/60">{settings.payment_instructions}</p>
            {settings.iban ? (
              <div className="mt-4 rounded-xl border border-paper/15 bg-white/[0.04] px-4 py-3 text-sm">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-paper/45">IBAN</div>
                <div className="mt-1 break-all font-mono text-[13px] text-paper">{settings.iban}</div>
                <div className="mt-1 text-xs text-paper/55">{settings.iban_holder}</div>
              </div>
            ) : null}
          </div>
        </div>
      </section>
      <section className="container-pb grid gap-12 py-16 lg:grid-cols-[1fr_320px]">
        <article className="max-w-3xl">
          <Markdown content={page.body_md || ""} />
        </article>
        <aside className="space-y-4">
          <div className="card-flat">
            <div className="eyebrow mb-3">Cosa ti serve</div>
            <ul className="space-y-3 text-sm text-nero/70">
              {[
                "Un indirizzo email per creare l'account",
                "I tuoi dati anagrafici e un contatto di emergenza",
                "Certificato medico valido (per l'attivitÃ  sportiva)",
                "Il consenso privacy; per i minorenni serve il tutore",
              ].map((t) => (
                <li key={t} className="flex gap-2.5">
                  <Icon name="check" className="mt-0.5 text-cyano" /> <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="card-flat text-sm leading-relaxed text-nero/60">
            <div className="eyebrow mb-2">Hai giÃ  pedalato con noi?</div>
            Scrivi a <a href={`mailto:${settings.email}`} className="font-semibold text-nero underline underline-offset-2">{settings.email}</a> oppure passa in sede: ti aiutiamo a completare l&apos;iscrizione.
          </div>
        </aside>
      </section>
    </>
  );
}


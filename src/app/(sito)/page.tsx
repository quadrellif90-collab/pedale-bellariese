import Link from "next/link";
import { Query } from "node-appwrite";
import { Icon, SectionHead } from "@/components/ui";
import { EventCard, NewsCard } from "@/components/site/Cards";
import { getOpenCampaigns, getPublishedEvents, getPublishedNews, getSiteSettings, getSponsors } from "@/lib/content";
import { listAllRows } from "@/lib/appwrite/server";

export const dynamic = "force-dynamic";

const TICKER = [
  "Uscite in gruppo",
  "Tesseramento e certificati",
  "Vestiario ufficiale",
  "Gare ed eventi",
  "Mailing list e comunicazioni",
  "Bellaria-Igea Marina",
];

const STEPS = [
  {
    n: "01",
    title: "Registrati",
    text: "Crea il tuo account e compila l'anagrafica. Se sei minorenne serve il consenso di chi esercita la responsabilità genitoriale.",
  },
  {
    n: "02",
    title: "Carica il certificato",
    text: "Carica il certificato medico in PDF o foto: la segreteria lo verifica e ti avvisa appena è approvato.",
  },
  {
    n: "03",
    title: "Pedala con noi",
    text: "Attiva il tesseramento, scegli i canali che preferisci e prenota ordini vestiario ed eventi dalla tua area.",
  },
];

export default async function HomePage() {
  const [settings, allEvents, news, campaigns, sponsors, activeMembers] = await Promise.all([
    getSiteSettings(),
    getPublishedEvents(50),
    getPublishedNews(3),
    getOpenCampaigns(),
    getSponsors(),
    listAllRows("members", [Query.equal("status", ["attivo"])], 5000).catch(() => []),
  ]);
  const now = new Date().toISOString();
  const upcoming = allEvents.filter((e) => e.start_at && e.start_at >= now).slice(0, 3);
  const featuredNews = news[0];
  const otherNews = news.slice(1);
  const activeCount = activeMembers.length;

  return (
    <>
      {/* HERO */}
      <section className="hero">
        <div className="hero-grid" />
        <div className="hero-route" aria-hidden="true">
          <svg viewBox="0 0 760 420" fill="none">
            <path d="M10 340 C 130 330, 150 240, 260 230 S 400 310, 500 250 S 610 120, 750 86" stroke="currentColor" strokeOpacity=".35" strokeWidth="2" />
            <path d="M10 366 C 140 356, 176 280, 280 268 S 420 334, 520 278 S 630 158, 750 126" stroke="#e2402c" strokeOpacity=".8" strokeWidth="1.6" strokeDasharray="7 8" />
            <circle cx="500" cy="250" r="5" fill="#e2402c" />
            <circle cx="260" cy="230" r="4" fill="currentColor" />
          </svg>
        </div>
        <div className="container-pb relative pb-16 pt-16 sm:pb-24 sm:pt-24">
          <div className="pointer-events-none absolute -right-6 top-6 hidden select-none lg:block">
            <div className="hero-outline-text text-[190px] leading-[0.8]">Pedale</div>
          </div>
          <div className="relative max-w-4xl">
            <div className="kicker reveal mb-5 flex items-center gap-3 text-paper/80">
              <span className="inline-block h-2 w-2 rounded-full bg-signal" />
              {settings.hero_kicker}
            </div>
            <h1 className="display reveal reveal-delay-1 text-[56px] leading-[0.88] text-paper sm:text-[84px] lg:text-[108px]">
              {settings.hero_title}
            </h1>
            <p className="reveal reveal-delay-2 mt-6 max-w-2xl text-base leading-relaxed text-paper/70 sm:text-lg">{settings.hero_text}</p>
            <div className="reveal reveal-delay-3 mt-8 flex flex-wrap gap-3">
              <Link href="/registrati" className="btn-primary px-6 py-3.5 text-[15px]">
                Diventa socio <Icon name="arrow" />
              </Link>
              <Link href="/eventi" className="btn-outline border-paper/35 px-6 py-3.5 text-[15px] text-paper hover:border-paper hover:bg-paper hover:text-ink">
                Calendario eventi
              </Link>
              <Link href="/club" className="btn px-5 py-3.5 text-[15px] text-paper/75 hover:bg-white/10 hover:text-paper">
                Scopri il club
              </Link>
            </div>
          </div>

          <div className="relative mt-14 grid gap-px overflow-hidden rounded-2xl border border-paper/15 bg-paper/15 sm:grid-cols-2 lg:mt-20 lg:grid-cols-4">
            {[
              { big: settings.founded_year || "—", small: "Sulla strada dal" },
              { big: activeCount > 0 ? String(activeCount) : "Club", small: activeCount > 0 ? "Soci attivi oggi" : "Una squadra, due ruote" },
              { big: "Domenica", small: settings.weekly_ride || "Uscita di gruppo" },
              { big: "Tutto l'anno", small: "Uscite, gare, eventi" },
            ].map((s) => (
              <div key={s.small} className="bg-[#101a22]/80 px-5 py-5 backdrop-blur-sm">
                <div className="font-display text-3xl font-extrabold uppercase leading-none tracking-tight text-paper">{s.big}</div>
                <div className="mt-2 text-[11px] font-bold uppercase tracking-[0.13em] text-paper/45">{s.small}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* TICKER */}
      <div className="ticker" aria-hidden="true">
        <div className="ticker-track">
          {[...TICKER, ...TICKER].map((item, i) => (
            <span key={`${item}-${i}`} className="ticker-item">
              {item}
            </span>
          ))}
        </div>
      </div>

      {/* EVENTI */}
      <section className="container-pb py-20">
        <SectionHead
          kicker="Calendario"
          title="Prossime uscite."
          intro="Gare, uscite di gruppo e appuntamenti del club. Le iscrizioni si gestiscono dall'area soci, con posti e liste d'attesa sempre sotto controllo."
          action={
            <Link href="/eventi" className="btn-outline btn-sm">
              Tutti gli eventi <Icon name="arrow" />
            </Link>
          }
        />
        {upcoming.length ? (
          <div className="grid gap-6 md:grid-cols-3">
            {upcoming.map((event) => (
              <EventCard key={event.$id} event={event} />
            ))}
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-3xl bg-ink px-6 py-12 text-paper sm:px-12">
            <div className="hero-grid opacity-30" />
            <div className="relative grid gap-8 md:grid-cols-[1.2fr_0.8fr] md:items-end">
              <div>
                <div className="kicker mb-3">Il gruppo non si ferma</div>
                <h3 className="display text-4xl sm:text-5xl">Il prossimo appuntamento si pedala insieme.</h3>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-paper/65">
                  Il calendario del club si aggiorna di continuo tra {settings.weekly_ride || "uscite di gruppo"}, gare e serate in sede. Tieni d&apos;occhio questa pagina o iscriviti alla mailing list per ricevere gli aggiornamenti.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 md:justify-end">
                <Link href="/eventi" className="btn-light btn-sm">
                  Vai al calendario
                </Link>
                <Link href="/registrati" className="btn-outline border-paper/30 btn-sm text-paper hover:bg-paper hover:text-ink">
                  Entra nel club
                </Link>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* CLUB */}
      <section className="border-y border-ink/10 bg-cream">
        <div className="container-pb grid gap-12 py-20 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <div>
            <div className="kicker mb-3">Il club</div>
            <h2 className="display text-5xl sm:text-6xl">
              Una squadra,
              <br />
              due ruote,
              <br />
              <span className="text-signal">nessuno indietro.</span>
            </h2>
            <div className="route-rule mt-6 max-w-[180px]" />
          </div>
          <div>
            <p className="text-lg leading-relaxed text-ink/75">{settings.about_short}</p>
            <p className="mt-4 text-[15px] leading-relaxed text-ink/60">
              Nel Pedale Bellariese trovi chi macina chilometri la domenica e chi prepara la prima gara, chi cura la logistica delle trasferte e chi tiene i conti in ordine. La bicicletta è il pretesto: il resto è comunità.
            </p>
            <div className="mt-7 grid gap-3 sm:grid-cols-2">
              {[
                ["Uscite di gruppo", "Percorsi per ritmo e livello, con rientro compatto."],
                ["Certificati e tessere", "Tutto in regola, con promemoria automatici."],
                ["Vestiario del club", "Ordini a finestra, taglie e riepiloghi ordinati."],
                ["Gare ed eventi", "Iscrizioni online, posti limitati e lista d'attesa."],
              ].map(([title, text]) => (
                <div key={title} className="rounded-xl border border-ink/10 bg-paper/60 p-4">
                  <div className="flex items-center gap-2 font-display text-lg font-bold uppercase tracking-tight text-ink">
                    <span className="h-1.5 w-1.5 rounded-full bg-signal" /> {title}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-ink/60">{text}</p>
                </div>
              ))}
            </div>
            <div className="mt-7">
              <Link href="/club" className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-[0.08em] text-ink underline decoration-signal decoration-2 underline-offset-4 hover:text-signal">
                Conosci il Pedale <Icon name="arrow" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* NEWS */}
      <section className="container-pb py-20">
        <SectionHead
          kicker="Dal gruppo"
          title="Vita del club."
          intro="Racconti di strada, avvisi e appuntamenti: quello che succede dentro e fuori dal gruppo."
          action={
            <Link href="/news" className="btn-outline btn-sm">
              Tutte le news <Icon name="arrow" />
            </Link>
          }
        />
        {featuredNews ? (
          <div className="space-y-10">
            <NewsCard post={featuredNews} featured />
            {otherNews.length ? (
              <div className="grid gap-8 border-t border-ink/10 pt-10 md:grid-cols-2">
                {otherNews.map((post) => (
                  <NewsCard key={post.$id} post={post} />
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-ink/20 bg-cream/60 px-6 py-12 text-center">
            <div className="font-display text-3xl font-bold uppercase tracking-tight">Il diario di bordo parte da qui.</div>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink/55">
              Le news del club — uscite, trasferte, storie di soci — arriveranno presto in questa sezione.
            </p>
          </div>
        )}
      </section>

      {/* VESTIARIO */}
      <section className="bg-ink text-paper">
        <div className="container-pb grid gap-10 py-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div>
            <div className="kicker mb-3">Vestiario ufficiale</div>
            <h2 className="display text-5xl sm:text-6xl">
              La maglia
              <br />
              si indossa <span className="text-signal">insieme.</span>
            </h2>
            <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-paper/65">
              Capi tecnici e linee club ordinabili online in finestre dedicate. Scegli taglia e variante dalla tua area soci, segui lo stato dell&apos;ordine e ritira quando è pronto.
            </p>
            {campaigns.length ? (
              <div className="mt-6 space-y-2">
                {campaigns.slice(0, 3).map((c) => (
                  <div key={c.$id} className="flex items-center justify-between gap-4 rounded-xl border border-paper/15 bg-white/[0.04] px-4 py-3 text-sm">
                    <span className="font-semibold text-paper">{c.name}</span>
                    <span className="text-xs uppercase tracking-[0.1em] text-paper/50">Ordini aperti</span>
                  </div>
                ))}
              </div>
            ) : null}
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/vestiario" className="btn-light">
                Scopri il vestiario <Icon name="arrow" />
              </Link>
              <Link href="/area/vestiario" className="btn-outline border-paper/30 text-paper hover:bg-paper hover:text-ink">
                Ordina dall&apos;area soci
              </Link>
            </div>
          </div>
          <div className="relative overflow-hidden rounded-3xl border border-paper/15 bg-navy p-8 sm:p-10">
            <div className="hero-grid opacity-30" />
            <div className="relative flex items-start justify-between gap-6">
              <div>
                <div className="eyebrow text-paper/45">Kit club</div>
                <div className="mt-3 font-display text-[64px] font-extrabold uppercase leading-[0.85] tracking-tight sm:text-[84px]">
                  Pedale
                  <br />
                  <span className="text-signal">Bellariese</span>
                </div>
              </div>
              <div className="hidden h-20 w-20 items-center justify-center rounded-full border border-paper/20 text-paper/80 sm:flex">
                <Icon name="shirt" className="h-8 w-8" />
              </div>
            </div>
            <div className="relative mt-10 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-paper/15 bg-paper/15 text-center">
              {[
                ["Taglie", "XS–3XL"],
                ["Finestre", "A tempo"],
                ["Ritiro", "In sede"],
              ].map(([a, b]) => (
                <div key={a} className="bg-navy px-3 py-4">
                  <div className="font-display text-xl font-bold uppercase text-paper">{b}</div>
                  <div className="mt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-paper/40">{a}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* COME ENTRARE */}
      <section className="container-pb py-20">
        <SectionHead
          kicker="Diventa socio"
          title="Tre passi, poi si pedala."
          intro="Tutto quello che serve per entrare nel Pedale Bellariese, senza carte e senza code in segreteria."
          action={
            <Link href="/registrati" className="btn-primary btn-sm">
              Inizia ora <Icon name="arrow" />
            </Link>
          }
        />
        <div className="grid gap-5 md:grid-cols-3">
          {STEPS.map((s) => (
            <div key={s.n} className="card relative overflow-hidden">
              <div className="font-display text-6xl font-extrabold leading-none text-signal/20">{s.n}</div>
              <h3 className="mt-3 font-display text-2xl font-bold uppercase tracking-tight">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink/60">{s.text}</p>
            </div>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-ink/60">
          <span className="inline-flex items-center gap-2"><Icon name="check" className="text-moss" /> Certificato medico gestito online</span>
          <span className="inline-flex items-center gap-2"><Icon name="check" className="text-moss" /> Tessera e quota sotto controllo</span>
          <span className="inline-flex items-center gap-2"><Icon name="check" className="text-moss" /> Comunicazioni via email, Telegram e push</span>
        </div>
      </section>

      {/* SPONSOR */}
      {sponsors.length ? (
        <section className="border-t border-ink/10 bg-cream">
          <div className="container-pb py-12">
            <div className="eyebrow mb-5 text-center">Con il sostegno di</div>
            <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-5">
              {sponsors.map((s) => (
                <a key={s.$id} href={s.url || "#"} target={s.url ? "_blank" : undefined} rel="noopener noreferrer" className="font-display text-2xl font-bold uppercase tracking-tight text-ink/55 transition-colors hover:text-ink">
                  {s.name}
                </a>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}

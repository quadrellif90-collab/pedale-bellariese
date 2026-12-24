import Link from "next/link";
import { BrandMark, Icon, SectionHead } from "@/components/ui";
import { EventCard, NewsCard } from "@/components/site/Cards";
import { getOpenCampaigns, getPublishedEvents, getPublishedNews, getSiteSettings, getSponsors } from "@/lib/content";
import { COLLECTIONS, countDocs, where } from "@/lib/firebase";

export const dynamic = "force-dynamic";

const TICKER = [
  "Uscite in gruppo",
  "Tesseramento e certificati",
  "Vestiario ufficiale",
  "Gare ed eventi",
  "Mailing list e comunicazioni",
  "Bellaria-Igea Marina",
];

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
  machef: "/images/sponsor/MaChef.svg",
  manica: "/images/sponsor/Manica.svg",
  morri: "/images/sponsor/Morri.svg",
  newtritions: "/images/sponsor/Newtritions.svg",
  romagnabanca: "/images/sponsor/RomagnaBanca.svg",
};

function sponsorLogo(name: string): string | undefined {
  const key = String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return SPONSOR_LOGOS[key] || undefined;
}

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
  const [settings, allEvents, news, campaigns, sponsors, activeCount] = await Promise.all([
    getSiteSettings(),
    getPublishedEvents(50),
    getPublishedNews(3),
    getOpenCampaigns(),
    getSponsors(),
    // Conteggio con query di aggregazione: una lettura invece di scaricare tutte le schede dei soci.
    countDocs(COLLECTIONS.members, [where("status", "==", "attivo")]).catch(() => 0),
  ]);
  const now = new Date().toISOString();
  const upcoming = allEvents.filter((e) => e.startAt && e.startAt >= now).slice(0, 3);
  const featuredNews = news[0];
  const otherNews = news.slice(1);

  return (
    <>
      {/* HERO — sfondo nero, cyano come unico accento */}
      <section className="hero relative overflow-hidden">
        <div className="hero-grid" />
        <div className="container-pb relative pt-20 pb-32 sm:pt-32 sm:pb-40 lg:pt-40 lg:pb-52">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2.5 mb-6">
              <BrandMark onDark />
            </div>
            <div className="kicker reveal mb-6 flex items-center gap-2 text-cyano/90">
              <span className="h-2 w-2 rounded-full bg-cyano" />
              {settings.hero_kicker}
            </div>
            <h1 className="display reveal reveal-delay-1 text-[60px] leading-[0.85] text-bianco sm:text-[96px] lg:text-[120px]">
              {settings.hero_title}
            </h1>
            <p className="reveal reveal-delay-2 mt-8 max-w-xl text-base leading-relaxed text-bianco/75 sm:text-lg">
              {settings.hero_text}
            </p>
            <div className="reveal reveal-delay-3 mt-10 flex flex-wrap gap-4">
              <Link href="/registrati" className="btn-primary px-7 py-4 text-[15px] shadow-lg shadow-cyano/20">
                Diventa socio <Icon name="arrow" className="h-4 w-4" />
              </Link>
              <Link href="/eventi" className="btn-outline border-bianco/30 px-7 py-4 text-[15px] text-bianco hover:border-cyano hover:bg-cyano hover:text-nero">
                Calendario eventi
              </Link>
              <Link href="/club" className="btn-ghost px-7 py-4 text-[15px] text-bianco/80 hover:text-bianco hover:bg-bianco/10">
                Scopri il club
              </Link>
            </div>
          </div>

          {/* Statistiche in griglia scura */}
          <div className="reveal reveal-delay-4 mt-16 grid gap-2 overflow-hidden rounded-3xl border border-white/10 bg-white/[0.06] backdrop-blur-xl sm:grid-cols-4">
            {[
              { big: settings.founded_year || "—", small: "Sulla strada dal" },
              { big: activeCount > 0 ? String(activeCount) : "Club", small: activeCount > 0 ? "Soci attivi" : "Una squadra, due ruote" },
              { big: "Domenica", small: settings.weekly_ride || "Uscita di gruppo" },
              { big: "Tutto l'anno", small: "Uscite, gare, eventi" },
            ].map((s) => (
              <div key={s.small} className="px-6 py-6">
                <div className="font-display text-4xl font-extrabold leading-none tracking-tight text-bianco sm:text-5xl">{s.big}</div>
                <div className="mt-3 text-[11px] font-bold uppercase tracking-[0.13em] text-bianco/65">{s.small}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Percorso stilizzato a destra */}
        <div className="absolute right-0 bottom-0 left-0 h-[300px] bg-gradient-to-t from-nero via-transparent to-transparent pointer-events-none" />
        <div className="hero-route right-[-2%] bottom-[-8%] text-bianco/20">
          <svg viewBox="0 0 760 420" fill="none">
            <path d="M10 340 C 130 330, 150 240, 260 230 S 400 310, 500 250 S 610 120, 750 86" stroke="currentColor" strokeOpacity=".35" strokeWidth="2" />
            <path d="M10 366 C 140 356, 176 280, 280 268 S 420 334, 520 278 S 630 158, 750 126" stroke="#1DBECF" strokeOpacity=".8" strokeWidth="1.6" strokeDasharray="7 8" />
            <circle cx="500" cy="250" r="5" fill="#1DBECF" />
            <circle cx="260" cy="230" r="4" fill="currentColor" />
          </svg>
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
      <section className="container-pb py-24">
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
              <EventCard key={event.id} event={event} />
            ))}
          </div>
        ) : (
          <div className="surface-dark relative overflow-hidden rounded-3xl px-6 py-12 text-bianco sm:px-12">
            <div className="hero-grid opacity-30" />
            <div className="relative grid gap-8 md:grid-cols-[1.2fr_0.8fr] md:items-end">
              <div>
                <div className="kicker mb-3">Il gruppo non si ferma</div>
                <h3 className="display text-4xl sm:text-5xl">Il prossimo appuntamento si pedala insieme.</h3>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-bianco/65">
                  Il calendario del club si aggiorna di continuo tra {settings.weekly_ride || "uscite di gruppo"}, gare e serate in sede. Tieni d'occhio questa pagina o iscriviti alla mailing list per ricevere gli aggiornamenti.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 md:justify-end">
                <Link href="/eventi" className="btn-light btn-sm">
                  Vai al calendario
                </Link>
                <Link href="/registrati" className="btn-outline border-bianco/30 btn-sm text-bianco hover:bg-bianco hover:text-nero">
                  Entra nel club
                </Link>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* CLUB */}
      <section className="border-y border-nero/10 bg-cream">
        <div className="container-pb grid gap-16 py-24 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <div>
            <div className="kicker mb-4">Il club</div>
            <h2 className="display text-5xl sm:text-6xl">
              Una squadra,
              <br />
              due ruote,
              <br />
              <span className="text-cyano-dark">nessuno indietro.</span>
            </h2>
            <div className="route-rule mt-8 max-w-[200px]" />
          </div>
          <div>
            <p className="text-lg leading-relaxed text-nero/80">{settings.about_short}</p>
            <p className="mt-6 text-[15px] leading-relaxed text-nero/65">
              Nel Pedale Bellariese trovi chi macina chilometri la domenica e chi prepara la prima gara, chi cura la logistica delle trasferte e chi tiene i conti in ordine. La bicicletta è il pretesto: il resto è comunità.
            </p>
            <div className="mt-10 grid gap-4 sm:grid-cols-2">
              {[
                ["Uscite di gruppo", "Percorsi per ritmo e livello, con rientro compatto."],
                ["Certificati e tessere", "Tutto in regola, con promemoria automatici."],
                ["Vestiario del club", "Ordini a finestra, taglie e riepiloghi ordinati."],
                ["Gare ed eventi", "Iscrizioni online, posti limitati e lista d'attesa."],
              ].map(([title, text]) => (
                <div key={title} className="glass rounded-2xl p-6">
                  <div className="flex items-center gap-3 font-display text-lg font-bold uppercase tracking-tight text-nero">
                    <span className="h-2 w-2 rounded-full bg-cyano" /> {title}
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-nero/60">{text}</p>
                </div>
              ))}
            </div>
            <div className="mt-10">
              <Link href="/club" className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-[0.08em] text-nero underline decoration-cyano decoration-2 underline-offset-4 hover:text-cyano-dark">
                Conosci il Pedale <Icon name="arrow" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* NEWS */}
      <section className="container-pb py-24">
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
          <div className="space-y-12">
            <NewsCard post={featuredNews} featured />
            {otherNews.length ? (
              <div className="grid gap-10 border-t border-nero/10 pt-12 md:grid-cols-2">
                {otherNews.map((post) => (
                  <NewsCard key={post.id} post={post} />
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="rounded-3xl border border-dashed border-nero/15 bg-white/45 px-8 py-16 text-center backdrop-blur-lg">
            <div className="font-display text-4xl font-bold uppercase tracking-tight text-nero">Il diario di bordo parte da qui.</div>
            <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-nero/65">
              Le news del club — uscite, trasferte, storie di soci — arriveranno presto in questa sezione.
            </p>
          </div>
        )}
      </section>

      {/* VESTIARIO */}
      <section className="surface-dark text-bianco">
        <div className="container-pb grid gap-16 py-24 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div>
            <div className="kicker mb-4">Vestiario ufficiale</div>
            <h2 className="display text-5xl sm:text-6xl">
              La maglia
              <br />
              si indossa <span className="text-cyano">insieme.</span>
            </h2>
            <p className="mt-6 max-w-lg text-[15px] leading-relaxed text-bianco/75">
              Capi tecnici e linee club ordinabili online in finestre dedicate. Scegli taglia e variante dalla tua area soci, segui lo stato dell'ordine e ritira quando è pronto.
            </p>
            {campaigns.length ? (
              <div className="mt-8 space-y-3">
                {campaigns.slice(0, 3).map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-4 rounded-xl border border-bianco/15 bg-bianco/5 px-5 py-4 text-sm">
                    <span className="font-semibold text-bianco">{c.name}</span>
                    <span className="text-xs uppercase tracking-[0.1em] text-bianco/65">Ordini aperti</span>
                  </div>
                ))}
              </div>
            ) : null}
            <div className="mt-10 flex flex-wrap gap-4">
              <Link href="/vestiario" className="btn-light">
                Scopri il vestiario <Icon name="arrow" />
              </Link>
              <Link href="/area/vestiario" className="btn-outline border-bianco/30 text-bianco hover:bg-bianco hover:text-nero">
                Ordina dall'area soci
              </Link>
            </div>
          </div>
          <div className="glass-dark relative overflow-hidden rounded-3xl p-10 sm:p-14">
            <div className="hero-grid opacity-20" />
            <div className="relative flex items-start justify-between gap-6">
              <div>
                <div className="eyebrow text-bianco/60">Kit club</div>
                <div className="mt-4 font-display text-[72px] font-extrabold uppercase leading-[0.85] tracking-tight sm:text-[96px]">
                  Pedale
                  <br />
                  <span className="text-cyano">Bellariese</span>
                </div>
              </div>
              <div className="hidden h-24 w-24 items-center justify-center rounded-full border border-bianco/20 text-bianco/80 sm:flex">
                <Icon name="shirt" className="h-10 w-10" />
              </div>
            </div>
            <div className="relative mt-12 grid grid-cols-3 gap-1 overflow-hidden rounded-xl border border-bianco/10 bg-bianco/5 text-center">
              {[
                ["Taglie", "XS–3XL"],
                ["Finestre", "A tempo"],
                ["Ritiro", "In sede"],
              ].map(([a, b]) => (
                <div key={a} className="px-4 py-5">
                  <div className="font-display text-xl font-bold uppercase text-bianco">{b}</div>
                  <div className="mt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-bianco/60">{a}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* COME ENTRARE */}
      <section className="container-pb py-24">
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
        <div className="grid gap-6 md:grid-cols-3">
          {STEPS.map((s) => (
            <div key={s.n} className="card relative overflow-hidden">
              <div className="font-display text-6xl font-extrabold leading-none text-cyano/10">{s.n}</div>
              <h3 className="mt-4 font-display text-2xl font-bold uppercase tracking-tight text-nero">{s.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-nero/60">{s.text}</p>
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4 text-sm text-nero/60">
          <span className="inline-flex items-center gap-2.5"><Icon name="check" className="text-cyano-dark h-4 w-4" /> Certificato medico gestito online</span>
          <span className="inline-flex items-center gap-2.5"><Icon name="check" className="text-cyano-dark h-4 w-4" /> Tessera e quota sotto controllo</span>
          <span className="inline-flex items-center gap-2.5"><Icon name="check" className="text-cyano-dark h-4 w-4" /> Comunicazioni via email, Telegram e push</span>
        </div>
      </section>

      {/* SPONSOR */}
      {sponsors.length ? (
        <section className="border-t border-nero/10 bg-cream">
          <div className="container-pb py-16">
            <div className="eyebrow mb-8 text-center">Con il sostegno di</div>
            <div className="flex flex-wrap items-center justify-center gap-x-14 gap-y-8">
              {sponsors.map((s) => {
                const logo = sponsorLogo(s.name);
                return (
                  <a
                    key={s.id}
                    href={s.url || "#"}
                    target={s.url ? "_blank" : undefined}
                    rel="noopener noreferrer"
                    className="flex flex-col items-center gap-2 transition-opacity hover:opacity-80"
                  >
                    {logo ? (
                      <img src={logo} alt={s.name} className="h-10 w-auto drop-shadow-sm" />
                    ) : (
                      <span className="font-display text-3xl font-bold uppercase tracking-tight text-nero/65 hover:text-cyano-dark">
                        {s.name}
                      </span>
                    )}
                    <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-nero/65">
                      {s.name}
                    </span>
                  </a>
                );
              })}
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}

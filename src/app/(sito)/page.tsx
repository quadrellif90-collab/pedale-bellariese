import Link from "next/link";
import { Icon, SectionHead } from "@/components/ui";
import { EventCard, NewsCard } from "@/components/site/Cards";
import { getActiveMembersCount, getOpenCampaigns, getPublishedEvents, getPublishedNews, getSiteSettings, getSponsors } from "@/lib/content";
import { ListToolbar } from "@/components/ListToolbar";
import { SocialFollowButtons } from "@/components/site/SocialFollowButtons";
import { matches, param, sortRows } from "@/lib/list-filters";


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

export default async function HomePage({ searchParams }: { searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  const sp=await searchParams; const sponsorQ=param(sp,"sponsor_q"),sponsorSort=param(sp,"sponsor_sort")||"ordine",sponsorDir=param(sp,"sponsor_dir")||"asc";
  const [settings, allEvents, news, campaigns, allSponsors, activeCount] = await Promise.all([
    getSiteSettings(),
    getPublishedEvents(50),
    getPublishedNews(3),
    getOpenCampaigns(),
    getSponsors(),
    // Conteggio con query di aggregazione, in cache condivisa: la home non legge database a ogni visita.
    getActiveMembersCount(),
  ]);
  const now = new Date().toISOString();
  const upcoming = allEvents.filter((e) => e.startAt && e.startAt >= now).slice(0, 3);
  const featuredNews = news[0];
  const otherNews = news.slice(1);
  const sponsors=sortRows(allSponsors.filter((s:any)=>matches(sponsorQ,s.name,s.tier)),sponsorSort,sponsorDir,(s:any,k:string)=>k==="nome"?s.name:Number(s.sort_order??s.sortOrder??0),["ordine","nome"],"ordine");

  return (
    <>
      {/* HERO — sfondo nero, cyano come unico accento */}
      <section className="hero relative overflow-hidden">
        <div className="hero-grid" />
        <div className="container-pb relative pt-8 pb-14 sm:pt-16 sm:pb-24 lg:pt-28 lg:pb-40">
          <div className="grid items-end gap-10 lg:grid-cols-[1.25fr_0.75fr]">
          <div className="max-w-3xl">
            <div className="kicker reveal mb-4 flex items-center gap-2 text-cyano/90 sm:mb-6">
              <span className="h-2 w-2 shrink-0 rounded-full bg-cyano" />
              {settings.hero_kicker}
            </div>
            <h1 className="display reveal reveal-delay-1 text-[clamp(2.5rem,12.5vw,7.5rem)] leading-[0.9] text-bianco sm:leading-[0.85]">
              {settings.hero_title}
            </h1>
            <p className="reveal reveal-delay-2 mt-5 max-w-xl text-base leading-relaxed text-bianco/90 sm:mt-8 sm:text-lg">
              {settings.hero_text}
            </p>
            <div className="reveal reveal-delay-3 mt-7 flex flex-col gap-3 sm:mt-10 sm:flex-row sm:flex-wrap sm:gap-4">
              <Link href="/registrati" className="btn-primary w-full px-6 py-3.5 text-[15px] shadow-lg shadow-cyano/20 sm:w-auto sm:px-7 sm:py-4">
                Diventa socio <Icon name="arrow" className="h-4 w-4" />
              </Link>
              <Link href="/eventi" className="btn-outline w-full border-bianco/30 px-6 py-3.5 text-[15px] text-bianco hover:border-cyano hover:bg-cyano hover:text-nero sm:w-auto sm:px-7 sm:py-4">
                Calendario eventi
              </Link>
              <Link href="/club" className="btn-outline w-full border-bianco/30 px-6 py-3.5 text-[15px] text-bianco hover:border-cyano hover:bg-cyano hover:text-nero sm:w-auto sm:px-7 sm:py-4">
                Scopri il club
              </Link>
            </div>
            <div className="reveal reveal-delay-3 mt-5">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-bianco/75">Segui il gruppo</div>
              <SocialFollowButtons facebook={settings.facebook} instagram={settings.instagram} variant="light" />
            </div>
          </div>
          <aside className="hidden rounded-3xl border border-white/15 bg-white/[0.07] p-6 text-bianco backdrop-blur-xl lg:block" aria-label="Prossimi appuntamenti">
            <div className="kicker mb-4 text-cyano">In gruppo</div>
            <div className="font-display text-3xl font-bold uppercase leading-tight">{settings.weekly_ride || "Uscita di gruppo"}</div>
            <p className="mt-3 text-sm leading-relaxed text-bianco/85">Uscite, gare, vestiario ufficiale e tesseramento gestiti dall&apos;area soci, con avvisi email e Telegram.</p>
            <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-2xl bg-black/25 p-3"><div className="font-display text-2xl font-bold">{activeCount > 0 ? activeCount : "—"}</div><div className="text-bianco/80">Soci attivi</div></div>
              <div className="rounded-2xl bg-black/25 p-3"><div className="font-display text-2xl font-bold">{upcoming.length || "—"}</div><div className="text-bianco/80">Prossimi eventi</div></div>
            </div>
            <Link href="/vestiario" className="btn-light btn-sm mt-5 w-full">Vestiario ufficiale</Link>
          </aside>
          </div>

          {/* Statistiche in griglia scura */}
          <div className="reveal reveal-delay-4 mt-10 grid grid-cols-2 gap-2 overflow-hidden rounded-3xl border border-white/10 bg-white/[0.06] backdrop-blur-xl sm:mt-16 sm:grid-cols-4">
            {[
              { big: settings.founded_year || "—", small: "Sulla strada dal" },
              { big: activeCount > 0 ? String(activeCount) : "Club", small: activeCount > 0 ? "Soci attivi" : "Una squadra, due ruote" },
              { big: "Domenica", small: settings.weekly_ride || "Uscita di gruppo" },
              { big: "Tutto l'anno", small: "Uscite, gare, eventi" },
            ].map((s) => (
              <div key={s.small} className="px-4 py-4 sm:px-6 sm:py-6">
                <div className="font-display text-[clamp(1.35rem,5.5vw,3rem)] font-extrabold leading-tight tracking-tight text-bianco">{s.big}</div>
                <div className="mt-1.5 text-[11px] font-bold uppercase leading-snug tracking-[0.12em] text-bianco/85 sm:mt-3 sm:text-[11px] sm:tracking-[0.13em]">{s.small}</div>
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
      <section className="container-pb py-14 sm:py-20 lg:py-24">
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
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-bianco/85">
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
        <div className="container-pb grid gap-10 py-14 sm:py-20 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:gap-16 lg:py-24">
          <div>
            <div className="kicker mb-4">Il club</div>
            <h2 className="display text-4xl sm:text-5xl lg:text-6xl">
              Una squadra,
              <br />
              due ruote,
              <br />
              <span className="text-cyano-dark">nessuno indietro.</span>
            </h2>
            <div className="route-rule mt-6 max-w-[200px] sm:mt-8" />
          </div>
          <div>
            <p className="text-base leading-relaxed text-nero/80 sm:text-lg">{settings.about_short}</p>
            <p className="mt-5 text-[15px] leading-relaxed text-nero/65 sm:mt-6">
              Nel Pedale Bellariese trovi chi macina chilometri la domenica e chi prepara la prima gara, chi cura la logistica delle trasferte e chi tiene i conti in ordine. La bicicletta è il pretesto: il resto è comunità.
            </p>
            <div className="mt-7 grid gap-3 sm:mt-10 sm:grid-cols-2 sm:gap-4">
              {[
                ["Uscite di gruppo", "Percorsi per ritmo e livello, con rientro compatto."],
                ["Certificati e tessere", "Tutto in regola, con promemoria automatici."],
                ["Vestiario del club", "Ordini a finestra, taglie e riepiloghi ordinati."],
                ["Gare ed eventi", "Iscrizioni online, posti limitati e lista d'attesa."],
              ].map(([title, text]) => (
                <div key={title} className="glass rounded-2xl p-5 sm:p-6">
                  <div className="flex items-center gap-3 font-display text-lg font-bold uppercase tracking-tight text-nero">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-cyano" /> {title}
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-nero/60 sm:mt-3">{text}</p>
                </div>
              ))}
            </div>
            <div className="mt-7 sm:mt-10">
              <Link href="/club" className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-[0.08em] text-nero underline decoration-cyano decoration-2 underline-offset-4 hover:text-cyano-dark">
                Conosci il Pedale <Icon name="arrow" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* NEWS */}
      <section className="container-pb py-14 sm:py-20 lg:py-24">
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
          <div className="space-y-8 sm:space-y-12">
            <NewsCard post={featuredNews} featured />
            {otherNews.length ? (
              <div className="grid gap-8 border-t border-nero/10 pt-8 sm:gap-10 sm:pt-12 md:grid-cols-2">
                {otherNews.map((post) => (
                  <NewsCard key={post.id} post={post} />
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="rounded-3xl border border-dashed border-nero/15 bg-white/45 px-5 py-10 text-center backdrop-blur-lg sm:px-8 sm:py-16">
            <div className="font-display text-3xl font-bold uppercase tracking-tight text-nero sm:text-4xl">Il diario di bordo parte da qui.</div>
            <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-nero/65">
              Le news del club — uscite, trasferte, storie di soci — arriveranno presto in questa sezione.
            </p>
          </div>
        )}
      </section>

      {/* VESTIARIO */}
      <section className="surface-dark text-bianco">
        <div className="container-pb grid gap-10 py-14 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-16 lg:py-24">
          <div>
            <div className="kicker mb-4">Vestiario ufficiale</div>
            <h2 className="display text-4xl sm:text-5xl lg:text-6xl">
              La maglia
              <br />
              si indossa <span className="text-cyano">insieme.</span>
            </h2>
            <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-bianco/90 sm:mt-6">
              Capi tecnici e linee club ordinabili online in finestre dedicate. Scegli taglia e variante dalla tua area soci, segui lo stato dell'ordine e ritira quando è pronto.
            </p>
            {campaigns.length ? (
              <div className="mt-6 space-y-3 sm:mt-8">
                {campaigns.slice(0, 3).map((c) => (
                  <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-bianco/15 bg-bianco/5 px-4 py-3.5 text-sm sm:gap-4 sm:px-5 sm:py-4">
                    <span className="font-semibold text-bianco">{c.name}</span>
                    <span className="text-xs uppercase tracking-[0.1em] text-bianco/85">Ordini aperti</span>
                  </div>
                ))}
              </div>
            ) : null}
            <div className="mt-7 flex flex-col gap-3 sm:mt-10 sm:flex-row sm:flex-wrap sm:gap-4">
              <Link href="/vestiario" className="btn-light w-full sm:w-auto">
                Scopri il vestiario <Icon name="arrow" />
              </Link>
              <Link href="/area/vestiario" className="btn-outline w-full border-bianco/30 text-bianco hover:bg-bianco hover:text-nero sm:w-auto">
                Ordina dall'area soci
              </Link>
            </div>
          </div>
          <div className="glass-dark relative overflow-hidden rounded-3xl p-6 sm:p-10 lg:p-14">
            <div className="hero-grid opacity-20" />
            <div className="relative flex items-start justify-between gap-6">
              <div>
                <div className="eyebrow text-bianco/60">Kit club</div>
                <div className="mt-4 font-display text-[clamp(2.75rem,13vw,6rem)] font-extrabold uppercase leading-[0.88] tracking-tight">
                  Pedale
                  <br />
                  <span className="text-cyano">Bellariese</span>
                </div>
              </div>
              <div className="hidden h-24 w-24 items-center justify-center rounded-full border border-bianco/20 text-bianco/80 sm:flex">
                <Icon name="shirt" className="h-10 w-10" />
              </div>
            </div>
            <div className="relative mt-8 grid grid-cols-3 gap-1 overflow-hidden rounded-xl border border-bianco/10 bg-bianco/5 text-center sm:mt-12">
              {[
                ["Taglie", "XS–3XL"],
                ["Finestre", "A tempo"],
                ["Ritiro", "In sede"],
              ].map(([a, b]) => (
                <div key={a} className="px-2 py-4 sm:px-4 sm:py-5">
                  <div className="font-display text-base font-bold uppercase text-bianco sm:text-xl">{b}</div>
                  <div className="mt-1 text-[11px] font-bold uppercase tracking-[0.12em] text-bianco/60 sm:tracking-[0.14em]">{a}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* COME ENTRARE */}
      <section className="container-pb py-14 sm:py-20 lg:py-24">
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
        <div className="mt-8 grid gap-4 sm:mt-10 sm:grid-cols-3 sm:gap-6">
          {STEPS.map((s) => (
            <div key={s.n} className="card relative overflow-hidden">
              <div className="font-display text-6xl font-extrabold leading-none text-cyano/10">{s.n}</div>
              <h3 className="mt-4 font-display text-2xl font-bold uppercase tracking-tight text-nero">{s.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-nero/60">{s.text}</p>
            </div>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-nero/60 sm:mt-10 sm:gap-x-8 sm:gap-y-4">
          <span className="inline-flex items-center gap-2.5"><Icon name="check" className="text-cyano-dark h-4 w-4" /> Certificato medico gestito online</span>
          <span className="inline-flex items-center gap-2.5"><Icon name="check" className="text-cyano-dark h-4 w-4" /> Tessera e quota sotto controllo</span>
          <span className="inline-flex items-center gap-2.5"><Icon name="check" className="text-cyano-dark h-4 w-4" /> Comunicazioni via email, Telegram e push</span>
        </div>
      </section>

      {/* SPONSOR */}
      {allSponsors.length ? (
        <section className="border-t border-nero/10 bg-cream">
          <div className="container-pb py-12 sm:py-16">
            <div className="eyebrow mb-8 text-center">Con il sostegno di</div>
            <ListToolbar action="/" q={sponsorQ} qName="sponsor_q" sortName="sponsor_sort" dirName="sponsor_dir" placeholder="Cerca sponsor…" sort={sponsorSort} dir={sponsorDir} sortOptions={[{value:"ordine",label:"Ordine vetrina"},{value:"nome",label:"Nome"}]} total={allSponsors.length} shown={sponsors.length}/>
            <div className="grid grid-cols-2 items-stretch justify-center gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {sponsors.map((s) => {
                const logo = sponsorLogo(s.name);
                return (
                  <a
                    key={s.id}
                    href={s.url || "#"}
                    target={s.url ? "_blank" : undefined}
                    rel="noopener noreferrer"
                    className="flex min-h-32 flex-col items-center justify-center gap-3 rounded-2xl border border-nero/10 bg-white px-5 py-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow"
                  >
                    {logo ? (
                      <img src={logo} alt={s.name} className="h-16 w-full max-w-[180px] object-contain" />
                    ) : (
                      <span className="font-display text-3xl font-bold uppercase tracking-tight text-nero/65 hover:text-cyano-dark">
                        {s.name}
                      </span>
                    )}
                    <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-nero/65">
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

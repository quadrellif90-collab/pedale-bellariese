import Link from "next/link";
import { EventCard } from "@/components/site/Cards";
import { EmptyState, Icon, SectionHead } from "@/components/ui";
import { getPublishedEvents, getSponsors } from "@/lib/content";
import { SponsorCarousel } from "@/components/client/SponsorCarousel";
import { toSponsorCarouselItems } from "@/lib/sponsors";
import { ListToolbar } from "@/components/ListToolbar";
import { matches, param, sortRows } from "@/lib/list-filters";


export const dynamic = "force-dynamic";

export const metadata = { title: "Eventi e gare" };

export default async function EventsPage({ searchParams }: { searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  const sp=await searchParams; const q=param(sp,"q"),tipo=param(sp,"tipo"),periodo=param(sp,"periodo"),sort=param(sp,"sort")||"data",dir=param(sp,"dir")||"asc";
  const [allEvents, sponsors] = await Promise.all([getPublishedEvents(100), getSponsors()]);
  const types=[...new Set(allEvents.map(e=>e.type).filter(Boolean))];
  const events=sortRows(allEvents.filter(e=>matches(q,e.title,e.locationName,e.address,e.description,e.type)&&(!tipo||e.type===tipo)),sort,dir,(e,k)=>k==="titolo"?e.title:k==="tipo"?e.type:e.startAt||"",["data","titolo","tipo"],"data");
  const now = new Date().toISOString();
  const upcoming = periodo==="passati"?[]:events.filter((e) => !e.startAt || e.startAt >= now);
  const past = periodo==="prossimi"?[]:events.filter((e) => e.startAt && e.startAt < now);
  return (
    <div className="container-pb py-14 sm:py-20">
      <SectionHead
        kicker="Calendario"
        title="Eventi e gare."
        intro="Uscite del gruppo, gare, trasferte e serate del club. Le iscrizioni si aprono e si chiudono online, con posti limitati e lista d'attesa quando serve."
        action={
          <Link href="/login?next=/area/eventi" className="btn-primary btn-sm">
            Iscriviti dall'area soci <Icon name="arrow" />
          </Link>
        }
      />
      <ListToolbar action="/eventi" q={q} placeholder="Cerca evento, luogo…" fields={[{name:"tipo",label:"Tipo",value:tipo,options:types.map(t=>({value:t,label:t}))},{name:"periodo",label:"Periodo",value:periodo,options:[{value:"prossimi",label:"Prossimi"},{value:"passati",label:"Passati"}]}]} sort={sort} dir={dir} sortOptions={[{value:"data",label:"Data"},{value:"titolo",label:"Titolo"},{value:"tipo",label:"Tipo"}]} total={allEvents.length} shown={events.length}/>
      {upcoming.length ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {upcoming.map((event) => (
            <EventCard key={event.id} event={event} />
          ))}
        </div>
      ) : (
        <EmptyState title="Nessun evento in calendario" text="Stiamo definendo le prossime uscite e gare. Nel frattempo trovi il gruppo ogni domenica: iscriviti alla mailing list per non perdere gli aggiornamenti.">
          <Link href="/registrati" className="btn-primary btn-sm">Entra nel club</Link>
          <Link href="/contatti" className="btn-outline btn-sm">Contatta il club</Link>
        </EmptyState>
      )}

      {past.length ? (
        <div className="mt-20">
          <div className="mb-6 flex items-center justify-between gap-4 border-b border-nero/10 pb-4">
            <h2 className="font-display text-3xl font-bold uppercase tracking-tight">Eventi passati</h2>
            <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/80">{past.length} appuntamenti</span>
          </div>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {past.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </div>
        </div>
      ) : null}
      {sponsors.length ? (
        <section className="mt-20 rounded-3xl border border-nero/10 bg-cream p-5 sm:p-7" aria-label="Sponsor">
          <div className="eyebrow mb-5 text-center">Con il sostegno di</div>
          <SponsorCarousel sponsors={toSponsorCarouselItems(sponsors)} compact label="Sponsor degli eventi" />
        </section>
      ) : null}
    </div>
  );
}


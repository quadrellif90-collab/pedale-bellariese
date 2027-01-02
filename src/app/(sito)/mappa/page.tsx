import Link from "next/link";
import { getPublishedEvents, getSiteSettings } from "@/lib/content";
import { formatDate } from "@/lib/utils";
import { ListToolbar } from "@/components/ListToolbar";
import { matches, param, sortRows } from "@/lib/list-filters";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mappa e sezioni", description: "Mappa del club, eventi e tutte le sezioni Pedale Bellariese." };
const SECTIONS = [
  ["/club","Il club","Storia, valori e sede"],["/eventi","Eventi","Calendario e iscrizioni"],["/news","News","Notizie del club"],["/vestiario","Vestiario","Catalogo 2027 e ordini"],["/diventa-socio","Diventa socio","Tesseramento e certificato"],["/contatti","Contatti","Scrivici e social"],["/guida","Guida","Come usare sito e area soci"],["/login","Area soci","Profilo, tessera, certificati, ordini"],["/privacy","Privacy","Consensi e dati"],["/trasparenza","Trasparenza","Rendiconto e documenti"],
] as const;
export default async function MappaPage({ searchParams }: { searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  const sp=await searchParams; const q=param(sp,"q"),sort=param(sp,"sort")||"data",dir=param(sp,"dir")||"asc";
  const [settings, allEvents] = await Promise.all([getSiteSettings(), getPublishedEvents(100).catch(() => [])]);
  const events=sortRows(allEvents.filter((e:any)=>matches(q,e.title,e.locationName,e.address)),sort,dir,(e:any,k:string)=>k==="titolo"?e.title:k==="luogo"?e.locationName||e.address:e.startAt||"",["data","titolo","luogo"],"data");
  const sections=sortRows(SECTIONS.filter(([href,title,text])=>matches(q,title,text,href)),sort,dir,(s,k)=>s[1],["data","titolo","luogo"],"titolo");
  const place = encodeURIComponent(settings.address || "Bellaria-Igea Marina RN");
  return <div className="container-pb py-12 sm:py-16">
    <p className="eyebrow">Mappa</p><h1 className="mt-3 font-display text-5xl font-bold uppercase">Dove siamo, dove andare.</h1>
    <p className="mt-4 max-w-2xl text-nero/75">Sede e ritrovo: {settings.address}. {settings.weekly_ride}.</p>
    <section aria-label="Mappa geografica" className="card mt-8 overflow-hidden p-0">
      <div className="relative min-h-72 bg-[linear-gradient(135deg,#dff3f5,#f7f3e8_55%,#cfe8d8)] p-6">
        <div aria-hidden className="absolute left-[18%] top-0 h-full w-10 rotate-12 bg-white/70" />
        <div aria-hidden className="absolute left-0 top-[58%] h-8 w-full -rotate-3 bg-white/60" />
        <div className="relative max-w-md rounded-2xl bg-white/95 p-5 shadow">
          <h2 className="font-display text-3xl font-bold uppercase">Bellaria-Igea Marina</h2>
          <p className="mt-2 text-sm text-nero/75">Lungomare, ritrovo uscite sociali e vita del club.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a className="btn-primary btn-sm" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${place}`}>Apri navigazione</a>
            <a className="btn-outline btn-sm" target="_blank" rel="noopener noreferrer" href={`https://www.openstreetmap.org/search?query=${place}`}>OpenStreetMap</a>
            <Link className="btn-outline btn-sm" href="/eventi">Eventi</Link>
          </div>
        </div>
      </div>
    </section>
    <div className="mt-10"><ListToolbar action="/mappa" q={q} placeholder="Cerca evento, luogo o sezione…" sort={sort} dir={dir} sortOptions={[{value:"data",label:"Data evento"},{value:"titolo",label:"Titolo"},{value:"luogo",label:"Luogo"}]} total={allEvents.length+SECTIONS.length} shown={events.length+sections.length}/></div>
    <section className="mt-10"><h2 className="font-display text-3xl font-bold uppercase">Luoghi eventi</h2>
      {events.length ? <div className="mt-4 grid gap-3 sm:grid-cols-2">{events.map((e:any)=><article key={e.id} className="card"><h3 className="font-semibold">{e.title}</h3><p className="mt-1 text-sm text-nero/70">{formatDate(e.startAt)} · {e.locationName || e.location || e.address || "Bellaria-Igea Marina"}</p><div className="mt-3 flex gap-2"><Link className="btn-outline btn-sm" href={`/eventi/${e.slug}`}>Dettaglio</Link><a className="btn-ghost btn-sm" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.address || e.locationName || e.location || "Bellaria-Igea Marina")}`}>Navigazione</a></div></article>)}</div> : <p className="mt-3 text-nero/70">Nessun evento pubblicato: il ritrovo resta il lungomare di Bellaria.</p>}
    </section>
    <section className="mt-10"><h2 className="font-display text-3xl font-bold uppercase">Mappa del sito</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{sections.map(([href,title,text])=><Link key={href} href={href} className="card transition hover:-translate-y-0.5 hover:border-cyano"><span className="font-display text-2xl font-bold uppercase">{title}</span><span className="mt-1 block text-sm text-nero/70">{text}</span></Link>)}</div>
    </section>
  </div>;
}

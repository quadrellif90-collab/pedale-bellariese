import Link from "next/link";
import { EventCard } from "@/components/site/Cards";
import { EmptyState, Icon, SectionHead } from "@/components/ui";
import { getPublishedEvents } from "@/lib/content";

export const dynamic = "force-dynamic";

export const metadata = { title: "Eventi e gare" };

export default async function EventsPage() {
  const events = await getPublishedEvents(100);
  const now = new Date().toISOString();
  const upcoming = events.filter((e) => !e.startAt || e.startAt >= now);
  const past = events.filter((e) => e.startAt && e.startAt < now).reverse();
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
    </div>
  );
}


import Link from "next/link";
import { notFound } from "next/navigation";
import { CoverFrame, EventTypeBadge } from "@/components/site/Cards";
import { Badge, Icon, Markdown } from "@/components/ui";
import { getEventBySlug } from "@/lib/content";
import { getSessionUser } from "@/lib/auth";
import { eventRegistrationState } from "@/lib/domain";
import { euro, formatDateLong, formatTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function EventDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [event, session] = await Promise.all([getEventBySlug(slug), getSessionUser()]);
  if (!event) notFound();
  const state = eventRegistrationState(event);
  const isPast = event.start_at && new Date(event.start_at).getTime() < Date.now();
  return (
    <article>
      <header className="border-b border-nero/10 bg-cream">
        <div className="container-pb grid gap-8 py-12 sm:py-16 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            <Link href="/eventi" className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/50 hover:text-nero">
              <Icon name="arrow" className="rotate-180" /> Calendario
            </Link>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <EventTypeBadge type={event.type} />
              {isPast ? <Badge tone="neutral">Concluso</Badge> : state.open ? <Badge tone="ok">Iscrizioni aperte</Badge> : <Badge tone="warn">{state.reason || "Iscrizioni chiuse"}</Badge>}
            </div>
            <h1 className="display mt-3 text-5xl sm:text-6xl">{event.title}</h1>
            <div className="mt-5 space-y-2 text-[15px] text-nero/65">
              {event.start_at ? (
                <div className="flex items-center gap-2">
                  <Icon name="calendar" className="text-cyano" />
                  <span>{formatDateLong(event.start_at)}{event.end_at ? ` Â· fino alle ${formatTime(event.end_at)}` : ""}</span>
                </div>
              ) : null}
              {event.location_name ? (
                <div className="flex items-center gap-2">
                  <Icon name="flag" className="text-cyano" />
                  <span>{event.location_name}{event.address ? ` â€” ${event.address}` : ""}</span>
                </div>
              ) : null}
            </div>
          </div>
          <CoverFrame fileId={event.cover_file_id} label={event.type || "Evento"} className="h-56 w-full rounded-2xl border border-nero/10 sm:h-72" />
        </div>
      </header>

      <div className="container-pb grid gap-10 py-12 lg:grid-cols-[1fr_340px]">
        <div>
          <Markdown content={event.description || "Dettagli in arrivo."} />

          {event.reg_opens_at || event.reg_closes_at ? (
            <div className="mt-8 rounded-2xl border border-nero/10 bg-cream p-5">
              <div className="eyebrow mb-3">Finestra iscrizioni</div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="text-xs font-bold uppercase tracking-[0.1em] text-nero/45">Apertura</div>
                  <div className="mt-1 font-semibold">{event.reg_opens_at ? formatDateLong(event.reg_opens_at) : "â€”"}</div>
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-[0.1em] text-nero/45">Chiusura</div>
                  <div className="mt-1 font-semibold">{event.reg_closes_at ? formatDateLong(event.reg_closes_at) : "â€”"}</div>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <aside className="space-y-4">
          <div className="card-dark">
            <div className="kicker mb-2">Partecipa</div>
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3 border-b border-paper/10 pb-3">
                <span className="text-paper/50">Quota</span>
                <span className="font-semibold text-paper">{Number(event.fee_cents || 0) > 0 ? euro(event.fee_cents) : "Gratuita"}</span>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-paper/10 pb-3">
                <span className="text-paper/50">Posti</span>
                <span className="font-semibold text-paper">{Number(event.max_participants || 0) > 0 ? event.max_participants : "Nessun limite"}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-paper/50">Lista d&apos;attesa</span>
                <span className="font-semibold text-paper">{event.waitlist_enabled ? "Prevista" : "Non prevista"}</span>
              </div>
            </div>
            {event.payment_note ? <p className="mt-4 text-xs leading-relaxed text-paper/55">{event.payment_note}</p> : null}
            <div className="mt-5">
              {!session ? (
                <Link href={`/login?next=/area/eventi`} className="btn-primary btn-sm w-full">Accedi per iscriverti</Link>
              ) : isPast ? (
                <span className="block rounded-full bg-white/10 px-4 py-2.5 text-center text-xs font-bold uppercase tracking-[0.1em] text-paper/60">Evento concluso</span>
              ) : state.open ? (
                <Link href="/area/eventi" className="btn-primary btn-sm w-full">Vai all&apos;iscrizione <Icon name="arrow" /></Link>
              ) : (
                <span className="block rounded-full bg-white/10 px-4 py-2.5 text-center text-xs font-bold uppercase tracking-[0.1em] text-paper/60">{state.reason || "Iscrizioni chiuse"}</span>
              )}
            </div>
          </div>
          <div className="card-flat text-xs leading-relaxed text-nero/55">
            Le iscrizioni sono riservate ai soci attivi. In caso di rinuncia, chi Ã¨ in lista d&apos;attesa viene promosso automaticamente e avvisato dall&apos;area soci.
          </div>
        </aside>
      </div>
    </article>
  );
}


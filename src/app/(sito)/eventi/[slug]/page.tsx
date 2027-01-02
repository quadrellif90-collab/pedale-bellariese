import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CoverFrame, EventTypeBadge } from "@/components/site/Cards";
import { Badge, Icon, Markdown } from "@/components/ui";
import { getEventBySlug } from "@/lib/content";
import { EventRegistrationLink } from "@/components/client/SiteSession";
import { ShareButtons } from "@/components/site/ShareButtons";
import { googleCalendarUrl } from "@/lib/feeds";
import { siteUrl } from "@/lib/seo";
import { eventRegistrationState } from "@/lib/domain";
import { euro, formatDateLong, formatTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const event = await getEventBySlug(slug).catch(() => null);
  if (!event) return { title: "Evento" };
  const description = String(event.description || "Evento del Pedale Bellariese a Bellaria-Igea Marina.")
    .replace(/[#>*_`\[\]()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
  return {
    title: event.title,
    description,
    alternates: { canonical: `/eventi/${slug}` },
    openGraph: {
      type: "website",
      locale: "it_IT",
      title: `${event.title} · Pedale Bellariese`,
      description,
      url: `/eventi/${slug}`,
      images: [{ url: "/opengraph-image", width: 1200, height: 630 }],
    },
    twitter: { card: "summary_large_image", title: event.title, description, images: ["/twitter-image"] },
  };
}

export default async function EventDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const event = await getEventBySlug(slug);
  if (!event) notFound();
  const state = eventRegistrationState(event);
  const isPast = event.startAt && new Date(event.startAt).getTime() < Date.now();
  const baseUrl = siteUrl();
  const googleUrl = googleCalendarUrl(event, { baseUrl });
  const icsHref = `/eventi/${encodeURIComponent(slug)}/evento.ics`;
  return (
    <article>
      <header className="border-b border-nero/10 bg-cream">
        <div className="container-pb grid gap-8 py-12 sm:py-16 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            <Link href="/eventi" className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero">
              <Icon name="arrow" className="rotate-180" /> Calendario
            </Link>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <EventTypeBadge type={event.type} />
              {isPast ? <Badge tone="neutral">Concluso</Badge> : state.open ? <Badge tone="ok">Iscrizioni aperte</Badge> : <Badge tone="warn">{state.reason || "Iscrizioni chiuse"}</Badge>}
            </div>
            <h1 className="display mt-3 text-5xl sm:text-6xl">{event.title}</h1>
            <ShareButtons title={event.title} url={`${baseUrl}/eventi/${slug}`} />
            {event.startAt ? (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {googleUrl ? (
                  <a href={googleUrl} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm">
                    <Icon name="calendar" /> Aggiungi al calendario
                  </a>
                ) : null}
                <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.address||event.locationName||"Bellaria-Igea Marina")}`} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm">Mappa ritrovo</a><a href={`https://open-meteo.com/en/docs#latitude=44.15&longitude=12.47`} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm">Meteo Bellaria</a><a href={icsHref} download className="btn-outline btn-sm">
                  <Icon name="download" /> Scarica .ics
                </a>
              </div>
            ) : null}
            <div className="mt-5 space-y-2 text-[15px] text-nero/65">
              {event.startAt ? (
                <div className="flex items-center gap-2">
                  <Icon name="calendar" className="text-cyano-dark" />
                  <span>{formatDateLong(event.startAt)}{event.endAt ? `· fino alle ${formatTime(event.endAt)}` : ""}</span>
                </div>
              ) : null}
              {event.locationName ? (
                <div className="flex items-center gap-2">
                  <Icon name="flag" className="text-cyano-dark" />
                  <span>{event.locationName}{event.address ? `— ${event.address}` : ""}</span>
                </div>
              ) : null}
            </div>
          </div>
          <CoverFrame fileId={event.coverFileId} label={event.type || "Evento"} className="h-56 w-full rounded-2xl border border-nero/10 sm:h-72" />
        </div>
      </header>

      <div className="container-pb grid gap-10 py-12 lg:grid-cols-[1fr_340px]">
        <div>
          <Markdown content={event.description || "Dettagli in arrivo."} />

          {event.regOpensAt || event.regClosesAt ? (
            <div className="mt-8 rounded-2xl border border-nero/10 bg-cream p-5">
              <div className="eyebrow mb-3">Finestra iscrizioni</div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="text-xs font-bold uppercase tracking-[0.1em] text-nero/65">Apertura</div>
                  <div className="mt-1 font-semibold">{event.regOpensAt ? formatDateLong(event.regOpensAt) : "—"}</div>
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-[0.1em] text-nero/65">Chiusura</div>
                  <div className="mt-1 font-semibold">{event.regClosesAt ? formatDateLong(event.regClosesAt) : "—"}</div>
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
                <span className="font-semibold text-paper">{Number(event.feeCents || 0) > 0 ? euro(event.feeCents) : "Gratuita"}</span>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-paper/10 pb-3">
                <span className="text-paper/50">Posti</span>
                <span className="font-semibold text-paper">{Number(event.maxParticipants || 0) > 0 ? event.maxParticipants : "Nessun limite"}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-paper/50">Lista d'attesa</span>
                <span className="font-semibold text-paper">{event.waitlistEnabled ? "Prevista" : "Non prevista"}</span>
              </div>
            </div>
            {event.paymentNote ? <p className="mt-4 text-xs leading-relaxed text-paper/55">{event.paymentNote}</p> : null}
            <div className="mt-5">
              <EventRegistrationLink isPast={Boolean(isPast)} open={state.open} reason={state.reason || "Iscrizioni chiuse"} />
            </div>
          </div>
          <div className="card-flat text-xs leading-relaxed text-nero/65">
            Le iscrizioni sono riservate ai soci attivi. In caso di rinuncia, chi è in lista d'attesa viene promosso automaticamente e avvisato dall'area soci.
          </div>
        </aside>
      </div>
    </article>
  );
}


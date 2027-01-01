import Link from "next/link";
import { Badge, Icon } from "@/components/ui";
import { mediaUrl } from "@/lib/storage";
import { eventRegistrationState } from "@/lib/domain";
import { formatDateLong, formatDateTime, formatTime, truncate } from "@/lib/utils";

const EVENT_TYPE_LABEL: Record<string, string> = {
  gara: "Gara",
  evento: "Evento",
  uscita: "Uscita",
  riunione: "Riunione",
  altro: "Appuntamento",
};

export function EventTypeBadge({ type, tone = "info" }: { type?: string; tone?: "info" | "danger" | "ok" | "neutral" }) {
  const key = String(type || "evento");
  return <Badge tone={tone}>{EVENT_TYPE_LABEL[key] || key}</Badge>;
}

export function CoverFrame({
  fileId,
  imageUrl,
  label,
  className = "",
  dark = false,
}: {
  fileId?: string | null;
  imageUrl?: string | null;
  label?: string;
  className?: string;
  dark?: boolean;
}) {
  const url = mediaUrl(fileId) || imageUrl || "";
  if (url) {
    return (
      <div className={`relative overflow-hidden ${className}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={label || ""} className="h-full w-full object-cover" loading="lazy" />
      </div>
    );
  }
  return (
    <div
      className={`relative flex items-end overflow-hidden ${
        dark ? "bg-nero text-paper" : "bg-sand text-nero"
      } ${className}`}
      aria-hidden="true"
    >
      <div className="absolute inset-0 opacity-60 paper-noise" />
      <svg viewBox="0 0 420 180" className="absolute inset-x-0 bottom-0 w-full opacity-70" fill="none" aria-hidden="true">
        <path d="M0 132 C 50 132, 60 84, 112 84 S 176 140, 230 140 S 300 74, 352 74 S 396 110, 420 106" stroke={dark ? "#f7f7f7" : "#001319"} strokeWidth="2" />
        <path d="M0 150 C 60 150, 74 112, 130 112 S 196 158, 256 158 S 322 104, 372 104 S 404 124, 420 122" stroke="#1DBECF" strokeWidth="1.4" strokeDasharray="5 6" />
      </svg>
      <div className="relative p-5">
        <div className="font-display text-6xl font-extrabold leading-none opacity-25">PB</div>
        {label ? <div className="eyebrow mt-1 opacity-60">{label}</div> : null}
      </div>
    </div>
  );
}

export function EventCard({ event }: { event: any }) {
  const start = event.startAt ? new Date(event.startAt) : null;
  const day = start ? new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "2-digit" }).format(start) : "—";
  const month = start ? new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", month: "short" }).format(start).replace(".", "") : "";
  const state = eventRegistrationState(event);
  return (
    <article className="group glass flex h-full flex-col overflow-hidden rounded-2xl transition-transform duration-200 hover:-translate-y-0.5">
      <div className="relative h-44">
        <CoverFrame fileId={event.coverFileId} label={EVENT_TYPE_LABEL[event.type] || "Evento"} className="h-full w-full" />
        <div className="absolute left-4 top-4 rounded-xl bg-white/85 px-3 py-2 text-center leading-none shadow-sm backdrop-blur">
          <div className="font-display text-3xl font-extrabold text-nero">{day}</div>
          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-cyano-dark">{month}</div>
        </div>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <EventTypeBadge type={event.type} />
          {state.open ? <Badge tone="ok">Iscrizioni aperte</Badge> : null}
        </div>
        <h3 className="font-display text-2xl font-bold uppercase leading-none tracking-tight text-nero">{event.title}</h3>
        <div className="mt-3 space-y-1.5 text-sm text-nero/60">
          {start ? (
            <div className="flex items-center gap-2">
              <Icon name="calendar" className="text-cyano-dark" />
              <span>{formatDateLong(event.startAt)} · {formatTime(event.startAt)}</span>
            </div>
          ) : null}
          {event.locationName ? (
            <div className="flex items-center gap-2">
              <Icon name="flag" className="text-cyano-dark" />
              <span>{event.locationName}</span>
            </div>
          ) : null}
        </div>
        {event.description ? <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-nero/60">{truncate(event.description.replace(/[#*_`]/g, ""), 130)}</p> : null}
        <div className="mt-5 flex items-center justify-between border-t border-nero/10 pt-4">
          <span className="text-xs font-semibold uppercase tracking-[0.1em] text-nero/65">Dettagli e iscrizione</span>
          <Link href={`/eventi/${event.slug || event.id}`} className="inline-flex items-center gap-1.5 text-sm font-bold text-nero underline decoration-cyano decoration-2 underline-offset-4 hover:text-cyano-dark">
            Apri <Icon name="arrow" />
          </Link>
        </div>
      </div>
    </article>
  );
}

export function NewsCard({ post, featured = false }: { post: any; featured?: boolean }) {
  return (
    <article className={`group ${featured ? "grid gap-6 sm:grid-cols-[1.1fr_0.9fr] sm:items-center" : "flex h-full flex-col"}`}>
      <Link href={`/news/${post.slug || post.id}`} className="block overflow-hidden rounded-2xl border border-nero/10">
        <CoverFrame fileId={post.coverFileId} label={post.category || "News"} className={featured ? "h-64 w-full sm:h-80" : "h-44 w-full"} />
      </Link>
      <div className={featured ? "py-2" : "flex flex-1 flex-col pt-4"}>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-nero/65">
          <span className="text-cyano-dark">{post.category || "Club"}</span>
          <span>·</span>
          <span>{formatDateTime(post.publishedAt || post.createdAt)}</span>
        </div>
        <h3 className={`mt-2 font-display font-bold uppercase leading-[0.98] tracking-tight text-nero ${featured ? "text-4xl sm:text-5xl" : "text-2xl"}`}>
          <Link href={`/news/${post.slug || post.id}`} className="hover:text-nero">
            {post.title}
          </Link>
        </h3>
        {post.excerpt ? <p className="mt-3 text-sm leading-relaxed text-nero/60">{post.excerpt}</p> : null}
        <div className={featured ? "mt-5" : "mt-auto pt-4"}>
          <Link href={`/news/${post.slug || post.id}`} className="inline-flex items-center gap-1.5 text-sm font-bold text-nero underline decoration-cyano decoration-2 underline-offset-4 hover:text-cyano-dark">
            Leggi <Icon name="arrow" />
          </Link>
        </div>
      </div>
    </article>
  );
}


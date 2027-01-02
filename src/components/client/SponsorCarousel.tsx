"use client";

import { useEffect, useRef, useState } from "react";
import type { SponsorCarouselItem } from "@/lib/sponsors";

export function SponsorCarousel({
  sponsors,
  compact = false,
  dark = false,
  label = "Sponsor del Pedale Bellariese",
}: {
  sponsors: SponsorCarouselItem[];
  compact?: boolean;
  dark?: boolean;
  label?: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [manualPaused, setManualPaused] = useState(false);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || paused || manualPaused || sponsors.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      const card = track.querySelector<HTMLElement>("[data-sponsor-card]");
      const step = card ? card.offsetWidth + 16 : 240;
      const max = track.scrollWidth - track.clientWidth;
      if (track.scrollLeft >= max - 8) track.scrollTo({ left: 0, behavior: "smooth" });
      else track.scrollBy({ left: step, behavior: "smooth" });
    }, 3200);
    return () => window.clearInterval(timer);
  }, [manualPaused, paused, sponsors.length]);

  if (!sponsors.length) return null;
  const move = (direction: -1 | 1) => {
    const track = trackRef.current;
    if (!track) return;
    const card = track.querySelector<HTMLElement>("[data-sponsor-card]");
    track.scrollBy({ left: direction * ((card?.offsetWidth || 224) + 16), behavior: "smooth" });
  };

  return (
    <div
      className="relative"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => window.setTimeout(() => setPaused(false), 2500)}
    >
      <div
        ref={trackRef}
        role="region"
        aria-label={label}
        aria-live="off"
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {sponsors.map((sponsor) => {
          const content = (
            <>
              <span className={`flex w-full items-center justify-center ${compact ? "h-12" : "h-16"}`}>
                {sponsor.logoUrl ? (
                  // Loghi locali o media autorizzati: dimensioni fisse, niente layout shift.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={sponsor.logoUrl} alt={`Logo ${sponsor.name}`} width={180} height={64} loading="lazy" className={`${compact ? "max-h-12" : "max-h-16"} w-full max-w-[180px] object-contain`} />
                ) : (
                  <span className="font-display text-2xl font-bold uppercase tracking-tight">{sponsor.name}</span>
                )}
              </span>
              <span className={`text-center text-[11px] font-bold uppercase tracking-[0.14em] ${dark ? "text-nero/65" : "text-nero/65"}`}>{sponsor.name}</span>
              {sponsor.tier ? <span className="text-center text-[10px] uppercase tracking-[0.12em] text-nero/50">{sponsor.tier}</span> : null}
            </>
          );
          const className = `flex ${compact ? "min-h-24 w-44" : "min-h-32 w-56"} shrink-0 snap-start flex-col items-center justify-center gap-2 rounded-2xl border border-nero/10 bg-white px-5 py-4 text-nero shadow-sm transition hover:-translate-y-0.5 hover:shadow focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2`;
          return sponsor.url ? (
            <a key={sponsor.id} data-sponsor-card href={sponsor.url} target="_blank" rel="noopener noreferrer" aria-label={`Visita ${sponsor.name}`} className={className}>{content}</a>
          ) : (
            <div key={sponsor.id} data-sponsor-card className={className}>{content}</div>
          );
        })}
      </div>
      {sponsors.length > 1 ? (
        <div className={`mt-2 flex items-center justify-center gap-2 ${dark ? "text-paper" : "text-nero"}`}>
          <button type="button" onClick={() => move(-1)} aria-label="Sponsor precedenti" className="btn-outline btn-sm">←</button>
          <button type="button" onClick={() => setManualPaused((value) => !value)} aria-pressed={manualPaused} className="btn-outline btn-sm">
            {manualPaused ? "Riprendi rotazione" : "Pausa rotazione"}
          </button>
          <button type="button" onClick={() => move(1)} aria-label="Sponsor successivi" className="btn-outline btn-sm">→</button>
        </div>
      ) : null}
    </div>
  );
}

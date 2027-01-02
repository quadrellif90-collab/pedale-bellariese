"use client";

import { useState } from "react";
import type { SocialGalleryItem } from "@/lib/social-gallery";

export function SocialEmbedCard({ item }: { item: SocialGalleryItem }) {
  const [loaded, setLoaded] = useState(false);
  const platformLabel = item.platform === "instagram" ? "Instagram" : "Facebook";
  return (
    <article className="card flex h-full flex-col overflow-hidden p-0">
      <div className="flex items-center justify-between gap-3 border-b border-nero/10 px-5 py-4">
        <div>
          <div className="eyebrow">{platformLabel}</div>
          <h3 className="mt-1 font-display text-xl font-bold uppercase leading-tight">{item.title}</h3>
        </div>
        <a href={item.url} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm shrink-0">Apri</a>
      </div>
      {item.caption ? <p className="line-clamp-4 px-5 pt-4 text-sm leading-relaxed text-nero/70">{item.caption}</p> : null}
      <div className="mt-auto px-5 py-5">
        {item.embedUrl && loaded ? (
          <iframe
            src={item.embedUrl}
            title={`${item.title} — contenuto ${platformLabel}`}
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="encrypted-media; picture-in-picture; web-share"
            allowFullScreen
            className="h-[560px] w-full rounded-xl border border-nero/10 bg-white"
          />
        ) : item.embedUrl ? (
          <button type="button" onClick={() => setLoaded(true)} className="flex min-h-56 w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-nero/25 bg-cream px-5 text-center hover:border-nero/50">
            {item.imageUrl ? (
              // Anteprima API ufficiale, visibile solo in area autenticata.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.imageUrl} alt="" width={640} height={480} loading="lazy" className="max-h-64 w-full rounded-lg object-cover" />
            ) : null}
            <span className="btn-primary btn-sm">Carica contenuto {platformLabel}</span>
            <span className="text-xs leading-relaxed text-nero/60">Privacy: Meta viene contattata solo dopo il tuo click.</span>
          </button>
        ) : (
          <div className="rounded-xl border border-dashed border-nero/25 bg-cream px-5 py-8 text-center">
            <p className="text-sm leading-relaxed text-nero/70">Questo contenuto Facebook è in un gruppo: Meta non offre un embed ufficiale per i feed dei gruppi.</p>
            <a href={item.url} target="_blank" rel="noopener noreferrer" className="btn-primary btn-sm mt-4">Vedi su Facebook</a>
          </div>
        )}
      </div>
    </article>
  );
}

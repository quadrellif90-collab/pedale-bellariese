"use client";
import { useEffect, useId, useRef } from "react";
import Link from "next/link";

export type GarmentVariant = { id: string; label?: string; size?: string; color?: string; priceLabel?: string; stockQty?: number };
export default function GarmentPopup({ name, category, description, imageUrl, priceLabel, variants = [], orderHref, orderLabel = "Ordina", triggerClassName = "h-44 w-full", maxPerMember }: {
  name: string; category?: string; description?: string; imageUrl?: string; priceLabel: string; variants?: GarmentVariant[]; orderHref?: string; orderLabel?: string; triggerClassName?: string; maxPerMember?: number;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current; if (!d) return;
    const onClick = (e: MouseEvent) => { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); };
    d.addEventListener("click", onClick); return () => d.removeEventListener("click", onClick);
  }, []);
  return <>
    <button type="button" onClick={() => ref.current?.showModal()} aria-haspopup="dialog" aria-label={`Apri dettagli ${name}`} className={`group relative block overflow-hidden text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-cyano ${triggerClassName}`}>
      {imageUrl ? <img src={imageUrl} alt={name} className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]" loading="lazy" /> : <span className="flex h-full w-full items-end bg-sand p-5 font-display text-6xl font-extrabold text-nero/25">PB</span>}
      <span className="absolute bottom-3 right-3 rounded-full bg-nero/85 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-paper">Dettagli +</span>
    </button>
    <dialog ref={ref} aria-labelledby={titleId} className="m-auto max-h-[92dvh] w-[min(94vw,880px)] overflow-auto rounded-3xl border border-nero/10 bg-paper p-0 text-nero shadow-2xl backdrop:bg-nero/70 backdrop:backdrop-blur-sm">
      <div className="grid md:grid-cols-2">
        <div className="bg-cream">{imageUrl ? <img src={imageUrl} alt={name} className="h-72 w-full object-cover md:h-full md:min-h-[520px]" /> : <div className="flex h-72 items-end bg-sand p-6 font-display text-7xl font-extrabold text-nero/25 md:h-full">PB</div>}</div>
        <div className="flex flex-col p-6 sm:p-8">
          <div className="flex items-start justify-between gap-4"><div><div className="eyebrow">{category || "Abbigliamento"}</div><h2 id={titleId} className="mt-1 font-display text-4xl font-bold uppercase leading-none">{name}</h2></div>
          <button type="button" onClick={() => ref.current?.close()} aria-label="Chiudi dettagli capo" className="rounded-full border border-nero/15 px-3 py-2 text-sm font-bold hover:bg-nero hover:text-paper focus:outline-none focus-visible:ring-4 focus-visible:ring-cyano">✕</button></div>
          <div className="mt-5 font-display text-4xl font-bold">{priceLabel}</div>
          {maxPerMember ? <p className="mt-1 text-xs font-bold uppercase tracking-wider text-nero/65">Massimo {maxPerMember} pezzi per socio</p> : null}
          {description ? <p className="mt-4 text-sm leading-relaxed text-nero/70">{description}</p> : null}
          <h3 className="mt-6 text-xs font-bold uppercase tracking-[0.12em]">Taglie e varianti</h3>
          <div className="mt-2 flex flex-wrap gap-2">{variants.length ? variants.map(v => <span key={v.id} className="rounded-full border border-nero/15 px-3 py-1.5 text-xs font-semibold">{v.label || [v.size, v.color].filter(Boolean).join(" · ") || "Variante"}{v.priceLabel ? ` · ${v.priceLabel}` : ""}{typeof v.stockQty === "number" ? ` · giac. ${v.stockQty}` : ""}</span>) : <span className="text-sm text-nero/65">Varianti in definizione</span>}</div>
          <p className="mt-5 text-xs leading-relaxed text-nero/65">Variazioni su misura e note particolari si indicano nell'ordine. Premi Esc o tocca fuori per chiudere.</p>
          <div className="mt-auto flex flex-wrap gap-3 pt-7">{orderHref ? <Link href={orderHref} className="btn-primary" onClick={() => ref.current?.close()}>{orderLabel}</Link> : null}<button type="button" className="btn-outline" onClick={() => ref.current?.close()}>Chiudi</button></div>
        </div>
      </div>
    </dialog>
  </>;
}

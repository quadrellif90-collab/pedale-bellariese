/** Condivisione gratuita via link WhatsApp/Telegram (nessuna API, nessun costo). */
export function ShareButtons({ title, url }: { title: string; url: string }) {
  const text = encodeURIComponent(`${title} · Pedale Bellariese`);
  const link = encodeURIComponent(url);
  return (
    <div className="mt-6 flex flex-wrap items-center gap-2">
      <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-nero/65">Condividi</span>
      <a
        href={`https://wa.me/?text=${text}%20${link}`}
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-full border border-nero/20 px-3.5 py-1.5 text-xs font-bold text-nero transition hover:border-cyano hover:bg-cyano/10"
      >
        WhatsApp
      </a>
      <a
        href={`https://t.me/share/url?url=${link}&text=${text}`}
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-full border border-nero/20 px-3.5 py-1.5 text-xs font-bold text-nero transition hover:border-cyano hover:bg-cyano/10"
      >
        Telegram
      </a>
    </div>
  );
}

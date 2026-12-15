import Link from "next/link";
import { BrandMark, Icon } from "@/components/ui";

export const dynamic = "force-dynamic";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen bg-paper lg:grid-cols-[0.95fr_1.05fr]">
      <aside className="hero hidden flex-col justify-between p-10 lg:flex">
        <div className="hero-grid" />
        <div className="relative">
          <Link href="/" aria-label="Torna al sito">
            <BrandMark light />
          </Link>
        </div>
        <div className="relative">
          <div className="kicker mb-4 text-paper/70">Area riservata</div>
          <div className="display text-6xl leading-[0.9] text-paper">
            Il club
            <br />
            entra
            <br />
            <span className="text-signal">nell&apos;area soci.</span>
          </div>
          <p className="mt-6 max-w-md text-sm leading-relaxed text-paper/60">
            Certificati, tesseramento, ordini vestiario, eventi e comunicazioni: tutto quello che serve per pedalare con il Pedale Bellariese, in un unico posto.
          </p>
          <div className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-[11px] font-bold uppercase tracking-[0.14em] text-paper/45">
            <span className="inline-flex items-center gap-2"><Icon name="shield" className="text-signal" /> Dati protetti</span>
            <span className="inline-flex items-center gap-2"><Icon name="bell" className="text-signal" /> Avvisi e scadenze</span>
            <span className="inline-flex items-center gap-2"><Icon name="bike" className="text-signal" /> Bellaria-Igea Marina</span>
          </div>
        </div>
        <div className="relative text-[11px] uppercase tracking-[0.14em] text-paper/35">ASD Pedale Bellariese</div>
      </aside>
      <main className="flex flex-col">
        <div className="flex items-center justify-between px-5 py-5 sm:px-8 lg:justify-end">
          <Link href="/" className="lg:hidden"><BrandMark /></Link>
          <Link href="/" className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-ink/55 hover:text-ink">
            <Icon name="arrow" className="rotate-180" /> Torna al sito
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center px-5 pb-14 sm:px-8">
          <div className="w-full max-w-md">{children}</div>
        </div>
      </main>
    </div>
  );
}

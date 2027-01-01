import Link from "next/link";
import { BrandMark, Icon } from "@/components/ui";

export const dynamic = "force-dynamic";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="surface-light flex min-h-dvh flex-col lg:grid lg:min-h-dvh lg:grid-cols-[0.95fr_1.05fr]">
      <aside
        className="hero hidden flex-col justify-between p-10 lg:flex"
        style={{ paddingTop: "max(2.5rem, env(safe-area-inset-top))", paddingBottom: "max(2.5rem, env(safe-area-inset-bottom))" }}
      >
        <div className="hero-grid" />
        <div className="relative">
          <Link href="/" aria-label="Torna al sito">
            <BrandMark onDark />
          </Link>
        </div>
        <div className="relative">
          <div className="kicker mb-4 text-paper/70">Area riservata</div>
          <div className="display text-6xl leading-[0.9] text-paper">
            Il club
            <br />
            entra
            <br />
            <span className="text-cyano">nell'area soci.</span>
          </div>
          <p className="mt-6 max-w-md text-sm leading-relaxed text-paper/70">
            Certificati, tesseramento, ordini vestiario, eventi e comunicazioni: tutto quello che serve per pedalare con il Pedale Bellariese, in un unico posto.
          </p>
          <div className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-[11px] font-bold uppercase tracking-[0.14em] text-paper/65">
            <span className="inline-flex items-center gap-2"><Icon name="shield" className="text-cyano" /> Dati protetti</span>
            <span className="inline-flex items-center gap-2"><Icon name="bell" className="text-cyano" /> Avvisi e scadenze</span>
            <span className="inline-flex items-center gap-2"><Icon name="bike" className="text-cyano" /> Bellaria-Igea Marina</span>
          </div>
        </div>
        <div className="relative text-[11px] uppercase tracking-[0.14em] text-paper/70">ASD Pedale Bellariese</div>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="hero relative overflow-hidden px-5 pb-4 pt-safe-bar text-paper lg:hidden">
          <div className="hero-grid opacity-25" />
          <div className="relative flex items-center justify-between gap-3">
            <Link href="/" aria-label="Torna al sito"><BrandMark onDark /></Link>
            <Link href="/" className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-paper/80 hover:text-paper">
              <Icon name="arrow" className="rotate-180" /> Sito
            </Link>
          </div>
          <div className="relative mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-bold uppercase tracking-[0.12em] text-paper/75">
            <span>Area riservata</span>
            <span>Dati protetti</span>
            <span>Avvisi e scadenze</span>
          </div>
        </div>
        <div
          className="hidden items-center justify-between px-8 py-5 lg:flex lg:justify-end"
          style={{ paddingTop: "max(1.25rem, env(safe-area-inset-top))" }}
        >
          <Link href="/" className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero">
            <Icon name="arrow" className="rotate-180" /> Torna al sito
          </Link>
        </div>
        <div className="pb-safe-lg flex flex-1 items-start justify-center px-5 pt-5 sm:px-8 sm:pt-7 lg:items-center lg:pt-0">
          <div className="w-full max-w-md pb-2 lg:pb-0">{children}</div>
        </div>
      </main>
    </div>
  );
}

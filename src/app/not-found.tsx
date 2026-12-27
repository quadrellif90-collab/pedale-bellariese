import Link from "next/link";
import { BrandMark, Icon } from "@/components/ui";

export const metadata = { title: "Pagina non trovata" };

export default function NotFound() {
  return (
    <div className="hero pt-safe pb-safe flex min-h-dvh flex-col">
      <div className="hero-grid" />
      <div className="container-pb relative flex flex-1 flex-col justify-center py-12 sm:py-20">
        <Link href="/" className="mb-8 w-fit sm:mb-12"><BrandMark onDark /></Link>
        <div className="kicker mb-4 text-paper/70">Errore 404 · fuori percorso</div>
        <h1 className="display text-4xl text-paper sm:text-8xl">Questa strada<br />non porta al mare.</h1>
        <p className="mt-5 max-w-lg text-base leading-relaxed text-paper/65 sm:mt-6">
          La pagina che cercavi non esiste, è stata spostata o il link non è più valido. Torna al percorso principale e riparti da lì.
        </p>
        <div className="mt-7 flex flex-col gap-3 sm:mt-8 sm:flex-row sm:flex-wrap">
          <Link href="/" className="btn-primary w-full sm:w-auto">Torna alla home <Icon name="arrow" /></Link>
          <Link href="/eventi" className="btn-outline w-full border-paper/30 text-paper hover:bg-paper hover:text-nero sm:w-auto">Vedi gli eventi</Link>
          <Link href="/contatti" className="btn-ghost w-full text-paper/75 hover:bg-white/10 hover:text-paper sm:w-auto">Contattaci</Link>
        </div>
      </div>
    </div>
  );
}


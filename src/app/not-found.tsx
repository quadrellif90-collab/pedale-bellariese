import Link from "next/link";
import { BrandMark, Icon } from "@/components/ui";

export const metadata = { title: "Pagina non trovata" };

export default function NotFound() {
  return (
    <div className="hero flex min-h-screen flex-col">
      <div className="hero-grid" />
      <div className="container-pb relative flex flex-1 flex-col justify-center py-20">
        <Link href="/" className="mb-12 w-fit"><BrandMark light /></Link>
        <div className="kicker mb-4 text-paper/70">Errore 404 Â· fuori percorso</div>
        <h1 className="display text-6xl text-paper sm:text-8xl">Questa strada<br />non porta al mare.</h1>
        <p className="mt-6 max-w-lg text-base leading-relaxed text-paper/65">
          La pagina che cercavi non esiste, Ã¨ stata spostata o il link non Ã¨ piÃ¹ valido. Torna al percorso principale e riparti da lÃ¬.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/" className="btn-primary">Torna alla home <Icon name="arrow" /></Link>
          <Link href="/eventi" className="btn-outline border-paper/30 text-paper hover:bg-paper hover:text-nero">Vedi gli eventi</Link>
          <Link href="/contatti" className="btn-ghost text-paper/75 hover:bg-white/10 hover:text-paper">Contattaci</Link>
        </div>
      </div>
    </div>
  );
}


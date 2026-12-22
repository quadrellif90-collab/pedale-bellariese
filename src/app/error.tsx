"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="container-pb py-20">
      <p className="eyebrow">Pedale Bellariese</p>
      <h1 className="display mt-3 text-4xl">Qualcosa è andato storto</h1>
      <p className="mt-4 max-w-xl text-nero/65">
        La pagina non si è caricata. Riprova tra qualche istante: se il problema resta, torna alla home.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <button type="button" onClick={() => reset()} className="btn-primary">
          Riprova
        </button>
        <a href="/" className="btn-outline">
          Torna alla home
        </a>
      </div>
    </main>
  );
}

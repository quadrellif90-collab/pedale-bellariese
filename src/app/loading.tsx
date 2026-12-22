export default function Loading() {
  return (
    <main className="container-pb py-20" role="status" aria-live="polite">
      <p className="eyebrow">Pedale Bellariese</p>
      <h1 className="display mt-3 text-4xl">Caricamento…</h1>
      <div className="mt-8 grid gap-4 sm:grid-cols-3" aria-hidden="true">
        <div className="h-36 animate-pulse rounded-2xl bg-nero/10" />
        <div className="h-36 animate-pulse rounded-2xl bg-nero/10" />
        <div className="h-36 animate-pulse rounded-2xl bg-nero/10" />
      </div>
    </main>
  );
}

import Link from "next/link";
import type { Page } from "@/lib/list-filters";

/**
 * Navigazione pagine per le liste del gestionale: link reali (funziona senza
 * JavaScript, condivisibile via URL), filtri correnti preservati, target
 * touch ampi e stato corrente annunciato agli screen reader.
 */
export function Pagination({
  basePath,
  params,
  page,
  label = "Pagine dei risultati",
}: {
  basePath: string;
  /** Parametri correnti della pagina (filtri/ordinamento), senza `pagina`. */
  params: Record<string, string | string[] | undefined>;
  page: Page<unknown>;
  label?: string;
}) {
  if (page.totalPages <= 1) return null;
  const hrefFor = (target: number) => {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (key === "pagina") continue;
      if (typeof value === "string" && value) qs.set(key, value);
      else if (Array.isArray(value)) value.filter(Boolean).forEach((v) => qs.append(key, v));
    }
    if (target > 1) qs.set("pagina", String(target));
    const query = qs.toString();
    return query ? `${basePath}?${query}` : basePath;
  };
  // Finestra compatta: prima, ultima e ±2 intorno alla corrente.
  const numbers = Array.from(
    new Set([1, page.totalPages, page.page - 2, page.page - 1, page.page, page.page + 1, page.page + 2]),
  )
    .filter((n) => n >= 1 && n <= page.totalPages)
    .sort((a, b) => a - b);
  const linkClass =
    "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-nero/15 px-3 text-sm font-semibold text-nero/75 transition hover:border-nero/40 hover:text-nero focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyano";
  const disabledClass =
    "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-nero/10 px-3 text-sm font-semibold text-nero/35";
  return (
    <nav aria-label={label} className="mt-4 flex flex-wrap items-center gap-2">
      <span className="mr-1 text-xs font-bold uppercase tracking-[0.12em] text-nero/60" aria-live="polite">
        {page.from}–{page.to} di {page.total}
      </span>
      {page.page > 1 ? (
        <Link href={hrefFor(page.page - 1)} rel="prev" className={linkClass} aria-label="Pagina precedente">
          ← Prec.
        </Link>
      ) : (
        <span className={disabledClass} aria-disabled="true">← Prec.</span>
      )}
      {numbers.map((n, index) => (
        <span key={n} className="inline-flex items-center gap-2">
          {index > 0 && numbers[index - 1] < n - 1 ? <span aria-hidden="true" className="text-nero/40">…</span> : null}
          {n === page.page ? (
            <span aria-current="page" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-nero px-3 text-sm font-bold text-paper">
              {n}
            </span>
          ) : (
            <Link href={hrefFor(n)} className={linkClass} aria-label={`Pagina ${n}`}>
              {n}
            </Link>
          )}
        </span>
      ))}
      {page.page < page.totalPages ? (
        <Link href={hrefFor(page.page + 1)} rel="next" className={linkClass} aria-label="Pagina successiva">
          Succ. →
        </Link>
      ) : (
        <span className={disabledClass} aria-disabled="true">Succ. →</span>
      )}
    </nav>
  );
}

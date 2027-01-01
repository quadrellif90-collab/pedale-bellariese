import Link from "next/link";
import { Icon, SubmitButton } from "@/components/ui";
import { getSiteSettings } from "@/lib/content";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase";
import { loadPrimaNota } from "@/lib/prima-nota-server";
import {
  PUBLIC_BALANCE_UNAVAILABLE,
  buildPublicBalanceReport,
  normalizePublicBalanceSettings,
} from "@/lib/public-balance";
import { euro, getErrorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Rendiconto annuale",
  description:
    "Incassi, spese, saldo e spese per categoria del club per l'anno scelto, senza dati personali dei soci.",
  alternates: { canonical: "/trasparenza" },
};

export default async function TransparencyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const settings = await getSiteSettings();
  const publicBalance = normalizePublicBalanceSettings(settings);
  const annoRaw = typeof sp.anno === "string" ? sp.anno.trim() : "";
  let primaNotaRows: any[] = [];
  let expenses: any[] = [];
  if (publicBalance.enabled) {
    try {
      const [primaNotaResult, expenseRows] = await Promise.all([
        loadPrimaNota({}),
        listAllDocs(COLLECTIONS.expenses, [], null, 5000),
      ]);
      primaNotaRows = primaNotaResult?.primaNota?.rows || [];
      expenses = expenseRows || [];
    } catch (error) {
      console.warn("[trasparenza] rendiconto non disponibile:", getErrorMessage(error));
    }
  }
  const report = buildPublicBalanceReport({
    enabled: publicBalance.enabled,
    note: publicBalance.note,
    year: annoRaw,
    primaNotaRows,
    expenses,
    clubName: settings.club_name,
  });
  const balanceTone = report.balanceCents >= 0 ? "text-cyano-dark" : "text-danger";

  return (
    <div className="bg-cream">
      <section className="border-b border-nero/10 bg-cream">
        <div className="container-pb flex flex-col gap-6 py-12 sm:py-16 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <div className="kicker mb-4">Trasparenza</div>
            <h1 className="display text-5xl uppercase text-nero sm:text-6xl">{report.title}</h1>
            <p className="mt-4 text-base leading-relaxed text-nero/65">
              Incassi e spese del club per l&apos;anno selezionato, con il dettaglio delle spese per categoria. Nessun
              dato personale dei soci.
            </p>
          </div>
          {report.available ? (
            <div className="flex flex-wrap items-end gap-2">
              <form method="get" action="/trasparenza" className="flex flex-wrap items-end gap-2">
                <div>
                  <label htmlFor="transparency-year" className="label">Anno</label>
                  <select id="transparency-year" name="anno" defaultValue={report.year} className="select">
                    {report.years.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                </div>
                <SubmitButton variant="dark" className="btn-sm">Mostra</SubmitButton>
              </form>
              <Link
                href={`/trasparenza/stampa?anno=${encodeURIComponent(report.year)}`}
                className="btn-outline btn-sm"
              >
                <Icon name="download" /> Stampa rendiconto
              </Link>
            </div>
          ) : null}
        </div>
      </section>

      <div className="container-pb py-10 sm:py-14">
        {report.available ? (
          <div className="space-y-8">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="card">
                <div className="eyebrow text-nero/60">Incassato</div>
                <div className="mt-2 break-words font-display text-3xl font-bold leading-none text-nero sm:text-4xl">
                  {euro(report.incomeCents)}
                </div>
                <div className="mt-2 text-xs text-nero/60">Prima nota · {report.year}</div>
              </div>
              <div className="card">
                <div className="eyebrow text-nero/60">Spese</div>
                <div className="mt-2 break-words font-display text-3xl font-bold leading-none text-nero sm:text-4xl">
                  {euro(report.expenseCents)}
                </div>
                <div className="mt-2 text-xs text-nero/60">Spese registrate · {report.year}</div>
              </div>
              <div className="card">
                <div className="eyebrow text-nero/60">Saldo</div>
                <div className={`mt-2 break-words font-display text-3xl font-bold leading-none sm:text-4xl ${balanceTone}`}>
                  {euro(report.balanceCents)}
                </div>
                <div className="mt-2 text-xs text-nero/60">Incassi meno spese</div>
              </div>
            </div>

            <section className="card">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="panel-title">Spese per categoria · {report.year}</h2>
              </div>
              {report.categories.length ? (
                <div className="space-y-3">
                  {report.categories.map((row) => (
                    <div key={row.category} className="rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-sm font-semibold text-nero">{row.label}</span>
                        <span className="whitespace-nowrap text-sm font-semibold text-nero">{euro(row.totalCents)}</span>
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <div className="summary-bar flex-1" aria-hidden="true">
                          <span style={{ width: `${Math.max(0, Math.min(100, row.percent))}%` }} />
                        </div>
                        <span className="w-10 shrink-0 text-right text-xs font-semibold text-nero/60">{row.percent}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-nero/65">Nessuna spesa registrata per il {report.year}.</p>
              )}
            </section>

            {report.note ? (
              <section className="rounded-2xl border border-nero/10 bg-paper/60 p-5 sm:p-6">
                <div className="eyebrow mb-2">Nota del club</div>
                <p className="whitespace-pre-line text-sm leading-relaxed text-nero/70">{report.note}</p>
              </section>
            ) : null}
          </div>
        ) : (
          <div className="card mx-auto max-w-xl text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-nero/[0.06] text-nero/65">
              <Icon name="chart" className="h-5 w-5" />
            </div>
            <h2 className="panel-title">{PUBLIC_BALANCE_UNAVAILABLE}</h2>
            <p className="mt-2 text-sm leading-relaxed text-nero/65">
              {report.enabled
                ? "Non ci sono ancora incassi o spese registrati da pubblicare."
                : "Il rendiconto pubblico non è attivo in questo momento."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

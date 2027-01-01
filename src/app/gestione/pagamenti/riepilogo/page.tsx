import Link from "next/link";
import { Icon, Notice, PageHeader, StatCard, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase";
import { euro, getErrorMessage, todayInRome } from "@/lib/utils";
import { exportUrl } from "@/lib/exports";
import { availablePaymentYears, buildPaymentSummary } from "@/lib/payment-summary";

export const dynamic = "force-dynamic";

export const metadata = { title: "Riepilogo incassi" };

export default async function PaymentsSummaryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  await requireStaffPage("payments.manage");
  const currentYear = todayInRome().slice(0, 4);
  const annoRaw = typeof sp.anno === "string" ? sp.anno.trim() : "";
  const requestedYear = /^\d{4}$/.test(annoRaw) ? annoRaw : "";
  let payments: any[] = [];
  let loadError = "";
  try {
    payments = await listAllDocs(COLLECTIONS.payments, [], null, 5000);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const years = availablePaymentYears(payments, currentYear, requestedYear);
  const year = requestedYear || currentYear;
  const summary = buildPaymentSummary({ payments, year });
  const filters = { anno: year };

  return (
    <div>
      <Link
        href="/gestione/pagamenti"
        className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
      >
        <Icon name="arrow" className="rotate-180" /> Pagamenti
      </Link>
      <PageHeader
        kicker="Incassi"
        title="Riepilogo incassi."
        intro="Totali per mese e per metodo di pagamento dell'anno scelto. La barra confronta ogni mese con quello con l'incasso più alto; CSV e XLSX esportano gli stessi dodici mesi."
        actions={
          <form method="get" className="flex items-end gap-2">
            <div>
              <label htmlFor="summary-year" className="label">Anno</label>
              <select id="summary-year" name="anno" defaultValue={year} className="select">
                {years.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
            </div>
            <SubmitButton variant="dark" className="btn-sm">Mostra</SubmitButton>
          </form>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Totale incassato" value={euro(summary.totalCents)} hint={`Anno ${summary.year}`} />
        <StatCard label="Numero di pagamenti" value={String(summary.paymentCount)} hint="Incassi registrati" />
        <StatCard label="Importo medio" value={euro(summary.averageCents)} hint="Media per pagamento" />
      </div>

      <section className="card mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Incassi per mese · {summary.year}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <a href={exportUrl("riepilogo", "csv", filters)} className="btn-outline btn-sm"><Icon name="download" /> CSV</a>
            <a href={exportUrl("riepilogo", "xlsx", filters)} className="btn-outline btn-sm"><Icon name="download" /> XLSX</a>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table-pb">
            <thead>
              <tr>
                <th>Mese</th>
                <th>Quota</th>
                <th>Vestiario</th>
                <th>Eventi</th>
                <th>Totale</th>
                <th>Andamento</th>
              </tr>
            </thead>
            <tbody>
              {summary.months.map((month) => (
                <tr key={month.month}>
                  <td className="font-semibold">{month.monthLabel}</td>
                  <td className="whitespace-nowrap">{euro(month.quotaCents)}</td>
                  <td className="whitespace-nowrap">{euro(month.clothingCents)}</td>
                  <td className="whitespace-nowrap">{euro(month.eventCents)}</td>
                  <td className="whitespace-nowrap font-semibold">{euro(month.totalCents)}</td>
                  <td>
                    <div className="summary-bar" aria-hidden="true">
                      <span style={{ width: `${month.barPercent}%` }} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card mt-8">
        <h2 className="panel-title mb-4">Incassi per metodo di pagamento</h2>
        {summary.methods.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Metodo</th>
                  <th>Pagamenti</th>
                  <th>Totale</th>
                </tr>
              </thead>
              <tbody>
                {summary.methods.map((method) => (
                  <tr key={method.method}>
                    <td className="font-semibold">{method.label}</td>
                    <td>{method.count}</td>
                    <td className="whitespace-nowrap font-semibold">{euro(method.totalCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-10 text-center text-sm text-nero/65">
            Nessun pagamento registrato nel {summary.year}.
          </div>
        )}
      </section>
    </div>
  );
}

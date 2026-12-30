import Link from "next/link";
import { Icon, Notice, PageHeader, StatCard } from "@/components/ui";
import { availableBalanceYears, buildAnnualBalance } from "@/lib/annual-balance";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase";
import { loadPrimaNota } from "@/lib/prima-nota-server";
import { exportUrl } from "@/lib/exports";
import { euro, getErrorMessage, todayInRome } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Bilancio" };

function signedEuro(cents: number): string {
  const value = Number(cents || 0);
  return `${value > 0 ? "+" : ""}${euro(value)}`;
}

function signedPercent(value: number | null): string {
  if (value === null) return "—";
  return `${value > 0 ? "+" : ""}${value}%`;
}

function balanceTone(cents: number): string {
  return Number(cents || 0) >= 0 ? "text-cyano-dark" : "text-danger";
}

export default async function AnnualBalancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  await requireStaffPage("payments.manage");
  const currentYear = todayInRome().slice(0, 4);
  const annoRaw = typeof sp.anno === "string" ? sp.anno.trim() : "";
  const requestedYear =
    /^\d{4}$/.test(annoRaw) && Number(annoRaw) >= 2000 && Number(annoRaw) <= 2100 ? annoRaw : "";
  let primaNotaRows: any[] = [];
  let expenses: any[] = [];
  let loadError = "";
  try {
    const [primaNotaResult, expenseRows] = await Promise.all([
      loadPrimaNota({}),
      listAllDocs(COLLECTIONS.expenses, [], null, 5000),
    ]);
    primaNotaRows = primaNotaResult?.primaNota?.rows || [];
    expenses = expenseRows || [];
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const years = availableBalanceYears(primaNotaRows, expenses, currentYear, requestedYear);
  const year = requestedYear || currentYear;
  const balance = buildAnnualBalance({ year, primaNotaRows, expenses });

  return (
    <div>
      <Link
        href="/gestione/pagamenti"
        className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
      >
        <Icon name="arrow" className="rotate-180" /> Pagamenti
      </Link>
      <PageHeader
        kicker="Incassi e spese"
        title="Bilancio."
        intro="Incassi dalla prima nota e spese registrate nell'anno scelto, mese per mese, con saldo, categorie di spesa e confronto con l'anno precedente."
        actions={
          <>
            <form method="get" className="flex items-end gap-2">
              <div>
                <label htmlFor="balance-year" className="label">Anno</label>
                <select id="balance-year" name="anno" defaultValue={year} className="select">
                  {years.map((item) => (
                    <option key={item} value={item}>{item}</option>
                  ))}
                </select>
              </div>
              <button type="submit" className="btn-dark btn-sm">Mostra</button>
            </form>
            <Link href={`/gestione/pagamenti/bilancio/stampa?anno=${balance.year}`} className="btn-outline btn-sm">
              <Icon name="download" /> Stampa bilancio
            </Link>
          </>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Incassato" value={euro(balance.incomeCents)} hint={`Prima nota · ${balance.year}`} />
        <StatCard label="Speso" value={euro(balance.expenseCents)} hint={`Spese registrate · ${balance.year}`} />
        <StatCard
          label="Saldo"
          value={<span className={balanceTone(balance.balanceCents)}>{euro(balance.balanceCents)}</span>}
          hint="Incassi meno spese"
        />
      </div>

      <section className="card mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Incassi e spese per mese · {balance.year}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <a href={exportUrl("bilancio", "csv", { anno: balance.year })} className="btn-outline btn-sm">
              <Icon name="download" /> CSV
            </a>
            <a href={exportUrl("bilancio", "xlsx", { anno: balance.year })} className="btn-outline btn-sm">
              <Icon name="download" /> XLSX
            </a>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table-pb">
            <thead>
              <tr>
                <th>Mese</th>
                <th>Incassi</th>
                <th>Spese</th>
                <th>Saldo</th>
                <th>Andamento</th>
              </tr>
            </thead>
            <tbody>
              {balance.months.map((month) => (
                <tr key={month.month}>
                  <td className="font-semibold">{month.monthLabel}</td>
                  <td className="whitespace-nowrap">{euro(month.incomeCents)}</td>
                  <td className="whitespace-nowrap">{euro(month.expenseCents)}</td>
                  <td className={`whitespace-nowrap font-semibold ${balanceTone(month.balanceCents)}`}>
                    {euro(month.balanceCents)}
                  </td>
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
        <h2 className="panel-title mb-4">Spese per categoria · {balance.year}</h2>
        {balance.expenseCategories.length ? (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {balance.expenseCategories.map((row) => (
              <div key={row.category} className="flex items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-3.5 py-2.5">
                <span className="text-sm font-semibold">{row.label}</span>
                <span className="text-right text-xs">
                  <span className="block font-semibold text-nero">{euro(row.totalCents)}</span>
                  <span className="text-nero/65">{row.count} mov.</span>
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-10 text-center text-sm text-nero/65">
            Nessuna spesa registrata nel {balance.year}.
          </div>
        )}
      </section>

      <section className="card mt-8">
        <h2 className="panel-title mb-4">Confronto con l&apos;anno precedente</h2>
        <div className="table-wrap">
          <table className="table-pb">
            <thead>
              <tr>
                <th>Voce</th>
                <th>{balance.previousYear}</th>
                <th>{balance.year}</th>
                <th>Variazione</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-semibold">Incassato</td>
                <td className="whitespace-nowrap">{euro(balance.previous.incomeCents)}</td>
                <td className="whitespace-nowrap">{euro(balance.incomeCents)}</td>
                <td className="whitespace-nowrap">
                  {signedEuro(balance.comparison.incomeDeltaCents)} · {signedPercent(balance.comparison.incomeDeltaPercent)}
                </td>
              </tr>
              <tr>
                <td className="font-semibold">Spese</td>
                <td className="whitespace-nowrap">{euro(balance.previous.expenseCents)}</td>
                <td className="whitespace-nowrap">{euro(balance.expenseCents)}</td>
                <td className="whitespace-nowrap">
                  {signedEuro(balance.comparison.expenseDeltaCents)} · {signedPercent(balance.comparison.expenseDeltaPercent)}
                </td>
              </tr>
              <tr>
                <td className="font-semibold">Saldo</td>
                <td className={`whitespace-nowrap ${balanceTone(balance.previous.balanceCents)}`}>
                  {euro(balance.previous.balanceCents)}
                </td>
                <td className={`whitespace-nowrap font-semibold ${balanceTone(balance.balanceCents)}`}>
                  {euro(balance.balanceCents)}
                </td>
                <td className="whitespace-nowrap">
                  {signedEuro(balance.comparison.balanceDeltaCents)} · {signedPercent(balance.comparison.balanceDeltaPercent)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

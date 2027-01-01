import Link from "next/link";
import { Icon, Notice, PageHeader, StatCard, SubmitButton } from "@/components/ui";
import { sendPublicBalanceReportAction } from "@/app/actions";
import { availableBalanceYears, buildAnnualBalance } from "@/lib/annual-balance";
import { buildAnnualBalanceComparison } from "@/lib/annual-balance-compare";
import { balancePeriodLabel, normalizeBalancePeriod } from "@/lib/annual-balance-period";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, getSetting, listAllDocs } from "@/lib/firebase";
import { PAYMENT_SUMMARY_MONTHS } from "@/lib/payment-summary";
import { loadPrimaNota } from "@/lib/prima-nota-server";
import { normalizePublicBalanceSettings } from "@/lib/public-balance";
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
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const okParam = typeof sp.ok === "string" ? sp.ok : "";
  const msg = typeof sp.msg === "string" ? sp.msg.slice(0, 240) : "";
  const currentYear = todayInRome().slice(0, 4);
  const annoRaw = typeof sp.anno === "string" ? sp.anno.trim() : "";
  const requestedYear =
    /^\d{4}$/.test(annoRaw) && Number(annoRaw) >= 2000 && Number(annoRaw) <= 2100 ? annoRaw : "";
  let primaNotaRows: any[] = [];
  let expenses: any[] = [];
  let siteSettings: any = {};
  let loadError = "";
  try {
    const [primaNotaResult, expenseRows, siteRow] = await Promise.all([
      loadPrimaNota({}),
      listAllDocs(COLLECTIONS.expenses, [], null, 5000),
      getSetting<any>("site", {}).catch(() => ({})),
    ]);
    primaNotaRows = primaNotaResult?.primaNota?.rows || [];
    expenses = expenseRows || [];
    siteSettings = siteRow || {};
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const publicBalance = normalizePublicBalanceSettings(siteSettings);
  const years = availableBalanceYears(primaNotaRows, expenses, currentYear, requestedYear);
  const year = requestedYear || currentYear;
  const dalRaw = typeof sp.dal === "string" ? sp.dal.trim() : "";
  const alRaw = typeof sp.al === "string" ? sp.al.trim() : "";
  const period = normalizeBalancePeriod(dalRaw, alRaw);
  const periodLabel = balancePeriodLabel(period.fromMonth, period.toMonth);
  const balance = buildAnnualBalance({
    year,
    primaNotaRows,
    expenses,
    fromMonth: period.fromMonth,
    toMonth: period.toMonth,
  });
  const confrontaRaw = typeof sp.confronta === "string" ? sp.confronta.trim() : "";
  const requestedCompareYear =
    /^\d{4}$/.test(confrontaRaw) && Number(confrontaRaw) >= 2000 && Number(confrontaRaw) <= 2100 ? confrontaRaw : "";
  const previousYear = String(Number(year) - 1);
  const compareYear =
    requestedCompareYear && requestedCompareYear !== year ? requestedCompareYear : previousYear;
  const comparison = buildAnnualBalanceComparison({
    year,
    compareYear,
    primaNotaRows,
    expenses,
    fromMonth: period.fromMonth,
    toMonth: period.toMonth,
  });
  const compareYears = Array.from(
    new Set([...years, previousYear, compareYear, comparison.compareYear].filter((item) => item && item !== comparison.year)),
  ).sort((a, b) => Number(b) - Number(a));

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
        intro="Incassi dalla prima nota e spese registrate nell'anno scelto, mese per mese, con saldo, categorie di spesa e confronto con un altro anno a scelta. I selettori Dal mese e Al mese limitano totali, categorie e variazioni al periodo scelto."
        actions={
          <>
            <form action={sendPublicBalanceReportAction}>
              <input type="hidden" name="anno" value={balance.year} />
              <SubmitButton variant="outline" className="btn-sm">
                <Icon name="send" /> Invia rendiconto ai soci
              </SubmitButton>
            </form>
            <form method="get" className="flex flex-wrap items-end gap-2">
              <div>
                <label htmlFor="balance-year" className="label">Anno</label>
                <select id="balance-year" name="anno" defaultValue={year} className="select">
                  {years.map((item) => (
                    <option key={item} value={item}>{item}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="balance-compare-year" className="label">Confronta con anno</label>
                <select id="balance-compare-year" name="confronta" defaultValue={comparison.compareYear} className="select">
                  {compareYears.map((item) => (
                    <option key={item} value={item}>{item}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="balance-from-month" className="label">Dal mese</label>
                <select id="balance-from-month" name="dal" defaultValue={period.fromMonth} className="select">
                  {PAYMENT_SUMMARY_MONTHS.map((label, index) => (
                    <option key={label} value={index + 1}>{label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="balance-to-month" className="label">Al mese</label>
                <select id="balance-to-month" name="al" defaultValue={period.toMonth} className="select">
                  {PAYMENT_SUMMARY_MONTHS.map((label, index) => (
                    <option key={label} value={index + 1}>{label}</option>
                  ))}
                </select>
              </div>
              <SubmitButton variant="dark" className="btn-sm">Mostra</SubmitButton>
            </form>
            <Link
              href={`/gestione/pagamenti/bilancio/stampa?anno=${balance.year}&dal=${period.fromMonth}&al=${period.toMonth}`}
              className="btn-outline btn-sm"
            >
              <Icon name="download" /> Stampa bilancio
            </Link>
            <Link
              href={`/gestione/pagamenti/bilancio/confronto/stampa?anno=${balance.year}&confronta=${comparison.compareYear}&dal=${period.fromMonth}&al=${period.toMonth}`}
              className="btn-outline btn-sm"
            >
              <Icon name="download" /> Stampa confronto
            </Link>
          </>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {!publicBalance.enabled ? (
        <Notice tone="warn" className="mb-6">
          Il rendiconto pubblico non è attivo: attivalo in{" "}
          <Link href="/gestione/impostazioni" className="font-semibold underline">
            Gestione → Impostazioni
          </Link>{" "}
          (Sito pubblico → Rendiconto pubblico) prima di inviarlo ai soci.
        </Notice>
      ) : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {okParam === "rendiconto" && msg ? <Notice tone="ok" className="mb-6">{msg}</Notice> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Incassato" value={euro(balance.incomeCents)} hint={`Prima nota · ${balance.year} · ${periodLabel}`} />
        <StatCard label="Speso" value={euro(balance.expenseCents)} hint={`Spese registrate · ${balance.year} · ${periodLabel}`} />
        <StatCard
          label="Saldo"
          value={<span className={balanceTone(balance.balanceCents)}>{euro(balance.balanceCents)}</span>}
          hint={`Incassi meno spese · ${periodLabel}`}
        />
      </div>

      <section className="card mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Incassi e spese per mese · {balance.year} · {periodLabel}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={exportUrl("bilancio", "csv", {
                anno: balance.year,
                dal: period.fromMonth,
                al: period.toMonth,
              })}
              className="btn-outline btn-sm"
            >
              <Icon name="download" /> CSV
            </a>
            <a
              href={exportUrl("bilancio", "xlsx", {
                anno: balance.year,
                dal: period.fromMonth,
                al: period.toMonth,
              })}
              className="btn-outline btn-sm"
            >
              <Icon name="download" /> XLSX
            </a>
            <a
              href={exportUrl("bilancio", "csv", {
                anno: balance.year,
                confronta: comparison.compareYear,
                dal: period.fromMonth,
                al: period.toMonth,
              })}
              className="btn-outline btn-sm"
            >
              <Icon name="download" /> CSV confronto
            </a>
            <a
              href={exportUrl("bilancio", "xlsx", {
                anno: balance.year,
                confronta: comparison.compareYear,
                dal: period.fromMonth,
                al: period.toMonth,
              })}
              className="btn-outline btn-sm"
            >
              <Icon name="download" /> XLSX confronto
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
        <h2 className="panel-title mb-4">Spese per categoria · {balance.year} · {periodLabel}</h2>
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
            Nessuna spesa registrata nel {balance.year} nel periodo {periodLabel}.
          </div>
        )}
      </section>

      <section className="card mt-8">
        <div className="mb-4">
          <h2 className="panel-title">Confronto {comparison.compareYear} e {comparison.year} · {periodLabel}</h2>
          <p className="mt-1 text-sm text-nero/65">
            Periodo {periodLabel} in entrambi gli anni. Differenze calcolate come {comparison.year} meno {comparison.compareYear}.
          </p>
        </div>
        <div className="table-wrap">
          <table className="table-pb">
            <thead>
              <tr>
                <th>Voce</th>
                <th>{comparison.compareYear}</th>
                <th>{comparison.year}</th>
                <th>Differenza €</th>
                <th>Differenza %</th>
              </tr>
            </thead>
            <tbody>
              {comparison.metrics.map((item) => (
                <tr key={item.key}>
                  <td className="font-semibold">{item.label}</td>
                  <td className={`whitespace-nowrap ${item.key === "balance" ? balanceTone(item.compareCents) : ""}`}>
                    {euro(item.compareCents)}
                  </td>
                  <td className={`whitespace-nowrap font-semibold ${item.key === "balance" ? balanceTone(item.selectedCents) : ""}`}>
                    {euro(item.selectedCents)}
                  </td>
                  <td className="whitespace-nowrap">{signedEuro(item.deltaCents)}</td>
                  <td className="whitespace-nowrap">{signedPercent(item.deltaPercent)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card mt-8">
        <h2 className="panel-title mb-4">Spese per categoria a confronto · {periodLabel}</h2>
        {comparison.categories.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Categoria</th>
                  <th>{comparison.compareYear}</th>
                  <th>{comparison.year}</th>
                  <th>Differenza €</th>
                  <th>Differenza %</th>
                </tr>
              </thead>
              <tbody>
                {comparison.categories.map((row) => (
                  <tr key={row.category}>
                    <td className="font-semibold">{row.label}</td>
                    <td className="whitespace-nowrap">{euro(row.compareCents)}</td>
                    <td className="whitespace-nowrap font-semibold">{euro(row.selectedCents)}</td>
                    <td className="whitespace-nowrap">{signedEuro(row.deltaCents)}</td>
                    <td className="whitespace-nowrap">{signedPercent(row.deltaPercent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-10 text-center text-sm text-nero/65">
            Nessuna spesa registrata nei due anni confrontati nel periodo {periodLabel}.
          </div>
        )}
      </section>

      <section className="card mt-8">
        <div className="mb-4">
          <h2 className="panel-title">Variazioni per mese</h2>
          <p className="mt-1 text-sm text-nero/65">
            Incassi, spese e saldo di {comparison.compareYear} e {comparison.year} nel periodo {periodLabel} con la
            differenza mese per mese ({comparison.year} meno {comparison.compareYear}).
          </p>
        </div>
        <div className="table-wrap">
          <table className="table-pb">
            <thead>
              <tr>
                <th>Mese</th>
                <th>Incassi {comparison.compareYear}</th>
                <th>Incassi {comparison.year}</th>
                <th>Δ Incassi</th>
                <th>Spese {comparison.compareYear}</th>
                <th>Spese {comparison.year}</th>
                <th>Δ Spese</th>
                <th>Saldo {comparison.compareYear}</th>
                <th>Saldo {comparison.year}</th>
                <th>Δ Saldo</th>
              </tr>
            </thead>
            <tbody>
              {comparison.months.map((month) => (
                <tr key={month.month}>
                  <td className="font-semibold">{month.monthLabel}</td>
                  <td className="whitespace-nowrap">{euro(month.compareIncomeCents)}</td>
                  <td className="whitespace-nowrap font-semibold">{euro(month.selectedIncomeCents)}</td>
                  <td className="whitespace-nowrap">{signedEuro(month.incomeDeltaCents)}</td>
                  <td className="whitespace-nowrap">{euro(month.compareExpenseCents)}</td>
                  <td className="whitespace-nowrap font-semibold">{euro(month.selectedExpenseCents)}</td>
                  <td className="whitespace-nowrap">{signedEuro(month.expenseDeltaCents)}</td>
                  <td className={`whitespace-nowrap ${balanceTone(month.compareBalanceCents)}`}>
                    {euro(month.compareBalanceCents)}
                  </td>
                  <td className={`whitespace-nowrap font-semibold ${balanceTone(month.selectedBalanceCents)}`}>
                    {euro(month.selectedBalanceCents)}
                  </td>
                  <td className={`whitespace-nowrap ${month.balanceDeltaCents ? balanceTone(month.balanceDeltaCents) : ""}`}>
                    {signedEuro(month.balanceDeltaCents)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

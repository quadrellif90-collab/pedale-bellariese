import Link from "next/link";
import { Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { PrintButton } from "@/components/client/PrintButton";
import { availableBalanceYears } from "@/lib/annual-balance";
import { buildAnnualBalanceComparison } from "@/lib/annual-balance-compare";
import { normalizeBalancePeriod } from "@/lib/annual-balance-period";
import { buildAnnualBalanceComparePrint } from "@/lib/annual-balance-compare-print";
import { requireStaffPage } from "@/lib/auth";
import { getSiteSettings } from "@/lib/content";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase";
import { loadPrimaNota } from "@/lib/prima-nota-server";
import { getErrorMessage, todayInRome } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Stampa confronto bilancio" };

export default async function AnnualBalanceComparePrintPage({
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
  const settings = await getSiteSettings();
  const years = availableBalanceYears(primaNotaRows, expenses, currentYear, requestedYear);
  const year = requestedYear || currentYear;
  const confrontaRaw = typeof sp.confronta === "string" ? sp.confronta.trim() : "";
  const requestedCompareYear =
    /^\d{4}$/.test(confrontaRaw) && Number(confrontaRaw) >= 2000 && Number(confrontaRaw) <= 2100 ? confrontaRaw : "";
  const previousYear = String(Number(year) - 1);
  const compareYear =
    requestedCompareYear && requestedCompareYear !== year ? requestedCompareYear : previousYear;
  const dalRaw = typeof sp.dal === "string" ? sp.dal.trim() : "";
  const alRaw = typeof sp.al === "string" ? sp.al.trim() : "";
  const period = normalizeBalancePeriod(dalRaw, alRaw);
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
  const sheet = buildAnnualBalanceComparePrint({
    comparison,
    clubName: settings.club_name || "Pedale Bellariese",
  });

  return (
    <div>
      <div className="no-print">
        <Link
          href={`/gestione/pagamenti/bilancio?anno=${comparison.year}&confronta=${comparison.compareYear}&dal=${period.fromMonth}&al=${period.toMonth}`}
          className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
        >
          <Icon name="arrow" className="rotate-180" /> Bilancio
        </Link>
        <PageHeader
          kicker="Stampa confronto"
          title="Confronto bilancio."
          intro="Foglio A4 verticale in bianco e nero, pronto da stampare o salvare in PDF dalla finestra di stampa del browser. Menu e pulsanti vengono nascosti in stampa."
          actions={
            <>
              <form method="get" className="flex flex-wrap items-end gap-2">
                <div>
                  <label htmlFor="balance-compare-print-year" className="label">Anno</label>
                  <select id="balance-compare-print-year" name="anno" defaultValue={comparison.year} className="select">
                    {years.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="balance-compare-print-compare-year" className="label">Confronta con anno</label>
                  <select
                    id="balance-compare-print-compare-year"
                    name="confronta"
                    defaultValue={comparison.compareYear}
                    className="select"
                  >
                    {compareYears.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                </div>
                <input type="hidden" name="dal" value={period.fromMonth} />
                <input type="hidden" name="al" value={period.toMonth} />
                <SubmitButton variant="dark" className="btn-sm">Mostra</SubmitButton>
              </form>
              <PrintButton className="btn-primary btn-sm">
                <Icon name="download" /> Stampa confronto
              </PrintButton>
            </>
          }
        />
        {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      </div>

      <article className="annual-balance-sheet" aria-label={sheet.title}>
        <header className="annual-balance-sheet-header">
          <div className="annual-balance-sheet-club">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/loghi/pb-pixel.svg" alt="" aria-hidden="true" className="annual-balance-sheet-logo" />
            <div>
              <div className="annual-balance-sheet-club-name">{sheet.clubName}</div>
              <div className="annual-balance-sheet-kicker">Confronto bilancio</div>
            </div>
          </div>
          <div className="annual-balance-sheet-year">
            <span>Anni a confronto</span>
            <strong>{sheet.compareYear} · {sheet.year}</strong>
          </div>
        </header>

        <h1 className="annual-balance-sheet-title">{sheet.title}</h1>

        <section className="annual-balance-sheet-section">
          <h2>Riepilogo affiancato</h2>
          <p className="annual-balance-sheet-hint">
            Differenze calcolate come {sheet.year} meno {sheet.compareYear}.
          </p>
          <table className="annual-balance-sheet-table">
            <thead>
              <tr>
                <th>Voce</th>
                <th className="annual-balance-sheet-num">Anno {sheet.compareYear}</th>
                <th className="annual-balance-sheet-num">Anno {sheet.year}</th>
                <th className="annual-balance-sheet-num">Differenza</th>
                <th className="annual-balance-sheet-num">Differenza %</th>
              </tr>
            </thead>
            <tbody>
              {sheet.summary.map((row) => (
                <tr key={row.item}>
                  <td><strong>{row.item}</strong></td>
                  <td className={`annual-balance-sheet-num ${row.negativeCompare ? "annual-balance-negative" : ""}`}>
                    {row.compare}
                  </td>
                  <td className={`annual-balance-sheet-num ${row.negativeSelected ? "annual-balance-negative" : ""}`}>
                    {row.selected}
                  </td>
                  <td className="annual-balance-sheet-num">{row.delta}</td>
                  <td className="annual-balance-sheet-num">{row.percent}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="annual-balance-sheet-section">
          <h2>Spese per categoria a confronto</h2>
          {sheet.categories.length ? (
            <table className="annual-balance-sheet-table">
              <thead>
                <tr>
                  <th>Categoria</th>
                  <th className="annual-balance-sheet-num">Anno {sheet.compareYear}</th>
                  <th className="annual-balance-sheet-num">Anno {sheet.year}</th>
                  <th className="annual-balance-sheet-num">Differenza</th>
                  <th className="annual-balance-sheet-num">Differenza %</th>
                </tr>
              </thead>
              <tbody>
                {sheet.categories.map((row) => (
                  <tr key={row.category}>
                    <td>{row.label}</td>
                    <td className="annual-balance-sheet-num">{row.compare}</td>
                    <td className="annual-balance-sheet-num">{row.selected}</td>
                    <td className="annual-balance-sheet-num">{row.delta}</td>
                    <td className="annual-balance-sheet-num">{row.percent}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="annual-balance-sheet-empty">Nessuna spesa registrata nei due anni confrontati.</p>
          )}
        </section>

        <section className="annual-balance-sheet-section">
          <h2>Variazioni per mese</h2>
          <table className="annual-balance-sheet-table annual-balance-compare-table">
            <thead>
              <tr>
                <th>Mese</th>
                <th className="annual-balance-sheet-num">Incassi {sheet.compareYear}</th>
                <th className="annual-balance-sheet-num">Incassi {sheet.year}</th>
                <th className="annual-balance-sheet-num">Δ incassi</th>
                <th className="annual-balance-sheet-num">Spese {sheet.compareYear}</th>
                <th className="annual-balance-sheet-num">Spese {sheet.year}</th>
                <th className="annual-balance-sheet-num">Δ spese</th>
                <th className="annual-balance-sheet-num">Saldo {sheet.compareYear}</th>
                <th className="annual-balance-sheet-num">Saldo {sheet.year}</th>
                <th className="annual-balance-sheet-num">Δ saldo</th>
              </tr>
            </thead>
            <tbody>
              {sheet.months.map((row) => (
                <tr key={row.month}>
                  <td>{row.month}</td>
                  <td className="annual-balance-sheet-num">{row.compareIncome}</td>
                  <td className="annual-balance-sheet-num">{row.selectedIncome}</td>
                  <td className="annual-balance-sheet-num">{row.incomeDelta}</td>
                  <td className="annual-balance-sheet-num">{row.compareExpense}</td>
                  <td className="annual-balance-sheet-num">{row.selectedExpense}</td>
                  <td className="annual-balance-sheet-num">{row.expenseDelta}</td>
                  <td className={`annual-balance-sheet-num ${row.negativeCompareBalance ? "annual-balance-negative" : ""}`}>
                    {row.compareBalance}
                  </td>
                  <td className={`annual-balance-sheet-num ${row.negativeSelectedBalance ? "annual-balance-negative" : ""}`}>
                    {row.selectedBalance}
                  </td>
                  <td className="annual-balance-sheet-num">{row.balanceDelta}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <p className="annual-balance-sheet-note">{sheet.note}</p>
      </article>
    </div>
  );
}

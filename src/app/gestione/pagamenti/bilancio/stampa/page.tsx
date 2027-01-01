import Link from "next/link";
import { Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { PrintButton } from "@/components/client/PrintButton";
import { availableBalanceYears, buildAnnualBalance } from "@/lib/annual-balance";
import { normalizeBalancePeriod } from "@/lib/annual-balance-period";
import { buildAnnualBalancePrint } from "@/lib/annual-balance-print";
import { requireStaffPage } from "@/lib/auth";
import { getSiteSettings } from "@/lib/content";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase";
import { loadPrimaNota } from "@/lib/prima-nota-server";
import { getErrorMessage, todayInRome } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Stampa bilancio" };

export default async function AnnualBalancePrintPage({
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
  const dalRaw = typeof sp.dal === "string" ? sp.dal.trim() : "";
  const alRaw = typeof sp.al === "string" ? sp.al.trim() : "";
  const period = normalizeBalancePeriod(dalRaw, alRaw);
  const balance = buildAnnualBalance({
    year,
    primaNotaRows,
    expenses,
    fromMonth: period.fromMonth,
    toMonth: period.toMonth,
  });
  const sheet = buildAnnualBalancePrint({
    balance,
    clubName: settings.club_name || "Pedale Bellariese",
  });

  return (
    <div>
      <div className="no-print">
        <Link
          href={`/gestione/pagamenti/bilancio?anno=${balance.year}&dal=${period.fromMonth}&al=${period.toMonth}`}
          className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
        >
          <Icon name="arrow" className="rotate-180" /> Bilancio
        </Link>
        <PageHeader
          kicker="Stampa bilancio"
          title="Bilancio incassi e spese."
          intro="Foglio A4 verticale in bianco e nero, pronto da stampare o salvare in PDF dalla finestra di stampa del browser. Menu e pulsanti vengono nascosti in stampa."
          actions={
            <>
              <form method="get" className="flex items-end gap-2">
                <div>
                  <label htmlFor="balance-print-year" className="label">Anno</label>
                  <select id="balance-print-year" name="anno" defaultValue={balance.year} className="select">
                    {years.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                </div>
                <input type="hidden" name="dal" value={period.fromMonth} />
                <input type="hidden" name="al" value={period.toMonth} />
                <SubmitButton variant="dark" className="btn-sm">Mostra</SubmitButton>
              </form>
              <PrintButton className="btn-primary btn-sm">
                <Icon name="download" /> Stampa bilancio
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
              <div className="annual-balance-sheet-kicker">Bilancio incassi e spese</div>
            </div>
          </div>
          <div className="annual-balance-sheet-year">
            <span>Anno</span>
            <strong>{sheet.year}</strong>
          </div>
        </header>

        <h1 className="annual-balance-sheet-title">{sheet.title}</h1>

        <div className="annual-balance-sheet-summary">
          <div className="annual-balance-sheet-summary-box">
            <span className="annual-balance-sheet-summary-label">Incassato</span>
            <strong className="annual-balance-sheet-summary-value">{sheet.income}</strong>
          </div>
          <div className="annual-balance-sheet-summary-box">
            <span className="annual-balance-sheet-summary-label">Speso</span>
            <strong className="annual-balance-sheet-summary-value">{sheet.expense}</strong>
          </div>
          <div className="annual-balance-sheet-summary-box">
            <span className="annual-balance-sheet-summary-label">Saldo</span>
            <strong
              className={`annual-balance-sheet-summary-value ${
                sheet.negativeBalance ? "annual-balance-negative" : ""
              }`}
            >
              {sheet.balance}
            </strong>
          </div>
        </div>

        <section className="annual-balance-sheet-section">
          <h2>Incassi e spese per mese · {sheet.year}</h2>
          <table className="annual-balance-sheet-table">
            <thead>
              <tr>
                <th>Mese</th>
                <th className="annual-balance-sheet-num">Incassi</th>
                <th className="annual-balance-sheet-num">Spese</th>
                <th className="annual-balance-sheet-num">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {sheet.months.map((row) => (
                <tr key={row.month}>
                  <td>{row.month}</td>
                  <td className="annual-balance-sheet-num">{row.income}</td>
                  <td className="annual-balance-sheet-num">{row.expense}</td>
                  <td
                    className={`annual-balance-sheet-num ${
                      row.negativeBalance ? "annual-balance-negative" : ""
                    }`}
                  >
                    {row.balance}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="annual-balance-sheet-section">
          <h2>Spese per categoria · {sheet.year}</h2>
          {sheet.categories.length ? (
            <table className="annual-balance-sheet-table">
              <thead>
                <tr>
                  <th>Categoria</th>
                  <th className="annual-balance-sheet-num">Movimenti</th>
                  <th className="annual-balance-sheet-num">Totale</th>
                </tr>
              </thead>
              <tbody>
                {sheet.categories.map((row) => (
                  <tr key={row.category}>
                    <td>{row.label}</td>
                    <td className="annual-balance-sheet-num">{row.count}</td>
                    <td className="annual-balance-sheet-num">{row.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="annual-balance-sheet-empty">Nessuna spesa registrata nel {sheet.year}.</p>
          )}
        </section>

        <section className="annual-balance-sheet-section">
          <h2>Confronto con l&apos;anno precedente</h2>
          <table className="annual-balance-sheet-table">
            <thead>
              <tr>
                <th>Voce</th>
                <th className="annual-balance-sheet-num">Anno {sheet.previousYear}</th>
                <th className="annual-balance-sheet-num">Anno {sheet.year}</th>
                <th className="annual-balance-sheet-num">Variazione</th>
                <th className="annual-balance-sheet-num">Variazione %</th>
              </tr>
            </thead>
            <tbody>
              {sheet.comparison.map((row) => (
                <tr key={row.item}>
                  <td><strong>{row.item}</strong></td>
                  <td className="annual-balance-sheet-num">{row.previous}</td>
                  <td className="annual-balance-sheet-num">{row.current}</td>
                  <td className="annual-balance-sheet-num">{row.delta}</td>
                  <td className="annual-balance-sheet-num">{row.percent}</td>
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

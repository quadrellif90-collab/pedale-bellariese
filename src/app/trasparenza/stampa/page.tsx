import Link from "next/link";
import { Icon } from "@/components/ui";
import { PrintButton } from "@/components/client/PrintButton";
import { getSiteSettings } from "@/lib/content";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase";
import { loadPrimaNota } from "@/lib/prima-nota-server";
import {
  PUBLIC_BALANCE_UNAVAILABLE,
  buildPublicBalanceReport,
  normalizePublicBalanceSettings,
} from "@/lib/public-balance";
import { buildPublicBalancePrint } from "@/lib/public-balance-print";
import { getErrorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Stampa rendiconto annuale" };

export default async function PublicBalancePrintPage({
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
  const sheet = buildPublicBalancePrint(report);
  const backHref = sheet.available && sheet.year ? `/trasparenza?anno=${encodeURIComponent(sheet.year)}` : "/trasparenza";

  return (
    <div className="min-h-dvh bg-white px-4 py-8 text-nero print:p-0">
      <div className="no-print mx-auto mb-6 flex max-w-[210mm] flex-wrap items-center justify-between gap-3">
        <Link
          href={backHref}
          className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
        >
          <Icon name="arrow" className="rotate-180" /> Torna a Rendiconto annuale
        </Link>
        {sheet.available ? (
          <PrintButton className="btn-primary btn-sm">
            <Icon name="download" /> Stampa rendiconto
          </PrintButton>
        ) : null}
      </div>

      {sheet.available ? (
        <article className="annual-balance-sheet" aria-label={sheet.title}>
          <header className="annual-balance-sheet-header">
            <div className="annual-balance-sheet-club">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/loghi/pb-pixel.svg" alt="" aria-hidden="true" className="annual-balance-sheet-logo" />
              <div>
                <div className="annual-balance-sheet-club-name">{sheet.clubName}</div>
                <div className="annual-balance-sheet-kicker">Rendiconto annuale</div>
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
              <span className="annual-balance-sheet-summary-label">Spese</span>
              <strong className="annual-balance-sheet-summary-value">{sheet.expense}</strong>
            </div>
            <div className="annual-balance-sheet-summary-box">
              <span className="annual-balance-sheet-summary-label">Saldo</span>
              <strong
                className={`annual-balance-sheet-summary-value ${sheet.negativeBalance ? "annual-balance-negative" : ""}`}
              >
                {sheet.balance}
              </strong>
            </div>
          </div>

          <section className="annual-balance-sheet-section">
            <h2>Spese per categoria · {sheet.year}</h2>
            {sheet.categories.length ? (
              <table className="annual-balance-sheet-table">
                <thead>
                  <tr>
                    <th>Categoria</th>
                    <th className="annual-balance-sheet-num">Importo</th>
                    <th className="annual-balance-sheet-num">Percentuale</th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.categories.map((row) => (
                    <tr key={row.category}>
                      <td>{row.label}</td>
                      <td className="annual-balance-sheet-num">{row.total}</td>
                      <td className="annual-balance-sheet-num">{row.percent}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="annual-balance-sheet-empty">Nessuna spesa registrata nel {sheet.year}.</p>
            )}
          </section>

          {sheet.note ? (
            <section className="annual-balance-sheet-section">
              <h2>Nota del club</h2>
              <p className="annual-balance-sheet-club-note">{sheet.note}</p>
            </section>
          ) : null}

          <p className="annual-balance-sheet-note">{sheet.disclaimer}</p>
        </article>
      ) : (
        <div className="card mx-auto max-w-xl text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-nero/[0.06] text-nero/65">
            <Icon name="chart" className="h-5 w-5" />
          </div>
          <h1 className="panel-title">{PUBLIC_BALANCE_UNAVAILABLE}</h1>
          <p className="mt-2 text-sm leading-relaxed text-nero/65">
            {report.enabled
              ? "Non ci sono ancora incassi o spese registrati da pubblicare."
              : "Il rendiconto pubblico non è attivo in questo momento."}
          </p>
        </div>
      )}
    </div>
  );
}

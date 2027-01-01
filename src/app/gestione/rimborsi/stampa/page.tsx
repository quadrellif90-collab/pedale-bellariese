import Link from "next/link";
import { Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { PrintButton } from "@/components/client/PrintButton";
import { requireStaffPage } from "@/lib/auth";
import { getSiteSettings } from "@/lib/content";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase";
import { buildReimbursementPrint } from "@/lib/reimbursement-print";
import {
  REIMBURSEMENT_STATUSES,
  availableReimbursementYears,
  normalizeReimbursementFilters,
} from "@/lib/reimbursements";
import { getErrorMessage, todayInRome } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Stampa distinta rimborsi" };

export default async function ReimbursementPrintPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  await requireStaffPage("payments.manage");
  const currentYear = todayInRome().slice(0, 4);
  const requestedYear = typeof sp.anno === "string" ? sp.anno : currentYear;
  const filters = normalizeReimbursementFilters({
    anno: requestedYear,
    stato: typeof sp.stato === "string" ? sp.stato : "",
  });
  let reimbursements: any[] = [];
  let loadError = "";
  try {
    const rows = await listAllDocs(COLLECTIONS.reimbursements, [], null, 5000);
    reimbursements = rows || [];
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const settings = await getSiteSettings();
  const years = availableReimbursementYears(reimbursements, currentYear, filters.year);
  const sheet = buildReimbursementPrint({
    reimbursements,
    filters,
    clubName: settings.club_name || "Pedale Bellariese",
  });
  const backParams = new URLSearchParams();
  backParams.set("anno", filters.year);
  if (filters.status) backParams.set("stato", filters.status);
  const backHref = `/gestione/rimborsi?${backParams.toString()}`;

  return (
    <div>
      <div className="no-print">
        <Link
          href={backHref}
          className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
        >
          <Icon name="arrow" className="rotate-180" /> Rimborsi
        </Link>
        <PageHeader
          kicker="Stampa distinta"
          title="Distinta rimborsi."
          intro="Foglio A4 verticale in bianco e nero con i rimborsi filtrati per anno e stato: totali da rimborsare, rimborsato e numero rimborsi, elenco con stato e importo e totale complessivo. Menu e pulsanti vengono nascosti in stampa."
          actions={
            <PrintButton className="btn-primary btn-sm">
              <Icon name="download" /> Stampa distinta
            </PrintButton>
          }
        />
        {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
        <form
          method="get"
          className="card-flat mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-[160px_190px_auto]"
        >
          <div>
            <label htmlFor="print-reimbursements-year" className="label">Anno</label>
            <select id="print-reimbursements-year" name="anno" defaultValue={filters.year} className="select">
              <option value="">Tutti gli anni</option>
              {years.map((year) => (
                <option key={year} value={year}>{year}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="print-reimbursements-status" className="label">Stato</label>
            <select id="print-reimbursements-status" name="stato" defaultValue={filters.status} className="select">
              <option value="">Tutti</option>
              {REIMBURSEMENT_STATUSES.map((status) => (
                <option key={status.value} value={status.value}>{status.label}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <SubmitButton variant="dark"><Icon name="search" /> Filtra</SubmitButton>
            <Link href="/gestione/rimborsi/stampa" className="btn-ghost">Azzera filtri</Link>
          </div>
        </form>
      </div>

      <article className="reimbursement-print-sheet" aria-label={sheet.title}>
        <header className="reimbursement-print-header">
          <div className="reimbursement-print-club">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/loghi/pb-pixel.svg" alt="" aria-hidden="true" className="reimbursement-print-logo" />
            <div>
              <div className="reimbursement-print-club-name">{sheet.clubName}</div>
              <div className="reimbursement-print-kicker">Distinta rimborsi</div>
            </div>
          </div>
          <div className="reimbursement-print-year">
            <span>Anno</span>
            <strong>{sheet.year || "Tutti"}</strong>
          </div>
        </header>

        <h1 className="reimbursement-print-title">{sheet.title}</h1>
        {sheet.filterLabels.length ? (
          <p className="reimbursement-print-filters">Filtri: {sheet.filterLabels.join(" · ")}</p>
        ) : null}

        <div className="reimbursement-print-summary">
          <div className="reimbursement-print-summary-box">
            <span className="reimbursement-print-summary-label">Da rimborsare</span>
            <strong className="reimbursement-print-summary-value">{sheet.toPay}</strong>
          </div>
          <div className="reimbursement-print-summary-box">
            <span className="reimbursement-print-summary-label">Rimborsato</span>
            <strong className="reimbursement-print-summary-value">{sheet.paid}</strong>
          </div>
          <div className="reimbursement-print-summary-box">
            <span className="reimbursement-print-summary-label">Numero rimborsi</span>
            <strong className="reimbursement-print-summary-value">{sheet.count}</strong>
          </div>
        </div>

        <section className="reimbursement-print-section">
          <h2>Rimborsi filtrati</h2>
          {sheet.rows.length ? (
            <table className="reimbursement-print-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Socio</th>
                  <th>Causale</th>
                  <th>Metodo</th>
                  <th>Stato</th>
                  <th className="reimbursement-print-num">Importo</th>
                </tr>
              </thead>
              <tbody>
                {sheet.rows.map((row, index) => (
                  <tr key={row.id || index}>
                    <td className="reimbursement-print-nowrap">{row.date}</td>
                    <td>{row.member}</td>
                    <td>{row.description}</td>
                    <td>{row.method}</td>
                    <td>{row.status}</td>
                    <td className="reimbursement-print-num">{row.amount}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="reimbursement-print-total-row">
                  <td colSpan={5}>Totale</td>
                  <td className="reimbursement-print-num">{sheet.total}</td>
                </tr>
              </tfoot>
            </table>
          ) : (
            <p className="reimbursement-print-empty">Nessun rimborso corrisponde ai filtri.</p>
          )}
        </section>

        <p className="reimbursement-print-note">{sheet.note}</p>
      </article>
    </div>
  );
}

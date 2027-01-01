import Link from "next/link";
import { Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { PrintButton } from "@/components/client/PrintButton";
import { requireStaffPage } from "@/lib/auth";
import { getSiteSettings } from "@/lib/content";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase";
import { buildCampaignPrint } from "@/lib/campaign-print";
import { CAMPAIGN_STATUSES, normalizeCampaignFilters } from "@/lib/campaign-filters";
import { getErrorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Stampa distinta comunicazioni" };

export default async function CampaignPrintPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  await requireStaffPage("communications.send");
  const filters = normalizeCampaignFilters({
    testo: typeof sp.testo === "string" ? sp.testo : "",
    stato: typeof sp.stato === "string" ? sp.stato : "",
    dal: typeof sp.dal === "string" ? sp.dal : "",
    al: typeof sp.al === "string" ? sp.al : "",
  });
  let messages: any[] = [];
  let loadError = "";
  try {
    const rows = await listAllDocs(COLLECTIONS.messages, [], null, 1000);
    messages = rows || [];
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const settings = await getSiteSettings();
  const sheet = buildCampaignPrint({
    messages,
    filters,
    clubName: settings.club_name || "Pedale Bellariese",
  });
  const backParams = new URLSearchParams();
  if (filters.status) backParams.set("stato", filters.status);
  if (filters.q) backParams.set("testo", filters.q);
  if (filters.from) backParams.set("dal", filters.from);
  if (filters.to) backParams.set("al", filters.to);
  const backHref = backParams.toString()
    ? `/gestione/comunicazioni?${backParams.toString()}`
    : "/gestione/comunicazioni";

  return (
    <div>
      <div className="no-print">
        <Link
          href={backHref}
          className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
        >
          <Icon name="arrow" className="rotate-180" /> Comunicazioni
        </Link>
        <PageHeader
          kicker="Stampa distinta"
          title="Distinta comunicazioni."
          intro="Foglio A4 verticale in bianco e nero con le comunicazioni filtrate per stato, testo e periodo: totale, inviate e programmate ed elenco con date, canali, stato e consegne. Menu e pulsanti vengono nascosti in stampa."
          actions={
            <PrintButton className="btn-primary btn-sm">
              <Icon name="download" /> Stampa distinta
            </PrintButton>
          }
        />
        {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
        <form
          method="get"
          className="card-flat mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_170px_150px_150px_auto]"
        >
          <div>
            <label htmlFor="print-campaigns-q" className="label">Cerca</label>
            <input
              id="print-campaigns-q"
              name="testo"
              defaultValue={filters.q}
              placeholder="Titolo o oggetto"
              className="input"
            />
          </div>
          <div>
            <label htmlFor="print-campaigns-status" className="label">Stato</label>
            <select id="print-campaigns-status" name="stato" defaultValue={filters.status} className="select">
              <option value="">Tutti</option>
              {CAMPAIGN_STATUSES.map((status) => (
                <option key={status.value} value={status.value}>{status.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="print-campaigns-dal" className="label">Dal</label>
            <input id="print-campaigns-dal" name="dal" type="date" defaultValue={filters.from} className="input" />
          </div>
          <div>
            <label htmlFor="print-campaigns-al" className="label">Al</label>
            <input id="print-campaigns-al" name="al" type="date" defaultValue={filters.to} className="input" />
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <SubmitButton variant="dark"><Icon name="search" /> Filtra</SubmitButton>
            <Link href="/gestione/comunicazioni/stampa" className="btn-ghost">Azzera filtri</Link>
          </div>
        </form>
      </div>

      <article className="campaign-print-sheet" aria-label={sheet.title}>
        <header className="campaign-print-header">
          <div className="campaign-print-club">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/loghi/pb-pixel.svg" alt="" aria-hidden="true" className="campaign-print-logo" />
            <div>
              <div className="campaign-print-club-name">{sheet.clubName}</div>
              <div className="campaign-print-kicker">Distinta comunicazioni</div>
            </div>
          </div>
        </header>

        <h1 className="campaign-print-title">{sheet.title}</h1>
        {sheet.filterLabels.length ? (
          <p className="campaign-print-filters">Filtri: {sheet.filterLabels.join(" · ")}</p>
        ) : null}

        <div className="campaign-print-summary">
          <div className="campaign-print-summary-box">
            <span className="campaign-print-summary-label">Comunicazioni</span>
            <strong className="campaign-print-summary-value">{sheet.total}</strong>
          </div>
          <div className="campaign-print-summary-box">
            <span className="campaign-print-summary-label">Inviate</span>
            <strong className="campaign-print-summary-value">{sheet.sent}</strong>
          </div>
          <div className="campaign-print-summary-box">
            <span className="campaign-print-summary-label">Programmate</span>
            <strong className="campaign-print-summary-value">{sheet.scheduled}</strong>
          </div>
        </div>

        <section className="campaign-print-section">
          <h2>Comunicazioni filtrate</h2>
          {sheet.rows.length ? (
            <table className="campaign-print-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Titolo</th>
                  <th>Oggetto</th>
                  <th>Tipo</th>
                  <th>Canali</th>
                  <th>Stato</th>
                  <th className="campaign-print-num">Inviate/Totali</th>
                </tr>
              </thead>
              <tbody>
                {sheet.rows.map((row, index) => (
                  <tr key={row.id || index}>
                    <td className="campaign-print-nowrap">{row.date}</td>
                    <td>{row.title}</td>
                    <td>{row.subject}</td>
                    <td>{row.category}</td>
                    <td>{row.channels}</td>
                    <td>{row.status}</td>
                    <td className="campaign-print-num">{row.deliveries}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="campaign-print-empty">Nessuna comunicazione corrisponde ai filtri.</p>
          )}
        </section>

        <p className="campaign-print-note">{sheet.note}</p>
      </article>
    </div>
  );
}

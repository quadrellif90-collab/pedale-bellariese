import Link from "next/link";
import { Icon, Notice, PageHeader, StatCard, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { exportUrl } from "@/lib/exports";
import { loadPrimaNota } from "@/lib/prima-nota-server";
import { normalizePrimaNotaFilters } from "@/lib/accounting-export";
import { euro, formatDate, getErrorMessage } from "@/lib/utils";
import { matches, param, sortRows } from "@/lib/list-filters";

export const dynamic = "force-dynamic";

export const metadata = { title: "Prima nota contabile" };

export default async function AccountingLedgerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  await requireStaffPage("payments.manage");
  const rawFilters = {
    stagione: typeof sp.stagione === "string" ? sp.stagione : "",
    dal: typeof sp.dal === "string" ? sp.dal : "",
    al: typeof sp.al === "string" ? sp.al : "",
  };
  const filters = normalizePrimaNotaFilters(rawFilters);
  const exportFilters = { stagione: filters.season, dal: filters.from, al: filters.to };
  let result: Awaited<ReturnType<typeof loadPrimaNota>> | null = null;
  let loadError = "";
  try {
    result = await loadPrimaNota(rawFilters);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const primaNota = result?.primaNota || null;
  const q=param(sp,"q"),conto=param(sp,"conto"),metodo=param(sp,"metodo"),sort=param(sp,"sort")||"data",dir=param(sp,"dir")||"desc";
  const visibleRows=primaNota?sortRows(primaNota.rows.filter(r=>matches(q,r.reason,r.subject,r.incomeTypeLabel,r.receiptNo)&&(!conto||r.accountLabel===conto)&&(!metodo||r.method===metodo)),sort,dir,(r,k)=>k==="importo"?r.grossCents:k==="socio"?r.subject:k==="conto"?r.accountLabel:r.date||"",["data","importo","socio","conto"],"data"):[];
  const seasonOptions = result?.seasonOptions || [];
  const filterSummary = [
    filters.season ? `stagione ${filters.season}` : "tutte le stagioni",
    filters.from || filters.to
      ? `periodo ${filters.from ? formatDate(filters.from) : "inizio"} – ${filters.to ? formatDate(filters.to) : "oggi"}`
      : "tutto il periodo",
  ].join(" · ");

  return (
    <div>
      <Link
        href="/gestione/pagamenti"
        className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
      >
        <Icon name="arrow" className="rotate-180" /> Pagamenti
      </Link>
      <PageHeader
        kicker="Contabilità"
        title="Prima nota contabile."
        intro="Export per il commercialista: una riga per incasso con tipo, causale, socio o ordine, conto, importo lordo e netto, metodo, numero ricevuta e riferimento Stripe. Filtra per stagione e periodo e scarica CSV o XLSX; il file include anche il riepilogo per conto."
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}

      <form method="get" className="card-flat grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <label className="label" htmlFor="pn-season">Stagione</label>
          <select id="pn-season" name="stagione" defaultValue={filters.season} className="select">
            <option value="">Tutte</option>
            {seasonOptions.map((year) => (
              <option key={year} value={year}>{year}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="pn-from">Dal</label>
          <input id="pn-from" name="dal" type="date" defaultValue={filters.from} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="pn-to">Al</label>
          <input id="pn-to" name="al" type="date" defaultValue={filters.to} className="input" />
        </div>
        <div><label className="label" htmlFor="pn-q">Cerca</label><input id="pn-q" name="q" defaultValue={q} className="input" placeholder="Causale, socio, ricevuta…"/></div>
        <div><label className="label" htmlFor="pn-conto">Conto</label><select id="pn-conto" name="conto" defaultValue={conto} className="select"><option value="">Tutti</option>{[...new Set((primaNota?.rows||[]).map(r=>r.accountLabel).filter(Boolean))].map(v=><option key={v} value={v}>{v}</option>)}</select></div>
        <div><label className="label" htmlFor="pn-metodo">Metodo</label><select id="pn-metodo" name="metodo" defaultValue={metodo} className="select"><option value="">Tutti</option>{[...new Set((primaNota?.rows||[]).map(r=>r.method).filter(Boolean))].map(v=><option key={v} value={v}>{v}</option>)}</select></div>
        <div><label className="label" htmlFor="pn-sort">Ordina per</label><select id="pn-sort" name="sort" defaultValue={sort} className="select"><option value="data">Data</option><option value="importo">Importo</option><option value="socio">Socio / ordine</option><option value="conto">Conto</option></select></div>
        <div><label className="label" htmlFor="pn-dir">Direzione</label><select id="pn-dir" name="dir" defaultValue={dir} className="select"><option value="asc">Crescente ↑</option><option value="desc">Decrescente ↓</option></select></div>
        <div className="flex flex-wrap items-end gap-2">
          <SubmitButton variant="dark"><Icon name="search" /> Filtra</SubmitButton>
          <Link href="/gestione/pagamenti/prima-nota" className="btn-ghost">Azzera filtri</Link>
        </div>
      </form>

      {primaNota ? (
        <>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Movimenti" value={String(primaNota.summary.count)} hint={filterSummary} />
            <StatCard label="Totale lordo" value={euro(primaNota.summary.totalGrossCents)} hint="Importi registrati" />
            <StatCard label="Totale netto" value={euro(primaNota.summary.totalNetCents)} hint="Al netto delle commissioni registrate" />
            <StatCard label="Conti movimentati" value={String(primaNota.summary.accounts.length)} hint="Cassa, Banca, POS, Stripe, Altro" />
          </div>

          <section className="card mt-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="kicker mb-1">Riepilogo</div>
                <h2 className="panel-title">Totali per conto</h2>
              </div>
              <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60">{primaNota.summary.accounts.length} conti</span>
            </div>
            {primaNota.summary.accounts.length ? (
              <div className="table-wrap">
                <table className="table-pb">
                  <thead>
                    <tr>
                      <th>Conto</th>
                      <th>Movimenti</th>
                      <th>Totale lordo</th>
                      <th>Totale netto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {primaNota.summary.accounts.map((account) => (
                      <tr key={account.account}>
                        <td className="font-semibold">{account.label}</td>
                        <td>{account.count}</td>
                        <td className="whitespace-nowrap font-semibold">{euro(account.grossCents)}</td>
                        <td className="whitespace-nowrap">{euro(account.netCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>Totale</td>
                      <td>{primaNota.summary.count}</td>
                      <td className="whitespace-nowrap">{euro(primaNota.summary.totalGrossCents)}</td>
                      <td className="whitespace-nowrap">{euro(primaNota.summary.totalNetCents)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              <p className="text-sm text-nero/65">Nessun movimento per i filtri selezionati.</p>
            )}
          </section>

          <section className="card mt-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="panel-title">Movimenti di prima nota</h2>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60">{visibleRows.length} di {primaNota.rows.length} movimenti</span>
                <a href={exportUrl("primanota", "csv", exportFilters)} className="btn-outline btn-sm"><Icon name="download" /> CSV</a>
                <a href={exportUrl("primanota", "xlsx", exportFilters)} className="btn-outline btn-sm"><Icon name="download" /> XLSX</a>
              </div>
            </div>
            {visibleRows.length ? (
              <div className="table-wrap">
                <table className="table-pb">
                  <thead>
                    <tr>
                      <th>Data</th>
                      <th>Stagione</th>
                      <th>Tipo incasso</th>
                      <th>Causale</th>
                      <th>Socio / ordine</th>
                      <th>Conto</th>
                      <th>Lordo</th>
                      <th>Netto</th>
                      <th>Metodo</th>
                      <th>Ricevuta</th>
                      <th>Riferimento Stripe</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.slice(0, 300).map((row) => (
                      <tr key={row.paymentId || `${row.date}-${row.receiptNo}-${row.subject}`}>
                        <td className="whitespace-nowrap">{row.dateLabel}</td>
                        <td>{row.season || "—"}</td>
                        <td>{row.incomeTypeLabel}</td>
                        <td>{row.reason}</td>
                        <td>{row.subject}</td>
                        <td>{row.accountLabel}</td>
                        <td className="whitespace-nowrap font-semibold">{euro(row.grossCents)}</td>
                        <td className="whitespace-nowrap">{euro(row.netCents)}</td>
                        <td>{row.method || "—"}</td>
                        <td>{row.receiptNo || "—"}</td>
                        <td className="max-w-[200px] break-all text-xs">{row.stripeReference || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {visibleRows.length > 300 ? (
                  <p className="mt-3 text-xs text-nero/65">Mostrati i primi 300 movimenti: CSV e XLSX contengono tutte le righe filtrate e il riepilogo per conto.</p>
                ) : null}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-10 text-center text-sm text-nero/65">
                Nessun movimento di prima nota per i filtri selezionati.
              </div>
            )}
          </section>

          <Notice tone="info" className="mt-6">
            Importo lordo = importo registrato sul pagamento; importo netto = al netto di eventuali commissioni registrate (se assenti coincide con il lordo).
            Il CSV contiene le sezioni «Prima nota» e «Riepilogo per conto»; l&apos;XLSX ha due fogli con le stesse righe. La stagione è ricavata dal tesseramento,
            dall&apos;ordine o dall&apos;evento collegato e, in mancanza, dall&apos;anno della data di incasso.
          </Notice>
        </>
      ) : null}
    </div>
  );
}

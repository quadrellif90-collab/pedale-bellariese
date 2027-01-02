import { Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/data";
import { exportUrl } from "@/lib/exports";
import { sortAuditEntries } from "@/lib/audit-export";
import { filterAuditEntries, hasAuditFilters, normalizeAuditFilters } from "@/lib/audit-filters";
import { formatDateTime, truncate } from "@/lib/utils";
import { matches, pageParam, paginate, param, sortRows } from "@/lib/list-filters";
import { Pagination } from "@/components/Pagination";
import { loadOrError } from "@/lib/load-or-error";

export const dynamic = "force-dynamic";

export const metadata = { title: "Registro attività" };

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  await requireStaffPage("audit.read");
  const filters = normalizeAuditFilters({
    dal: typeof sp.dal === "string" ? sp.dal : "",
    al: typeof sp.al === "string" ? sp.al : "",
    azione: typeof sp.azione === "string" ? sp.azione : "",
    operatore: typeof sp.operatore === "string" ? sp.operatore : "",
  });
  const rowsLoad = await loadOrError(() => listAllDocs(COLLECTIONS.auditLog, [], null, 1000), [] as any[]);
  const loadError = rowsLoad.error;
  const rows = sortAuditEntries(rowsLoad.data);
  const q=param(sp,"q"),sort=param(sp,"sort")||"data",dir=param(sp,"dir")||"desc";
  const filtered = sortRows(filterAuditEntries(rows, filters).filter(r=>matches(q,r.actorName,r.action,r.entityType,r.summary)),sort,dir,(r,k)=>k==="operatore"?r.actorName:k==="azione"?r.action:r.createdAt||"",["data","operatore","azione"],"data");
  const hasFilters = hasAuditFilters(filters);
  const page = paginate(filtered, pageParam(sp), 50);
  return (
    <div>
      <PageHeader
        kicker="Trasparenza"
        title="Registro attività."
        intro="Le operazioni sensibili del gestionale: accessi ai file, verifiche dei certificati, modifiche a ruoli, pagamenti, importazioni e comunicazioni."
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}

      <form method="get" className="card-flat mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <label className="label" htmlFor="audit-from">Dal</label>
          <input id="audit-from" name="dal" type="date" defaultValue={filters.from} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="audit-to">Al</label>
          <input id="audit-to" name="al" type="date" defaultValue={filters.to} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="audit-action">Azione</label>
          <input id="audit-action" name="azione" defaultValue={filters.action} className="input" placeholder="Es. documento.download" />
        </div>
        <div>
          <label className="label" htmlFor="audit-actor">Operatore</label>
          <input id="audit-actor" name="operatore" defaultValue={filters.actor} className="input" placeholder="Nome operatore" />
        </div>
        <div><label className="label" htmlFor="audit-q">Cerca</label><input id="audit-q" name="q" defaultValue={q} className="input" placeholder="Operatore, azione, dettaglio…"/></div>
        <div><label className="label" htmlFor="audit-sort">Ordina per</label><select id="audit-sort" name="sort" defaultValue={sort} className="select"><option value="data">Data</option><option value="operatore">Operatore</option><option value="azione">Azione</option></select></div>
        <div><label className="label" htmlFor="audit-dir">Direzione</label><select id="audit-dir" name="dir" defaultValue={dir} className="select"><option value="asc">Crescente ↑</option><option value="desc">Decrescente ↓</option></select></div>
        <div className="flex flex-wrap items-end gap-2">
          <SubmitButton variant="dark"><Icon name="search" /> Filtra</SubmitButton>
          <a href="/gestione/audit" className="btn-ghost">Azzera filtri</a>
        </div>
      </form>

      <div className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Attività registrate</h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60">{filtered.length} risultati</span>
            <a href={exportUrl("audit", "csv")} className="btn-outline btn-sm"><Icon name="download" /> CSV</a>
            <a href={exportUrl("audit", "xlsx")} className="btn-outline btn-sm"><Icon name="download" /> XLSX</a>
          </div>
        </div>
        {filtered.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Quando</th>
                  <th>Operatore</th>
                  <th>Azione</th>
                  <th>Oggetto</th>
                  <th>Dettaglio</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap text-xs text-nero/65">{formatDateTime(r.createdAt)}</td>
                    <td className="text-sm font-semibold">{r.actorName || "Sistema"}</td>
                    <td className="text-xs font-mono text-nero/65">{r.action || "—"}</td>
                    <td className="text-xs text-nero/65">{r.entityType || "—"}{r.entityId ? ` · ${truncate(r.entityId, 14)}` : ""}</td>
                    <td className="max-w-[420px] text-sm text-nero/70">{r.summary || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination basePath="/gestione/audit" params={sp} page={page} label="Pagine registro attività" />
          </div>
        ) : (
          <p className="text-sm text-nero/65">
            {hasFilters ? "Nessun evento corrisponde ai filtri." : "Nessuna attività registrata finora."}
          </p>
        )}
      </div>
    </div>
  );
}


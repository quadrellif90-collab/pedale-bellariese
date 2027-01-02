import Link from "next/link";
import { matches, param, sortRows } from "@/lib/list-filters";
import { Badge, Icon, Notice, PageHeader, StatCard, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import {
  deleteReimbursementAction,
  markReimbursementPaidAction,
  saveReimbursementAction,
} from "@/app/actions";
import { COLLECTIONS, listAllDocs, orderBy } from "@/lib/data";
import { exportUrl } from "@/lib/exports";
import { EXPENSE_PAYMENT_METHODS } from "@/lib/expenses";
import {
  REIMBURSEMENT_STATUSES,
  availableReimbursementYears,
  filterReimbursementsForList,
  hasReimbursementFilters,
  isReimbursementPaid,
  normalizeReimbursement,
  normalizeReimbursementFilters,
  reimbursementStatusLabel,
  summarizeReimbursements,
} from "@/lib/reimbursements";
import { euro, formatDate, fullName, getErrorMessage, todayInRome } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Rimborsi" };

export default async function AdminReimbursementsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  await requireStaffPage("payments.manage");
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const currentYear = todayInRome().slice(0, 4);
  const requestedYear = typeof sp.anno === "string" ? sp.anno : currentYear;
  const filters = normalizeReimbursementFilters({
    anno: requestedYear,
    stato: typeof sp.stato === "string" ? sp.stato : "",
  });
  let reimbursements: any[] = [];
  let members: any[] = [];
  let loadError = "";
  try {
    [reimbursements, members] = await Promise.all([
      listAllDocs(COLLECTIONS.reimbursements, [], null, 5000),
      listAllDocs(COLLECTIONS.members, [], orderBy("lastName", "asc"), 5000),
    ]);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const years = availableReimbursementYears(reimbursements, currentYear, filters.year);
  const q=param(sp,"q"),sort=param(sp,"sort")||"data",dir=param(sp,"dir")||"desc";
  const filtered = sortRows(filterReimbursementsForList(reimbursements, filters).filter(r=>matches(q,r.memberName,r.reason,r.description,r.notes,r.method)),sort,dir,(r,k)=>k==="importo"?Number(r.amountCents||0):k==="socio"?r.memberName:k==="stato"?r.status:r.date||r.createdAt||"",["data","importo","socio","stato"],"data");
  const summary = summarizeReimbursements(filtered);
  const hasFilters = hasReimbursementFilters(filters);
  const editingId = typeof sp.modifica === "string" ? sp.modifica.trim() : "";
  const editReimbursement = editingId
    ? reimbursements.find((reimbursement) => String(reimbursement.id) === editingId) || null
    : null;
  const editNormalized = editReimbursement ? normalizeReimbursement(editReimbursement) : null;
  const editMemberId = editNormalized?.memberId || "";
  const editMemberName = editNormalized?.memberName || "";
  const memberOptions = (members || [])
    .map((member) => ({ id: String(member.id || ""), name: fullName(member) }))
    .filter((member) => member.id && member.name && member.name !== "—")
    .sort((a, b) => a.name.localeCompare(b.name, "it"));
  const selectMembers =
    editMemberId && !memberOptions.some((member) => member.id === editMemberId)
      ? [...memberOptions, { id: editMemberId, name: editMemberName || "Socio" }]
      : memberOptions;
  const selectedMethod =
    editNormalized && (EXPENSE_PAYMENT_METHODS as readonly string[]).includes(editNormalized.method)
      ? editNormalized.method
      : "bonifico";

  const listHref = (extra: Record<string, string> = {}): string => {
    const params = new URLSearchParams();
    if (typeof sp.anno === "string" && sp.anno) params.set("anno", sp.anno);
    if (filters.status) params.set("stato", filters.status);
    for (const [key, value] of Object.entries(extra)) {
      if (value) params.set(key, value);
    }
    const query = params.toString();
    return query ? `/gestione/rimborsi?${query}` : "/gestione/rimborsi";
  };
  const printParams = new URLSearchParams();
  printParams.set("anno", filters.year);
  if (filters.status) printParams.set("stato", filters.status);
  const printHref = `/gestione/rimborsi/stampa?${printParams.toString()}`;

  return (
    <div>
      <PageHeader
        kicker="Uscite del club"
        title="Rimborsi."
        intro="Registro dei rimborsi spese ai soci con socio, causale, importo, metodo di pagamento, note e stato: filtra per anno e stato, controlla i totali da rimborsare e rimborsato e segna rimborsato un rimborso registrando il movimento collegato nelle spese."
        actions={
          <div className="flex flex-wrap items-end gap-2">
            <form method="get" className="flex flex-wrap items-end gap-2">
              <div className="w-[150px] max-w-full">
                <label htmlFor="reimbursements-year" className="label">Anno</label>
                <select id="reimbursements-year" name="anno" defaultValue={filters.year} className="select">
                  <option value="">Tutti gli anni</option>
                  {years.map((year) => (
                    <option key={year} value={year}>{year}</option>
                  ))}
                </select>
              </div>
              <div className="w-[170px] max-w-full">
                <label htmlFor="reimbursements-status" className="label">Stato</label>
                <select id="reimbursements-status" name="stato" defaultValue={filters.status} className="select">
                  <option value="">Tutti</option>
                  {REIMBURSEMENT_STATUSES.map((status) => (
                    <option key={status.value} value={status.value}>{status.label}</option>
                  ))}
                </select>
              </div>
              <div className="w-[190px] max-w-full"><label htmlFor="reimbursements-q" className="label">Cerca</label><input id="reimbursements-q" name="q" defaultValue={q} className="input" placeholder="Socio, causale…"/></div>
              <div className="w-[150px] max-w-full"><label htmlFor="reimbursements-sort" className="label">Ordina per</label><select id="reimbursements-sort" name="sort" defaultValue={sort} className="select"><option value="data">Data</option><option value="importo">Importo</option><option value="socio">Socio</option><option value="stato">Stato</option></select></div>
              <div className="w-[150px] max-w-full"><label htmlFor="reimbursements-dir" className="label">Direzione</label><select id="reimbursements-dir" name="dir" defaultValue={dir} className="select"><option value="asc">Crescente ↑</option><option value="desc">Decrescente ↓</option></select></div>
              <SubmitButton variant="dark" className="btn-sm"><Icon name="search" /> Filtra</SubmitButton>
              {hasFilters && (filters.status || typeof sp.anno === "string") ? (
                <Link href="/gestione/rimborsi" className="btn-ghost btn-sm">Azzera</Link>
              ) : null}
            </form>
            <Link href="/gestione/spese" className="btn-outline btn-sm">
              <Icon name="arrow" className="rotate-180" /> Spese
            </Link>
          </div>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">Errore nel caricamento dati: {loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok === "rimborso-creato" ? <Notice tone="ok" className="mb-6">Rimborso registrato.</Notice> : null}
      {ok === "rimborso-modificato" ? <Notice tone="ok" className="mb-6">Rimborso aggiornato.</Notice> : null}
      {ok === "rimborso-eliminato" ? <Notice tone="ok" className="mb-6">Rimborso eliminato.</Notice> : null}
      {ok === "rimborso-rimborsato" ? (
        <Notice tone="ok" className="mb-6">Rimborso segnato come rimborsato e spesa collegata registrata.</Notice>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Da rimborsare"
          value={euro(summary.toPayCents)}
          hint={`${summary.toPayCount} ${summary.toPayCount === 1 ? "rimborso" : "rimborsi"}`}
        />
        <StatCard
          label="Rimborsato"
          value={euro(summary.paidCents)}
          hint={`${summary.paidCount} ${summary.paidCount === 1 ? "rimborso" : "rimborsi"}`}
        />
        <StatCard
          label="Numero rimborsi"
          value={String(summary.count)}
          hint={filters.year ? `Anno ${filters.year}` : "Tutti gli anni"}
        />
      </div>

      <section id="nuovo-rimborso" className="card mt-8">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="kicker mb-1">{editReimbursement ? "Modifica rimborso" : "Nuovo rimborso"}</div>
            <h2 className="panel-title">{editReimbursement ? "Modifica rimborso" : "Nuovo rimborso"}</h2>
            <p className="mt-1 text-sm text-nero/65">
              {editReimbursement
                ? "Aggiorna i dati del rimborso selezionato e salva le modifiche."
                : "Registra un rimborso spese a un socio con data, causale, importo, metodo di pagamento e note."}
            </p>
          </div>
          {editReimbursement ? (
            <Link href={listHref()} className="btn-ghost btn-sm">Annulla modifica</Link>
          ) : null}
        </div>
        <form key={editReimbursement?.id || "nuovo-rimborso"} action={saveReimbursementAction} className="grid gap-4 sm:grid-cols-2">
          {editReimbursement ? <input type="hidden" name="reimbursement_id" value={editReimbursement.id} /> : null}
          <div>
            <label htmlFor="f-reimbursement-date" className="label">Data *</label>
            <input
              id="f-reimbursement-date"
              name="date"
              type="date"
              required
              defaultValue={editReimbursement?.date || todayInRome()}
              className="input"
            />
          </div>
          <div>
            <label htmlFor="f-reimbursement-member" className="label">Socio *</label>
            <select
              id="f-reimbursement-member"
              name="member_id"
              required
              defaultValue={editMemberId}
              className="select"
            >
              <option value="">Scegli un socio</option>
              {selectMembers.map((member) => (
                <option key={member.id} value={member.id}>{member.name}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="f-reimbursement-description" className="label">Causale *</label>
            <input
              id="f-reimbursement-description"
              name="description"
              required
              defaultValue={editNormalized?.description || ""}
              placeholder="Es. Trasferta gara, materiale, quota percorso…"
              className="input"
            />
          </div>
          <div>
            <label htmlFor="f-reimbursement-amount" className="label">Importo € *</label>
            <input
              id="f-reimbursement-amount"
              name="amount"
              inputMode="decimal"
              required
              defaultValue={
                editReimbursement
                  ? (Number(editReimbursement.amountCents || 0) / 100).toFixed(2).replace(".", ",")
                  : ""
              }
              placeholder="0,00"
              className="input"
            />
          </div>
          <div>
            <label htmlFor="f-reimbursement-method" className="label">Metodo di pagamento</label>
            <select
              id="f-reimbursement-method"
              name="method"
              defaultValue={selectedMethod}
              className="select"
            >
              {EXPENSE_PAYMENT_METHODS.map((method) => (
                <option key={method} value={method}>{method}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="f-reimbursement-notes" className="label">Note</label>
            <textarea
              id="f-reimbursement-notes"
              name="notes"
              rows={3}
              defaultValue={editNormalized?.notes || ""}
              placeholder="Note interne sul rimborso"
              className="textarea"
            />
          </div>
          <div className="flex items-end sm:col-span-2">
            <SubmitButton variant="primary">
              {editReimbursement ? "Salva modifiche" : "Registra rimborso"} <Icon name="check" />
            </SubmitButton>
          </div>
        </form>
      </section>

      <section className="card mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="panel-title">Rimborsi registrati</h2>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">{filtered.length} risultati</Badge>
            <Link href={printHref} className="btn-outline btn-sm">
              <Icon name="download" /> Stampa distinta
            </Link>
            <a
              href={exportUrl("rimborsi", "csv", { anno: filters.year, stato: filters.status })}
              className="btn-outline btn-sm"
            >
              <Icon name="download" /> CSV
            </a>
            <a
              href={exportUrl("rimborsi", "xlsx", { anno: filters.year, stato: filters.status })}
              className="btn-outline btn-sm"
            >
              <Icon name="download" /> XLSX
            </a>
          </div>
        </div>
        {filtered.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Socio</th>
                  <th>Causale</th>
                  <th>Importo</th>
                  <th>Metodo</th>
                  <th>Note</th>
                  <th>Stato</th>
                  <th>Azioni</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((reimbursement) => {
                  const paid = isReimbursementPaid(reimbursement);
                  return (
                    <tr key={reimbursement.id}>
                      <td className="whitespace-nowrap text-sm">
                        {reimbursement.date ? formatDate(reimbursement.date) : "—"}
                      </td>
                      <td className="min-w-[140px] font-semibold">{reimbursement.memberName || "—"}</td>
                      <td className="min-w-[160px]">{reimbursement.description || "—"}</td>
                      <td className="whitespace-nowrap font-semibold">{euro(reimbursement.amountCents)}</td>
                      <td className="text-sm capitalize">{reimbursement.method || "—"}</td>
                      <td className="max-w-[220px] text-sm whitespace-pre-line">{reimbursement.notes || "—"}</td>
                      <td className="whitespace-nowrap">
                        <Badge tone={paid ? "ok" : "warn"}>
                          {reimbursementStatusLabel(paid ? "rimborsato" : reimbursement.status)}
                        </Badge>
                        {paid && reimbursement.reimbursedAt ? (
                          <div className="mt-1 text-xs text-nero/60">{formatDate(reimbursement.reimbursedAt)}</div>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={listHref({ modifica: String(reimbursement.id) })} className="btn-outline btn-sm">
                            <Icon name="edit" /> Modifica
                          </Link>
                          <form action={deleteReimbursementAction} className="inline">
                            <input type="hidden" name="reimbursement_id" value={reimbursement.id} />
                            <SubmitButton variant="danger" className="btn-sm">
                              <Icon name="trash" /> Elimina
                            </SubmitButton>
                          </form>
                          {!paid ? (
                            <form action={markReimbursementPaidAction} className="inline">
                              <input type="hidden" name="reimbursement_id" value={reimbursement.id} />
                              <SubmitButton variant="primary" className="btn-sm">
                                <Icon name="check" /> Segna rimborsato
                              </SubmitButton>
                            </form>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-10 text-center text-sm text-nero/65">
            {hasFilters || reimbursements.length
              ? "Nessun rimborso corrisponde ai filtri."
              : "Nessun rimborso registrato. Usa il modulo «Nuovo rimborso» per inserire il primo."}
          </div>
        )}
      </section>
    </div>
  );
}

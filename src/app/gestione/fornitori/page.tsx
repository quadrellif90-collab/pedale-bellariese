import Link from "next/link";
import { matches, param, sortRows } from "@/lib/list-filters";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { deleteSupplierAction, saveSupplierAction } from "@/app/actions";
import { COLLECTIONS, listAllDocs } from "@/lib/data";
import { buildSupplierSummaries, filterSuppliersForList, hasSupplierFilters, normalizeSupplierFilters } from "@/lib/suppliers";
import { exportUrl } from "@/lib/exports";
import { euro, getErrorMessage } from "@/lib/utils";
import { SupplierImportForm } from "@/components/client/SupplierImportForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "Fornitori" };

export default async function SuppliersAdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  await requireStaffPage("payments.manage");
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const importCount = typeof sp.importate === "string" ? sp.importate.trim() : "";
  const importDuplicates = typeof sp.duplicati === "string" ? sp.duplicati.trim() : "";
  let supplierDocs: any[] = [];
  let expenses: any[] = [];
  let loadError = "";
  try {
    [supplierDocs, expenses] = await Promise.all([
      listAllDocs(COLLECTIONS.suppliers, [], null, 500),
      listAllDocs(COLLECTIONS.expenses, [], null, 5000),
    ]);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const filters = normalizeSupplierFilters({
    q: typeof sp.q === "string" ? sp.q : "",
    stato: typeof sp.stato === "string" ? sp.stato : "",
  });
  const allRows = buildSupplierSummaries(supplierDocs, expenses);
  const sort=param(sp,"sort")||"nome",dir=param(sp,"dir")||"asc";
  const rows = sortRows(filterSuppliersForList(allRows, filters),sort,dir,(r,k)=>k==="speso"?Number(r.spentCents||0):k==="referente"?r.contactName:r.name,["nome","speso","referente"],"nome");
  const hasFilters = hasSupplierFilters(filters);
  const editingId = typeof sp.modifica === "string" ? sp.modifica.trim() : "";
  const editSupplier = editingId ? allRows.find((row) => row.id === editingId) || null : null;
  const expensesHref = (name: string): string => {
    const params = new URLSearchParams();
    params.set("anno", "");
    params.set("fornitore", name);
    return `/gestione/spese?${params.toString()}`;
  };

  return (
    <div>
      <PageHeader
        kicker="Anagrafica del club"
        title="Fornitori."
        intro="Anagrafica dei fornitori del club con referente, contatti, P.IVA/CF, IBAN, note e stato attivo: cerca e filtra l'elenco, controlla il totale speso e apri le spese filtrate di ogni fornitore."
        actions={
          <>
            <Link href="/gestione/spese" className="btn-outline btn-sm">
              <Icon name="arrow" className="rotate-180" /> Spese
            </Link>
            <Link href="/gestione/fornitori#nuovo-fornitore" className="btn-primary btn-sm">
              <Icon name="plus" /> Nuovo fornitore
            </Link>
          </>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">Errore nel caricamento dati: {loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok === "fornitore-creato" ? <Notice tone="ok" className="mb-6">Fornitore registrato.</Notice> : null}
      {ok === "fornitore-modificato" ? <Notice tone="ok" className="mb-6">Fornitore aggiornato.</Notice> : null}
      {ok === "fornitore-eliminato" ? <Notice tone="ok" className="mb-6">Fornitore eliminato.</Notice> : null}
      {ok === "fornitori-importati" ? (
        <Notice tone="ok" className="mb-6">
          Fornitori importati{importCount ? `: ${importCount}` : ""}.
          {importDuplicates ? ` Possibili duplicati segnalati: ${importDuplicates}.` : ""}
        </Notice>
      ) : null}

      <section id="nuovo-fornitore" className="card">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="kicker mb-1">{editSupplier ? "Modifica fornitore" : "Nuovo fornitore"}</div>
            <h2 className="panel-title">{editSupplier ? "Modifica fornitore" : "Nuovo fornitore"}</h2>
            <p className="mt-1 text-sm text-nero/65">
              {editSupplier
                ? "Aggiorna i dati del fornitore selezionato e salva le modifiche."
                : "Registra un fornitore con ragione sociale, referente, contatti, P.IVA/CF, IBAN e note."}
            </p>
          </div>
          {editSupplier ? (
            <Link href="/gestione/fornitori" className="btn-ghost btn-sm">Annulla modifica</Link>
          ) : null}
        </div>
        <form key={editSupplier?.id || "nuovo-fornitore"} action={saveSupplierAction} className="grid gap-4 sm:grid-cols-2">
          {editSupplier ? <input type="hidden" name="supplier_id" value={editSupplier.id} /> : null}
          <div>
            <label htmlFor="f-supplier-name" className="label">Ragione sociale *</label>
            <input
              id="f-supplier-name"
              name="name"
              required
              defaultValue={editSupplier?.name || ""}
              placeholder="Es. Ciclismo Store"
              className="input"
            />
          </div>
          <div>
            <label htmlFor="f-supplier-contact" className="label">Referente</label>
            <input
              id="f-supplier-contact"
              name="contact_name"
              defaultValue={editSupplier?.contactName || ""}
              placeholder="Nome e cognome"
              className="input"
            />
          </div>
          <div>
            <label htmlFor="f-supplier-email" className="label">Email</label>
            <input
              id="f-supplier-email"
              name="email"
              type="email"
              defaultValue={editSupplier?.email || ""}
              placeholder="info@fornitore.it"
              className="input"
            />
          </div>
          <div>
            <label htmlFor="f-supplier-phone" className="label">Telefono</label>
            <input
              id="f-supplier-phone"
              name="phone"
              type="tel"
              defaultValue={editSupplier?.phone || ""}
              placeholder="333 1234567"
              className="input"
            />
          </div>
          <div>
            <label htmlFor="f-supplier-tax" className="label">P.IVA / Codice fiscale</label>
            <input
              id="f-supplier-tax"
              name="tax_id"
              defaultValue={editSupplier?.taxId || ""}
              placeholder="P.IVA o codice fiscale"
              className="input"
            />
          </div>
          <div>
            <label htmlFor="f-supplier-iban" className="label">IBAN</label>
            <input
              id="f-supplier-iban"
              name="iban"
              defaultValue={editSupplier?.iban || ""}
              placeholder="IT60 X054 2811 1010 0000 0123 456"
              className="input"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="f-supplier-notes" className="label">Note</label>
            <textarea
              id="f-supplier-notes"
              name="notes"
              rows={3}
              defaultValue={editSupplier?.notes || ""}
              placeholder="Note interne sul fornitore"
              className="textarea"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                name="active"
                defaultChecked={editSupplier ? editSupplier.active : true}
                className="h-4 w-4"
              />
              Fornitore attivo
            </label>
          </div>
          <div className="flex items-end sm:col-span-2">
            <SubmitButton variant="primary">
              {editSupplier ? "Salva modifiche" : "Salva fornitore"} <Icon name="check" />
            </SubmitButton>
          </div>
        </form>
      </section>

      <section id="importa-fornitori" className="card mt-8">
        <div className="mb-5">
          <div className="kicker mb-1">Importazione</div>
          <h2 className="panel-title">Importa fornitori</h2>
          <p className="mt-1 text-sm text-nero/65">
            Carica un file CSV o XLSX con colonne Ragione sociale, Referente, Email, Telefono, P.IVA/CF, IBAN, Note e
            Attivo (anche con intestazioni simili): l&apos;anteprima mostra righe valide, avvisi, scarti e possibili
            duplicati per ragione sociale o P.IVA/CF prima di creare i fornitori in anagrafica.
          </p>
        </div>
        <SupplierImportForm />
      </section>

      <form method="get" className="card-flat mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_160px_160px_150px_auto]">
        <div>
          <label htmlFor="suppliers-q" className="label">Cerca</label>
          <input
            id="suppliers-q"
            name="q"
            defaultValue={filters.query}
            placeholder="Ragione sociale, referente, email o P.IVA/CF…"
            className="input"
          />
        </div>
        <div>
          <label htmlFor="suppliers-status" className="label">Stato</label>
          <select id="suppliers-status" name="stato" defaultValue={filters.status} className="select">
            <option value="">Tutti</option>
            <option value="active">Attivi</option>
            <option value="inactive">Non attivi</option>
          </select>
        </div>
        <div><label className="label" htmlFor="suppliers-sort">Ordina per</label><select id="suppliers-sort" name="sort" defaultValue={sort} className="select"><option value="nome">Nome</option><option value="speso">Totale speso</option><option value="referente">Referente</option></select></div>
        <div><label className="label" htmlFor="suppliers-dir">Direzione</label><select id="suppliers-dir" name="dir" defaultValue={dir} className="select"><option value="asc">Crescente ↑</option><option value="desc">Decrescente ↓</option></select></div>
        <div className="flex flex-wrap items-end gap-2">
          <SubmitButton variant="dark"><Icon name="search" /> Filtra</SubmitButton>
          <Link href="/gestione/fornitori" className="btn-ghost">Azzera filtri</Link>
        </div>
      </form>

      <section className="card mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="panel-title">Fornitori registrati</h2>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">
              {hasFilters ? `${rows.length} di ${allRows.length} fornitori` : `${rows.length} fornitori`}
            </Badge>
            <a href={exportUrl("fornitori", "csv", { q: filters.query, stato: filters.status })} className="btn-outline btn-sm">
              <Icon name="download" /> CSV
            </a>
            <a href={exportUrl("fornitori", "xlsx", { q: filters.query, stato: filters.status })} className="btn-outline btn-sm">
              <Icon name="download" /> XLSX
            </a>
          </div>
        </div>
        {rows.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Fornitore</th>
                  <th>Referente</th>
                  <th>Contatti</th>
                  <th>P.IVA / CF</th>
                  <th>Totale speso</th>
                  <th>Azione</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id || row.key}>
                    <td className="min-w-[150px]">
                      <div className="font-semibold">{row.name}</div>
                      <div className="mt-1">
                        <Badge tone={row.active ? "ok" : "neutral"}>{row.active ? "Attivo" : "Non attivo"}</Badge>
                      </div>
                    </td>
                    <td className="text-sm">{row.contactName || "—"}</td>
                    <td className="text-sm">
                      {row.email || row.phone ? (
                        <div className="min-w-[150px] space-y-0.5">
                          {row.email ? <div className="break-all">{row.email}</div> : null}
                          {row.phone ? <div>{row.phone}</div> : null}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="text-sm">{row.taxId || "—"}</td>
                    <td className="whitespace-nowrap">
                      <Link
                        href={expensesHref(row.name)}
                        title={`Spese di ${row.name}`}
                        className="inline-flex items-center gap-1 font-semibold underline decoration-cyano underline-offset-4 hover:text-cyano-dark"
                      >
                        {euro(row.spentCents)} <Icon name="external" className="h-3.5 w-3.5" />
                      </Link>
                      <div className="text-xs text-nero/60">{row.expenseCount} mov.</div>
                    </td>
                    <td className="whitespace-nowrap">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={`/gestione/fornitori?modifica=${encodeURIComponent(row.id)}`} className="btn-outline btn-sm">
                          <Icon name="edit" /> Modifica
                        </Link>
                        <form action={deleteSupplierAction} className="inline">
                          <input type="hidden" name="supplier_id" value={row.id} />
                          <SubmitButton variant="danger" className="btn-sm">
                            <Icon name="trash" /> Elimina
                          </SubmitButton>
                        </form>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-10 text-center text-sm text-nero/65">
            {hasFilters || allRows.length
              ? "Nessun fornitore corrisponde ai filtri."
              : "Nessun fornitore registrato. Usa il modulo «Nuovo fornitore» per inserire il primo."}
          </div>
        )}
      </section>
    </div>
  );
}

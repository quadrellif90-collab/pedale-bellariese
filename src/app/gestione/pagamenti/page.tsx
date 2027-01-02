import Link from "next/link";
import { Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/data";
import { euro, formatDate, fullName, getErrorMessage, todayInRome } from "@/lib/utils";
import { exportUrl, filterPaymentsForList, paymentReasonLabel } from "@/lib/exports";
import { ListToolbar } from "@/components/ListToolbar";
import { param,sortRows } from "@/lib/list-filters";

export const dynamic = "force-dynamic";

export const metadata = { title: "Pagamenti" };

const TYPES = [
  { value: "membership", label: "Quota tesseramento" },
  { value: "clothing_order", label: "Ordine vestiario" },
  { value: "event_registration", label: "Iscrizione evento" },
];

const METHODS = ["bonifico", "contanti", "pos", "carta", "stripe", "altro"];

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  await requireStaffPage("payments.manage");
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const annoRaw = typeof sp.anno === "string" ? sp.anno.trim() : "";
  const anno = /^\d{4}$/.test(annoRaw) ? annoRaw : "";
  const tipo = typeof sp.tipo === "string" ? sp.tipo.trim() : "";
  const metodo = typeof sp.metodo === "string" ? sp.metodo.trim().toLowerCase() : ""; const sort=param(sp,"sort")||"data",dir=param(sp,"dir")||"desc";
  let payments: any[] = [];
  let members: any[] = [];
  let loadError = "";
  try {
    [payments, members] = await Promise.all([
      listAllDocs(COLLECTIONS.payments, [], null, 5000),
      listAllDocs(COLLECTIONS.members, [], null, 5000),
    ]);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const membersById: Record<string, any> = {};
  for (const member of members) if (member?.id) membersById[member.id] = member;
  const filtered = sortRows(filterPaymentsForList(payments,members,{q,anno,tipo,metodo}),sort,dir,(x:any,k:string)=>k==="importo"?x.amountCents||0:k==="nome"?fullName(membersById[x.memberId]||{}):k==="metodo"?x.method||"":x.paidOn||"",["data","importo","nome","metodo"],"data");
  const currentYear = todayInRome().slice(0, 4);
  const years = Array.from(
    new Set([
      currentYear,
      ...(anno ? [anno] : []),
      ...payments.map((payment) => String(payment.paidOn || "").slice(0, 4)).filter((year) => /^\d{4}$/.test(year)),
    ]),
  )
    .sort()
    .reverse();
  const filters = { q, anno, tipo, metodo };

  return (
    <div>
      <PageHeader
        kicker="Incassi"
        title="Pagamenti."
        intro="Quote, ordini di vestiario e iscrizioni incassati manualmente o con Stripe. Filtra l'elenco e scaricalo in CSV o XLSX con gli stessi filtri."
        actions={
          <>
            <Link href="/gestione/spese" className="btn-outline btn-sm">
              <Icon name="file" /> Spese
            </Link>
            <Link href="/gestione/pagamenti/prima-nota" className="btn-outline btn-sm">
              <Icon name="file" /> Prima nota
            </Link>
            <Link href="/gestione/pagamenti/certificazione-730" className="btn-outline btn-sm">
              <Icon name="file" /> Certificazione 730
            </Link>
            <Link href="/gestione/pagamenti/riepilogo" className="btn-outline btn-sm">
              <Icon name="chart" /> Riepilogo incassi
            </Link>
            <Link href="/gestione/pagamenti/bilancio" className="btn-outline btn-sm">
              <Icon name="chart" /> Bilancio
            </Link>
          </>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}

      <ListToolbar action="/gestione/pagamenti" q={q} placeholder="Socio, ricevuta, riferimento…" total={payments.length} shown={filtered.length} sort={sort} dir={dir} sortOptions={[{value:"data",label:"Data"},{value:"importo",label:"Importo"},{value:"nome",label:"Nome socio"},{value:"metodo",label:"Metodo"}]} fields={[{name:"anno",label:"Anno",value:anno,options:years.map(x=>({value:x,label:x}))},{name:"tipo",label:"Causale",value:tipo,options:TYPES},{name:"metodo",label:"Metodo",value:metodo,options:METHODS.map(x=>({value:x,label:x}))}]} />

      <div className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Elenco pagamenti</h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60">{filtered.length} pagamenti</span>
            <a href={exportUrl("pagamenti", "csv", filters)} className="btn-outline btn-sm"><Icon name="download" /> CSV</a>
            <a href={exportUrl("pagamenti", "xlsx", filters)} className="btn-outline btn-sm"><Icon name="download" /> XLSX</a>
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
                  <th>Numero ricevuta</th>
                  <th>Stampa</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, 300).map((payment) => {
                  const member = membersById[payment.memberId];
                  return (
                    <tr key={payment.id}>
                      <td className="whitespace-nowrap">{payment.paidOn ? formatDate(payment.paidOn) : "—"}</td>
                      <td>
                        {member ? (
                          <Link href={`/gestione/soci/${member.id}`} className="font-semibold hover:text-nero">{fullName(member)}</Link>
                        ) : (
                          <span className="text-nero/65">Socio non trovato</span>
                        )}
                        {member?.email ? <div className="text-xs text-nero/65">{member.email}</div> : null}
                      </td>
                      <td>{paymentReasonLabel(payment)}</td>
                      <td className="whitespace-nowrap font-semibold">{euro(payment.amountCents)}</td>
                      <td>{payment.method || "—"}</td>
                      <td>{payment.receiptNo || "—"}</td>
                      <td className="whitespace-nowrap">
                        <Link href={`/gestione/pagamenti/${payment.id}/ricevuta`} className="btn-outline btn-sm">
                          <Icon name="file" /> Ricevuta
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filtered.length > 300 ? (
              <p className="mt-3 text-xs text-nero/65">Mostrati i primi 300 pagamenti: l&apos;export CSV/XLSX contiene tutte le righe filtrate.</p>
            ) : null}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-10 text-center text-sm text-nero/65">
            {payments.length
              ? "Nessun pagamento trovato con questi filtri."
              : "Nessun pagamento registrato. Gli incassi si registrano da Tesseramenti, Vestiario e dalla scheda evento."}
          </div>
        )}
      </div>
    </div>
  );
}

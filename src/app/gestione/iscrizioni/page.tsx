import Link from "next/link";
import { Badge, Icon, Notice, PageHeader } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/data";
import { parseCustomFields } from "@/lib/event-custom-fields";
import { parseEnrollmentConsents } from "@/lib/enrollment-forms";
import { formatDateTime, getErrorMessage } from "@/lib/utils";
import { ListToolbar } from "@/components/ListToolbar";
import { matches, param, sortRows } from "@/lib/list-filters";


export const dynamic = "force-dynamic";

export const metadata = { title: "Iscrizioni" };

export default async function EnrollmentAdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  await requireStaffPage("members.write");
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  let forms: any[] = [];
  let submissions: any[] = [];
  let loadError = "";
  try {
    [forms, submissions] = await Promise.all([
      listAllDocs(COLLECTIONS.enrollmentForms, [], null, 500),
      listAllDocs(COLLECTIONS.enrollmentSubmissions, [], null, 1000),
    ]);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  forms.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")) || String(a.title || "").localeCompare(String(b.title || "")));
  submissions.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  const submissionsByForm: Record<string, number> = {};
  for (const row of submissions) submissionsByForm[row.formId] = (submissionsByForm[row.formId] || 0) + 1;
  const q=param(sp,"q"),stato=param(sp,"stato"),sort=param(sp,"sort")||"data",dir=param(sp,"dir")||"desc";
  const visibleForms=sortRows(forms.filter(f=>matches(q,f.title,f.slug,f.eventTitle)&&(!stato||(stato==="attivo"?f.active!==false:f.active===false))),sort,dir,(f,k)=>k==="titolo"?f.title:k==="richieste"?submissionsByForm[f.id]||0:f.createdAt||"",["data","titolo","richieste"],"data");
  const visibleSubmissions=sortRows(submissions.filter(r=>matches(q,r.memberName,r.email,r.formTitle,r.requestNumber)&&(!stato||r.status===stato)),sort,dir,(r,k)=>k==="titolo"?r.memberName:r.createdAt||"",["data","titolo","richieste"],"data");

  return (
    <div>
      <PageHeader
        kicker="Moduli pubblici"
        title="Iscrizioni."
        intro="Crea moduli di iscrizione pubblici con link condivisibile, consensi con versione, firma a mano e campi personalizzati. Ogni richiesta crea un socio in attesa nella coda di approvazione."
        actions={
          <>
            <Link href="/gestione/iscrizioni/nuova" className="btn-primary btn-sm"><Icon name="plus" /> Nuovo modulo</Link>
            <Link href="/gestione/soci?stato=in_attesa" className="btn-outline btn-sm"><Icon name="users" /> In attesa di approvazione</Link>
          </>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {ok === "eliminato" ? <Notice tone="ok" className="mb-6">Modulo eliminato.</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}

      <ListToolbar action="/gestione/iscrizioni" q={q} placeholder="Cerca modulo, socio, email…" fields={[{name:"stato",label:"Stato",value:stato,options:[{value:"attivo",label:"Modulo attivo"},{value:"chiuso",label:"Modulo chiuso"},{value:"in_attesa",label:"Richiesta in attesa"}]}]} sort={sort} dir={dir} sortOptions={[{value:"data",label:"Data"},{value:"titolo",label:"Titolo / nome"},{value:"richieste",label:"Richieste"}]} total={forms.length+submissions.length} shown={visibleForms.length+visibleSubmissions.length}/>
      <div className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Moduli di iscrizione</h2>
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60">{visibleForms.length} di {forms.length} moduli</span>
        </div>
        {visibleForms.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {visibleForms.map((form) => {
              const consents = parseEnrollmentConsents(form.consents);
              const customFields = parseCustomFields(form.customFields);
              const count = submissionsByForm[form.id] || 0;
              return (
                <div key={form.id} className="rounded-2xl border border-nero/10 bg-paper/60 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold">{form.title || "Modulo senza titolo"}</div>
                      <div className="mt-0.5 break-all text-xs text-nero/65">/iscrizione/{form.slug}</div>
                    </div>
                    <Badge tone={form.active === false ? "neutral" : "ok"}>{form.active === false ? "Chiuso" : "Attivo"}</Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold text-nero/65">
                    <span className="rounded-full bg-nero/5 px-2.5 py-1">Stagione {form.seasonYear || "—"}</span>
                    {form.eventTitle ? <span className="rounded-full bg-nero/5 px-2.5 py-1">Evento: {form.eventTitle}</span> : null}
                    <span className="rounded-full bg-nero/5 px-2.5 py-1">{consents.length} consensi</span>
                    <span className="rounded-full bg-nero/5 px-2.5 py-1">{customFields.length} campi</span>
                    <span className="rounded-full bg-nero/5 px-2.5 py-1">{count} richieste</span>
                  </div>
                  {form.description ? <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-nero/60">{form.description}</p> : null}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link href={`/gestione/iscrizioni/${form.id}`} className="btn-outline btn-sm">Modifica <Icon name="edit" /></Link>
                    <a href={`/iscrizione/${form.slug}`} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm">
                      <Icon name="external" /> Apri modulo
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-10 text-center text-sm text-nero/65">
            Nessun modulo di iscrizione. Crea il primo per condividere il link pubblico di iscrizione.
          </div>
        )}
      </div>

      <section className="card mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Richieste ricevute</h2>
          <Link href="/gestione/soci?stato=in_attesa" className="text-xs font-bold uppercase tracking-[0.1em] text-nero/65 hover:text-nero">
            Coda approvazioni
          </Link>
        </div>
        {visibleSubmissions.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Richiesta</th>
                  <th>Modulo</th>
                  <th>Socio</th>
                  <th>Ricevuta il</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visibleSubmissions.slice(0, 100).map((row) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap">
                      <div className="font-mono text-sm font-semibold">{row.requestNumber || "—"}</div>
                      <Badge tone={row.status === "in_attesa" ? "warn" : "neutral"}>{row.status || "in_attesa"}</Badge>
                    </td>
                    <td className="text-sm">{row.formTitle || row.formSlug || "—"}</td>
                    <td>
                      <div className="text-sm font-semibold">{row.memberName || "—"}</div>
                      <div className="text-xs text-nero/65">{row.email || "—"}</div>
                    </td>
                    <td className="whitespace-nowrap text-nero/60">{formatDateTime(row.createdAt)}</td>
                    <td className="whitespace-nowrap">
                      {row.memberId ? (
                        <Link href={`/gestione/soci/${row.memberId}`} className="btn-outline btn-sm">Scheda <Icon name="arrow" /></Link>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visibleSubmissions.length > 100 ? (
              <p className="mt-3 text-xs text-nero/65">Mostrate 100 richieste su {visibleSubmissions.length}.</p>
            ) : null}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-8 text-center text-sm text-nero/65">
            Nessuna richiesta ricevuta dai moduli pubblici.
          </div>
        )}
      </section>
    </div>
  );
}

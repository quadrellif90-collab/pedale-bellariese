import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/data";
import { certificateStatus } from "@/lib/domain";
import { reviewCertificateAction } from "@/app/actions";
import { formatDate, fullName, getErrorMessage } from "@/lib/utils";
import { ListToolbar } from "@/components/ListToolbar";
import { matches,param,sortRows } from "@/lib/list-filters";

export const dynamic = "force-dynamic";

export const metadata = { title: "Certificati" };

export default async function CertificatesAdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await requireStaffPage("certificates.verify");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : ""; const q=param(sp,"q"),stato=param(sp,"stato"),scadenza=param(sp,"scadenza"),file=param(sp,"file"),sort=param(sp,"sort")||"scadenza",dir=param(sp,"dir")||"asc";
  let certs: any[] = [];
  let members: any[] = [];
  let loadError = "";
  try {
    [certs, members] = await Promise.all([listAllDocs(COLLECTIONS.medicalCertificates, [], null, 5000), listAllDocs(COLLECTIONS.members, [], null, 5000)]);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const membersById: Record<string, any> = {};
  for (const m of members) membersById[m.id] = m;
  const filteredCerts=sortRows(certs.filter(c=>matches(q,fullName(membersById[c.memberId]||{}),membersById[c.memberId]?.email,c.certType,c.doctorName)&&(!stato||c.reviewStatus===stato)&&(!scadenza||certificateStatus(c).code===scadenza)&&(!file||(file==="si"?!!c.fileId:!c.fileId))),sort,dir,(c:any,k:string)=>k==="nome"?fullName(membersById[c.memberId]||{}):k==="caricato"?c.uploadedAt||"":k==="stato"?c.reviewStatus||"":c.expiresOn||"9999",["scadenza","nome","caricato","stato"],"scadenza");
  const pending = filteredCerts.filter((c) => c.reviewStatus === "in_attesa");
  const reviewed = filteredCerts.filter((c) => c.reviewStatus !== "in_attesa");
  const back = "/gestione/certificati";

  const renderCert = (c: any) => {
    const member = membersById[c.memberId];
    const st = certificateStatus(c);
    return (
      <article key={c.id} className={`card-flat ${c.reviewStatus === "in_attesa" ? "border-l-4 border-l-signal" : ""}`}>
        <div className="grid gap-5 lg:grid-cols-[1fr_auto]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={c.reviewStatus === "approvato" ? "ok" : c.reviewStatus === "rifiutato" ? "danger" : "warn"}>
                {c.reviewStatus === "approvato" ? "Approvato" : c.reviewStatus === "rifiutato" ? "Rifiutato" : "In attesa"}
              </Badge>
              <Badge tone={st.tone}>{st.label}</Badge>
              <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-nero/65">Caricato {formatDate(c.uploadedAt)}</span>
            </div>
            <h2 className="mt-2 font-display text-2xl font-bold uppercase leading-none tracking-tight">
              {member ? <Link href={`/gestione/soci/${member.id}`} className="hover:text-nero">{fullName(member)}</Link> : "Socio non trovato"}
            </h2>
            <div className="mt-2 text-sm text-nero/60">
              {member?.email || "—"} · <span className="capitalize">{c.certType || "certificato"}</span> · scadenza <strong>{formatDate(c.expiresOn)}</strong>
              {c.issuedOn ? ` · emesso ${formatDate(c.issuedOn)}` : ""}
            </div>
            {c.doctorName ? <div className="mt-1 text-xs text-nero/65">Medico: {c.doctorName}</div> : null}
            {c.rejectionReason ? <div className="mt-2 rounded-lg bg-cyano/5 px-3 py-2 text-xs font-semibold text-cyano-dark">Motivo rifiuto: {c.rejectionReason}</div> : null}
            {c.notes ? <div className="mt-2 text-xs text-nero/65">{c.notes}</div> : null}
          </div>
          <div className="flex flex-col gap-2 lg:min-w-[270px]">
            {c.fileId ? (
              <a href={`/api/documenti?tipo=certificato&id=${c.id}`} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm w-full"><Icon name="external" /> Apri certificato</a>
            ) : (
              <span className="rounded-full bg-nero/[0.05] px-3 py-2 text-center text-xs text-nero/65">Nessun file allegato</span>
            )}
            {c.reviewStatus === "in_attesa" ? (
              <>
                <form action={reviewCertificateAction}>
                  <input type="hidden" name="cert_id" value={c.id} />
                  <input type="hidden" name="decision" value="approve" />
                  <input type="hidden" name="back" value={back} />
                  <SubmitButton variant="primary" className="btn-sm w-full"><Icon name="check" /> Approva certificato</SubmitButton>
                </form>
                <form action={reviewCertificateAction} className="space-y-2 rounded-xl border border-cyano/20 bg-cyano/[0.03] p-3">
                  <input type="hidden" name="cert_id" value={c.id} />
                  <input type="hidden" name="decision" value="reject" />
                  <input type="hidden" name="back" value={back} />
                  <label htmlFor="f-rejection-reason" className="label">Motivo rifiuto</label>
                  <input id="f-rejection-reason" name="rejection_reason" required placeholder="Es. scaduto, illeggibile, tipo errato" className="input py-2 text-xs" />
                  <SubmitButton variant="danger" className="btn-sm w-full">Rifiuta</SubmitButton>
                </form>
              </>
            ) : (
              <div className="text-center text-[11px] uppercase tracking-[0.1em] text-nero/60">Verificato {formatDate(c.verifiedAt)}</div>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <div>
      <PageHeader
        kicker="Salute e sicurezza"
        title="Certificati medici."
        intro="Verifica i certificati caricati dai soci. L'approvazione aggiorna lo stato del socio e invia una notifica; ogni apertura del file viene registrata nel log attività."
        actions={<Badge tone={pending.length ? "danger" : "ok"}>{pending.length} in attesa</Badge>}
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok ? <Notice tone="ok" className="mb-6">Certificato {ok === "approvato" ? "approvato" : "rifiutato"}.</Notice> : null}

      <ListToolbar action="/gestione/certificati" q={q} placeholder="Socio, email, tipo, medico…" total={certs.length} shown={filteredCerts.length} sort={sort} dir={dir} sortOptions={[{value:"scadenza",label:"Scadenza"},{value:"nome",label:"Nome socio"},{value:"caricato",label:"Caricamento"},{value:"stato",label:"Stato verifica"}]} fields={[{name:"stato",label:"Verifica",value:stato,options:[{value:"in_attesa",label:"In attesa"},{value:"approvato",label:"Approvato"},{value:"rifiutato",label:"Rifiutato"}]},{name:"scadenza",label:"Scadenza",value:scadenza,options:[{value:"valido",label:"Valido"},{value:"in_scadenza",label:"In scadenza"},{value:"scaduto",label:"Scaduto"}]},{name:"file",label:"File",value:file,options:[{value:"si",label:"Con file"},{value:"no",label:"Senza file"}]}]} />
      <section className="mb-10">
        <h2 className="panel-title mb-4">In attesa di verifica</h2>
        {pending.length ? <div className="space-y-4">{pending.map(renderCert)}</div> : <div className="rounded-2xl border border-dashed border-cyano/30 bg-cyano/[0.05] px-6 py-8 text-center text-sm text-cyano-dark">Nessun certificato in attesa. Ottimo lavoro!</div>}
      </section>

      <section>
        <h2 className="panel-title mb-4">Storico verifiche</h2>
        {reviewed.length ? <div className="space-y-4">{reviewed.slice(0, 100).map(renderCert)}</div> : <p className="text-sm text-nero/65">Nessun certificato verificato finora.</p>}
      </section>
    </div>
  );
}


import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, StatCard, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/data";
import { myAcsiYear,myAcsiKpis,documentChecklist,memberBlocks,membershipYear } from "@/lib/myacsi-rules";
import { getSeasonSettings } from "@/lib/seasons-server";
import { formatDateTime } from "@/lib/utils";
import { certificateStatus, latestCertificateByMember } from "@/lib/domain";
import { fullName, todayInRome } from "@/lib/utils";
import { uploadMyAcsiDocumentAction, deleteMyAcsiDocumentFileAction } from "@/app/actions";
import { ListToolbar } from "@/components/ListToolbar";
import { matches,param,sortRows } from "@/lib/list-filters";

export const dynamic = "force-dynamic";
export const metadata = { title: "MyACSI" };

const LINKS = [
  { label: "MyACSI · Squadre e tesserati", href: "https://www.myacsiciclismo.it/index.php?mac=list_teams" },
  { label: "MyACSI · Lista tesserati", href: "https://www.myacsiciclismo.it/index.php?mac=list_license_team" },
  { label: "MyACSI · Area download / export", href: "https://www.myacsiciclismo.it/index.php?mac=area_download" },
];

export default async function MyAcsiPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const sp=await searchParams;
  await requireStaffPage("myacsi.manage");
  const [members, certs, memberships, docs] = await Promise.all([
    listAllDocs(COLLECTIONS.members, [], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.medicalCertificates, [], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.memberships, [], null, 5000).catch(() => []),
    listAllDocs((COLLECTIONS as any).memberDocuments || "member_documents", [], null, 5000).catch(() => []),
  ]);
  const today = todayInRome(); const season=await getSeasonSettings().catch(()=>({activeYear:Number(today.slice(0,4))})); const year=myAcsiYear(sp.anno,season); const kpi=myAcsiKpis(members as any[],memberships as any[],certs as any[],year,today); const checklist=documentChecklist(docs as any[],year);
  const latest = latestCertificateByMember(certs as any[]);
  const blocked=(members as any[]).map(m=>({m,blocks:memberBlocks(m,(memberships as any[]).find(x=>x.memberId===m.id&&membershipYear(x)===year),latest[m.id],today)})).filter(x=>x.blocks.length);
  const yearMemberships=(memberships as any[]).filter((m)=>membershipYear(m)===year);
  const yearMemberIds=new Set(yearMemberships.map((m)=>m.memberId));
  const active = (members as any[]).filter((m) => yearMemberIds.has(m.id));
  const membershipByMember=new Map(yearMemberships.map((m)=>[m.memberId,m]));
  const noCard = active.filter((m) => {const x=membershipByMember.get(m.id);return !x?.cardNumber && !x?.membershipNumber;});
  const certMissing = active.filter((m) => certificateStatus(latest[m.id] || null).tone !== "ok");
  const certExpiring = active.filter((m) => {
    const exp = String(latest[m.id]?.expiresOn || "");
    return exp >= today && exp <= new Date(Date.parse(today) + 30 * 86400000).toISOString().slice(0, 10);
  });
  const q=param(sp,"q"),tipoDoc=param(sp,"tipo"),fileDoc=param(sp,"file"),sort=param(sp,"sort")||"titolo",dir=param(sp,"dir")||"asc";
  const filteredDocs=sortRows((docs as any[]).filter((d:any)=>matches(q,d.title,d.fileName,d.docType,d.type)&&(!tipoDoc||(tipoDoc==="atleta"?!!d.memberId:!d.memberId))&&(!fileDoc||(fileDoc==="si"?!!d.fileId:!d.fileId))),sort,dir,(d:any,k:string)=>k==="stato"?d.status||"":d.title||d.fileName||"",["titolo","stato"],"titolo");
  const activeMemberships = yearMemberships.filter((m) => /ufficial|attiv|pubblic/i.test(String(m.status||"")) && !/ufficializzare/i.test(String(m.status||"")));
  const lastDataAt=[...yearMemberships,...(docs as any[])].map((x:any)=>String(x.updatedAt||x.importedAt||x.sourceUpdatedAt||x.uploadedAt||x.createdAt||"")).filter(Boolean).sort().at(-1)||"";

  return (
    <div>
      <PageHeader
        kicker="Incaricati MyACSI"
        title="MyACSI."
        intro="Lavoro parallelo controllato: su MyACSI si opera col proprio login, qui si sincronizza con export e anteprima approvata. Nessuna credenziale MyACSI salvata, nessuna modifica automatica sul loro sito."
      />
      {typeof sp.errore==="string"?<Notice tone="error" className="mb-6">{sp.errore}</Notice>:null}{typeof sp.ok==="string"?<Notice tone="ok" className="mb-6">Operazione completata.</Notice>:null}<Notice tone="warn" className="mb-6">
        Regole: su MyACSI non modificare/eliminare nulla senza approvazione del responsabile. I file export contengono dati sensibili: importali subito da Importa dati, verifica l'anteprima e cancella il file dal computer.
      </Notice>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={`Tesserati ${year}`} value={String(kpi.members)} hint={`${kpi.memberships} tesseramenti · ${members.length} schede totali`} />
        <StatCard label="Con numero tessera" value={String(kpi.withCard)} hint={`${kpi.withoutCard} senza numero nel ${year}`} />
        <StatCard label="Certificato non valido" value={String(certMissing.length)} hint="Mancante, scaduto o da verificare" />
        <StatCard label="Certificati in scadenza 30gg" value={String(certExpiring.length)} hint={`${activeMemberships.length} ufficializzati/attivi ${year}`} />
      </div>

      <section className="card mt-6"><h2 className="panel-title">Anno {year} · KPI e blocchi</h2><form className="mt-3 flex gap-2"><label className="text-sm">Anno globale <input name="anno" type="number" min="2000" max="2100" defaultValue={year} className="input w-28"/></label><button className="btn-primary btn-sm">Applica</button></form><p className="mt-3 text-sm text-nero/70">Tesseramenti {kpi.memberships} · soci {kpi.members} · con tessera {kpi.withCard} · ufficializzati/attivi {kpi.official} · bloccati {kpi.blocked} · certificati scaduti {kpi.expired} · mancanti {kpi.missingCert} · in scadenza 30gg {kpi.expiring}. Dati nel gestionale aggiornati: {lastDataAt?formatDateTime(lastDataAt):"data non registrata"}; nessuna sincronizzazione automatica da MyACSI. Blocco evento/rinnovo se tessera non ufficializzata, certificato scaduto/mancante, CF/consenso mancante o categoria da verificare.</p>{blocked.length?<ul className="mt-3 space-y-1 text-sm">{blocked.slice(0,50).map(x=><li key={x.m.id}><strong>{fullName(x.m)}</strong>: {x.blocks.join(", ")}</li>)}</ul>:<p className="mt-3 text-sm">Nessun blocco per anno {year}.</p>}</section>
      <section className="card mt-6"><h2 className="panel-title">Checklist documenti societari {year}</h2><ul className="mt-3 space-y-2 text-sm">{checklist.map(d=><li key={d.title} className="flex justify-between gap-3"><span>{d.title}</span><Badge tone={d.status==="archiviato"?"ok":"warn"}>{d.status}{d.version?` · v${d.version}`:""}</Badge></li>)}</ul><p className="mt-3 text-xs text-nero/60">Versioni: sostituzione PDF conserva audit; download solo incaricati myacsi.manage.</p></section>
      <section className="card mt-6"><h2 className="panel-title">Guida operativa MyACSI</h2><div className="mt-3 grid gap-3 text-sm text-nero/70 md:grid-cols-2"><p><strong>Squadre:</strong> dati/affiliazione, presidente/consiglio, documenti checklist/archivio, attività, stampe, rubrica. Solo lettura qui; modifiche MyACSI approvate una alla volta.</p><p><strong>Tesserati:</strong> filtri stato/categoria/certificato, export anteprima, rinnovo solo senza blocchi, CF univoco, categoria coerente età.</p><p><strong>Eventi:</strong> iscrizione bloccata se tessera non ufficializzata o certificato scaduto/mancante.</p><p><strong>Download/privacy:</strong> token/export sensibili, mai in chat/GitHub, import anteprima approvata da autorizzati, cancella file dopo import, audit ogni download/upload.</p></div></section>
<section className="card mt-8">
        <h2 className="panel-title">Apri MyACSI (login tuo)</h2>
        <div className="mt-4 flex flex-wrap gap-2">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} target="_blank" rel="noreferrer" className="btn-primary btn-sm">
              {l.label} <Icon name="arrow" />
            </a>
          ))}
          <Link href="/gestione/importa" className="btn-outline btn-sm">Importa export con anteprima</Link>
          <Link href="/gestione/certificati" className="btn-outline btn-sm">Certificati nel gestionale</Link>
          <Link href="/gestione/tesseramenti" className="btn-outline btn-sm">Tesseramenti nel gestionale</Link>
        </div>
        <ol className="mt-5 list-decimal space-y-2 pl-5 text-sm text-nero/70">
          <li>Su MyACSI: Squadre → Lista tesserati → <strong>Esporta tesserati</strong> (sola lettura).</li>
          <li>Qui: Importa dati → carica export → controlla anteprima differenze.</li>
          <li>Approva solo se conteggi e nomi tornano; poi cancella il file scaricato.</li>
          <li>Correzioni su MyACSI: solo incaricato, una alla volta, mai eliminazioni senza approvazione.</li>
        </ol>
      </section>

      <section className="card mt-6"><h2 className="panel-title">Documenti societari e atleta</h2><p className="mt-2 text-sm text-nero/65">Metadati collegati alle schede; i PDF privati si aprono solo con permesso e audit. Se manca il file, resta da caricare nel bucket privato. PDF massimo 30 MB.</p><div className="mt-4"><ListToolbar action="/gestione/myacsi" q={q} placeholder="Cerca documento…" total={(docs as any[]).length} shown={filteredDocs.length} sort={sort} dir={dir} sortOptions={[{value:"titolo",label:"Titolo"},{value:"stato",label:"Stato"}]} fields={[{name:"tipo",label:"Tipo",value:tipoDoc,options:[{value:"societario",label:"Societario"},{value:"atleta",label:"Atleta"}]},{name:"file",label:"File",value:fileDoc,options:[{value:"si",label:"Archiviato"},{value:"no",label:"Da caricare"}]}]} /></div><div className="mt-4 space-y-2">{filteredDocs.length?filteredDocs.slice(0,100).map(d=><div key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-4 py-3"><div><div className="text-sm font-semibold">{d.title||d.fileName||"Documento"}</div><div className="text-xs text-nero/65">{d.docType||d.type||"documento"}{d.memberId?" · scheda atleta":" · societario"}{d.status?` · ${d.status}`:""}</div></div><div className="flex flex-wrap items-center gap-2">{d.fileId?<a href={`/api/documenti?tipo=documento&id=${d.id}`} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm">Apri PDF</a>:<Badge tone="warn">File da caricare</Badge>}<form action={uploadMyAcsiDocumentAction} className="flex flex-wrap items-center gap-2"><input type="hidden" name="document_id" value={d.id}/><label className="sr-only" htmlFor={`doc-${d.id}`}>PDF {d.title||"documento"}</label><input id={`doc-${d.id}`} name="file" type="file" required accept=".pdf,application/pdf" className="input max-w-[220px] py-1 text-xs"/><SubmitButton variant="primary" className="btn-sm">{d.fileId?"Sostituisci":"Carica PDF"}</SubmitButton></form>{d.fileId?<details><summary className="cursor-pointer text-xs font-bold text-red-700">Elimina file</summary><form action={deleteMyAcsiDocumentFileAction} className="mt-2 flex gap-2"><input type="hidden" name="document_id" value={d.id}/><input name="confirm" required placeholder="ELIMINA" aria-label="Scrivi ELIMINA per confermare" className="input max-w-[110px] py-1 text-xs"/><SubmitButton variant="outline" className="btn-sm">Conferma</SubmitButton></form></details>:null}</div></div>):<p className="text-sm text-nero/65">Nessun metadato documento presente.</p>}</div></section>
      <section className="card mt-6">
        <h2 className="panel-title">Checklist da allineare</h2>
        <p className="mt-3 text-sm text-nero/65">
          Senza tessera: {noCard.slice(0, 30).map((m) => fullName(m)).join(", ") || "nessuno"}{noCard.length > 30 ? "…" : ""}
        </p>
        <p className="mt-3 text-sm text-nero/65">
          Certificato da sistemare: {certMissing.slice(0, 30).map((m) => fullName(m)).join(", ") || "nessuno"}{certMissing.length > 30 ? "…" : ""}
        </p>
        {certExpiring.length ? (
          <p className="mt-3 text-sm text-nero/65">
            In scadenza entro 30 giorni: {certExpiring.map((m) => `${fullName(m)} (${latest[m.id]?.expiresOn})`).join(", ")}
          </p>
        ) : null}
      </section>
    </div>
  );
}

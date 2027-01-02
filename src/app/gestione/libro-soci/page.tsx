import Link from "next/link";
import { Icon, Notice, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/client/PrintButton";
import { requireStaffPage } from "@/lib/auth";
import { getSiteSettings } from "@/lib/content";
import { COLLECTIONS, listAllDocs } from "@/lib/data";
import { exportUrl } from "@/lib/exports";
import { buildMembersBook } from "@/lib/members-book";
import { getActiveSeasonYear } from "@/lib/seasons-server";
import { getErrorMessage, todayInRome } from "@/lib/utils";
import { ListToolbar } from "@/components/ListToolbar";
import { matches, param, sortRows } from "@/lib/list-filters";


export const dynamic = "force-dynamic";

export const metadata = { title: "Libro soci" };

export default async function MembersBookPage({ searchParams }: { searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  const sp=await searchParams;
  await requireStaffPage("members.read");
  let members: any[] = [];
  let memberships: any[] = [];
  let loadError = "";
  try {
    [members, memberships] = await Promise.all([
      listAllDocs(COLLECTIONS.members, [], null, 5000),
      listAllDocs(COLLECTIONS.memberships, [], null, 5000),
    ]);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const [settings, seasonYear] = await Promise.all([getSiteSettings(), getActiveSeasonYear()]);
  const book = buildMembersBook({
    members,
    memberships,
    seasonYear,
    clubName: settings.club_name || "Pedale Bellariese",
    today: todayInRome(),
  });
  const filters = { stagione: book.seasonYear };
  const q=param(sp,"q"),stato=param(sp,"stato"),tipo=param(sp,"tipo"),sort=param(sp,"sort")||"numero",dir=param(sp,"dir")||"asc";
  const visibleRows=sortRows(book.rows.filter(r=>matches(q,r.name,r.memberType,r.statusLabel,r.family)&&(!stato||r.statusLabel===stato)&&(!tipo||r.memberType===tipo)),sort,dir,(r,k)=>k==="nome"?r.name:k==="ammissione"?r.joinedOnLabel:Number(r.number||0),["numero","nome","ammissione"],"numero");

  return (
    <div>
      <div className="no-print">
        <Link
          href="/gestione/soci"
          className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
        >
          <Icon name="arrow" className="rotate-180" /> Soci
        </Link>
        <PageHeader
          kicker="Libro soci"
          title="Libro dei soci."
          intro="Registro dei soci in ordine di numero tessera o codice socio, con data di ammissione, tipo socio, eventuale data di dimissione e stato. Foglio A4 verticale in bianco e nero, pronto da stampare o salvare in PDF."
          actions={
            <>
              <a href={exportUrl("librosoci", "csv", filters)} className="btn-outline btn-sm"><Icon name="download" /> CSV</a>
              <a href={exportUrl("librosoci", "xlsx", filters)} className="btn-outline btn-sm"><Icon name="download" /> XLSX</a>
              <PrintButton className="btn-primary btn-sm">
                <Icon name="download" /> Stampa libro soci
              </PrintButton>
            </>
          }
        />
        {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
        <ListToolbar action="/gestione/libro-soci" q={q} placeholder="Cerca socio…" fields={[{name:"stato",label:"Stato",value:stato,options:[...new Set(book.rows.map(r=>r.statusLabel).filter(Boolean))].map(v=>({value:v,label:v}))},{name:"tipo",label:"Tipo socio",value:tipo,options:[...new Set(book.rows.map(r=>r.memberType).filter(Boolean))].map(v=>({value:v,label:v}))}]} sort={sort} dir={dir} sortOptions={[{value:"numero",label:"Numero"},{value:"nome",label:"Nome"},{value:"ammissione",label:"Ammissione"}]} total={book.rows.length} shown={visibleRows.length}/>
      </div>

      <article className="members-book" aria-label={`Libro dei soci – stagione ${book.seasonYear}`}>
        <header className="members-book-header">
          <div className="members-book-club">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/loghi/pb-pixel.svg" alt="" aria-hidden="true" className="members-book-logo" />
            <div>
              <div className="members-book-club-name">{book.clubName}</div>
              <div className="members-book-kicker">Libro dei soci</div>
            </div>
          </div>
          <div className="members-book-season">
            <span>Stagione</span>
            <strong>{book.seasonYear}</strong>
          </div>
        </header>

        <h1 className="members-book-title">{book.title}</h1>

        {visibleRows.length ? (
          <div className="members-book-scroll">
            <table className="members-book-table">
              <thead>
                <tr>
                  <th className="members-book-col-number">N.</th>
                  <th>Cognome e nome</th>
                  <th>Codice fiscale</th>
                  <th>Nucleo familiare</th>
                  <th className="members-book-col-type">Tipo socio</th>
                  <th className="members-book-col-date">Ammesso il</th>
                  <th className="members-book-col-date">Dimesso il</th>
                  <th className="members-book-col-status">Stato</th>
                  <th className="members-book-col-sign">Firma/Note</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr key={row.memberId || row.number}>
                    <td className="members-book-col-number">{row.number || "—"}</td>
                    <td><strong>{row.name}</strong></td>
                    <td className="members-book-col-fiscal">{row.fiscalCode || "—"}</td>
                    <td className="members-book-col-family">{row.family || "—"}</td>
                    <td className="members-book-col-type">{row.memberType || "—"}</td>
                    <td className="members-book-col-date">{row.joinedOnLabel || "—"}</td>
                    <td className="members-book-col-date">{row.leftOnLabel}</td>
                    <td className="members-book-col-status">{row.statusLabel}</td>
                    <td className="members-book-col-sign">{row.signatureNote}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={9}>Totale soci mostrati: <strong>{visibleRows.length}</strong> su {book.total}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <p className="members-book-empty">Nessun socio registrato nel libro.</p>
        )}

        <p className="members-book-note">{book.note}</p>
      </article>
    </div>
  );
}

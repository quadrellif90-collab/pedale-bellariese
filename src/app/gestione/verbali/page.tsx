import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { hasPermission, requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/data";
import {
  MEETING_MINUTES_TYPES,
  availableMeetingMinutesYears,
  filterMeetingMinutesForList,
  hasMeetingMinutesFilters,
  meetingMinutesTypeLabel,
  normalizeMeetingMinutesFilters,
  normalizeMeetingMinutesType,
  sortMeetingMinutesForList,
} from "@/lib/meeting-minutes";
import { formatDate, getErrorMessage, todayInRome, truncate } from "@/lib/utils";
import { matches, param, sortRows } from "@/lib/list-filters";

export const dynamic = "force-dynamic";

export const metadata = { title: "Verbali" };

function excerpt(value: any): string {
  const clean = String(value ?? "").replace(/\s+/g, " ").trim();
  return clean ? truncate(clean, 90) : "—";
}

export default async function MeetingMinutesAdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const session = await requireStaffPage("members.read");
  const canWrite = hasPermission(session, "members.write");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const filters = normalizeMeetingMinutesFilters({
    tipo: typeof sp.tipo === "string" ? sp.tipo : "",
    anno: typeof sp.anno === "string" ? sp.anno : "",
  });
  let minutes: any[] = [];
  let loadError = "";
  try {
    minutes = await listAllDocs(COLLECTIONS.meetingMinutes, [], null, 1000);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const sorted = sortMeetingMinutesForList(minutes);
  const q=param(sp,"q"),sort=param(sp,"sort")||"data",dir=param(sp,"dir")||"desc";
  const filtered = sortRows(filterMeetingMinutesForList(sorted, filters).filter(m=>matches(q,m.title,m.place,m.participants,m.agenda,m.body)),sort,dir,(m,k)=>k==="titolo"?m.title:k==="luogo"?m.place:m.date||"",["data","titolo","luogo"],"data");
  const hasFilters = hasMeetingMinutesFilters(filters);
  const years = availableMeetingMinutesYears(minutes, todayInRome().slice(0, 4), filters.year);

  return (
    <div>
      <PageHeader
        kicker="Assemblea e consiglio"
        title="Verbali."
        intro="Archivio dei verbali delle assemblee dei soci e delle riunioni del consiglio direttivo: tipo, data, luogo, partecipanti, ordine del giorno e testo, pronti da stampare."
        actions={
          canWrite ? (
            <Link href="/gestione/verbali/nuova" className="btn-primary btn-sm">
              <Icon name="plus" /> Nuovo verbale
            </Link>
          ) : null
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}

      <form method="get" className="card-flat mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <div>
          <label htmlFor="verbali-type" className="label">Tipo di riunione</label>
          <select id="verbali-type" name="tipo" defaultValue={filters.type} className="select">
            <option value="">Tutti</option>
            {MEETING_MINUTES_TYPES.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="verbali-year" className="label">Anno</label>
          <select id="verbali-year" name="anno" defaultValue={filters.year} className="select">
            <option value="">Tutti gli anni</option>
            {years.map((year) => (
              <option key={year} value={year}>{year}</option>
            ))}
          </select>
        </div>
        <div><label className="label" htmlFor="verbali-q">Cerca</label><input id="verbali-q" name="q" defaultValue={q} className="input" placeholder="Titolo, luogo, partecipanti…"/></div>
        <div><label className="label" htmlFor="verbali-sort">Ordina per</label><select id="verbali-sort" name="sort" defaultValue={sort} className="select"><option value="data">Data</option><option value="titolo">Titolo</option><option value="luogo">Luogo</option></select></div>
        <div><label className="label" htmlFor="verbali-dir">Direzione</label><select id="verbali-dir" name="dir" defaultValue={dir} className="select"><option value="asc">Crescente ↑</option><option value="desc">Decrescente ↓</option></select></div>
        <div className="flex flex-wrap items-end gap-2">
          <SubmitButton variant="dark"><Icon name="search" /> Filtra</SubmitButton>
          <a href="/gestione/verbali" className="btn-ghost">Azzera filtri</a>
        </div>
      </form>

      <div className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Verbali archiviati</h2>
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60">{filtered.length} risultati</span>
        </div>
        {filtered.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Verbale</th>
                  <th>Data</th>
                  <th>Luogo</th>
                  <th>Partecipanti</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filtered.map((minute) => {
                  const type = normalizeMeetingMinutesType(minute.type ?? minute.tipo);
                  return (
                    <tr key={minute.id}>
                      <td>
                        <Link href={`/gestione/verbali/${minute.id}`} className="font-semibold hover:underline">
                          {minute.title || "Verbale"}
                        </Link>
                        <div className="mt-1">
                          <Badge tone={type === "assemblea" ? "info" : "neutral"}>{meetingMinutesTypeLabel(type)}</Badge>
                        </div>
                      </td>
                      <td className="whitespace-nowrap text-sm">{minute.date ? formatDate(minute.date) : "—"}</td>
                      <td className="text-sm">{minute.place || "—"}</td>
                      <td className="max-w-[260px] text-sm text-nero/70">{excerpt(minute.participants)}</td>
                      <td className="whitespace-nowrap">
                        <div className="flex flex-wrap gap-2">
                          <Link href={`/gestione/verbali/${minute.id}`} className="btn-outline btn-sm">
                            Apri <Icon name="arrow" />
                          </Link>
                          {canWrite ? (
                            <Link href={`/gestione/verbali/${minute.id}/modifica`} className="btn-ghost btn-sm">
                              <Icon name="edit" /> Modifica
                            </Link>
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
            {hasFilters
              ? "Nessun verbale corrisponde ai filtri."
              : "Nessun verbale archiviato. Registra il primo verbale di assemblea o consiglio direttivo."}
          </div>
        )}
      </div>
    </div>
  );
}

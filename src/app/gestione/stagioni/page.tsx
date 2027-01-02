import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, StatCard, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/data";
import { closeSeasonAction, openNewSeasonAction } from "@/app/actions";
import { getSeasonSettings } from "@/lib/seasons-server";
import {
  buildSeasonSummaries,
  membershipTypesForSeason,
  nextSeasonYear,
  seasonStatusLabel,
} from "@/lib/seasons";
import { seasonClosureSummary } from "@/lib/season-closure";
import { loadSeasonClosureSources, type SeasonClosureSources } from "@/lib/season-closure-server";
import { euro, formatDateTime, getErrorMessage, todayInRome } from "@/lib/utils";
import { ListToolbar } from "@/components/ListToolbar";
import { matches, param, sortRows } from "@/lib/list-filters";


export const dynamic = "force-dynamic";

export const metadata = { title: "Stagioni" };

export default async function SeasonsAdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await requireStaffPage("settings.manage");
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const msg = typeof sp.msg === "string" ? sp.msg.slice(0, 240) : "";
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const seasonSettings = await getSeasonSettings();
  let sources: SeasonClosureSources = {
    members: [],
    memberships: [],
    payments: [],
    events: [],
    clothingOrders: [],
    orderCampaigns: [],
    eventRegistrations: [],
  };
  let types: any[] = [];
  let loadError = "";
  try {
    const [loadedSources, typeRows] = await Promise.all([
      loadSeasonClosureSources(),
      listAllDocs(COLLECTIONS.membershipTypes, [], null, 500),
    ]);
    sources = loadedSources;
    types = typeRows;
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const activeYear = seasonSettings.activeYear;
  const activeHistory = seasonSettings.seasons.find((entry) => entry.year === activeYear);
  const activeClosed = Boolean(activeHistory?.closedAt);
  const savedClosure = activeHistory?.closureSummary || null;
  const closureSummary =
    activeClosed && savedClosure
      ? savedClosure
      : seasonClosureSummary({ ...sources, year: activeYear, today: todayInRome() });
  const summaries = buildSeasonSummaries({
    activeYear,
    history: seasonSettings.seasons,
    memberships: sources.memberships,
    events: sources.events,
    orders: sources.clothingOrders,
    campaigns: sources.orderCampaigns,
  });
  const nextYear = nextSeasonYear(activeYear);
  const activeTypes = membershipTypesForSeason(types, activeYear);
  const q=param(sp,"q"),stato=param(sp,"stato"),sort=param(sp,"sort")||"anno",dir=param(sp,"dir")||"desc";
  const visibleSummaries=sortRows(summaries.filter(s=>matches(q,s.year,seasonStatusLabel(s.status))&&(!stato||s.status===stato)),sort,dir,(s,k)=>k==="soci"?s.members:k==="tesseramenti"?s.memberships:k==="eventi"?s.events:k==="ordini"?s.orders:s.year,["anno","soci","tesseramenti","eventi","ordini"],"anno");

  return (
    <div>
      <PageHeader
        kicker="Stagioni e archivio"
        title="Stagioni."
        intro="La stagione attiva del club, lo storico con i conteggi di soci, tesseramenti, eventi e ordini e l'apertura della prossima stagione. Le stagioni passate restano consultabili in sola lettura."
        actions={
          <a href="#nuova-stagione" className="btn-primary btn-sm"><Icon name="plus" /> Apri nuova stagione</a>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">Errore nel caricamento dati: {loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok === "stagione" ? <Notice tone="ok" className="mb-6">{msg || "Stagione aperta."}</Notice> : null}
      {ok === "stagione-chiusa" ? <Notice tone="ok" className="mb-6">{msg || "Stagione chiusa e archiviata."}</Notice> : null}

      <section className="card-dark mb-8">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <div className="kicker mb-2 text-cyano">Stagione attiva</div>
            <h2 className="display text-4xl text-paper sm:text-5xl">Stagione attiva {activeYear}</h2>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-paper/70">
              È la stagione proposta come valore predefinito nelle pagine del gestionale: nuovi tesseramenti, moduli di iscrizione e campagne vestiario partono da qui.
              Le stagioni già chiuse restano nell&apos;archivio in sola lettura.
            </p>
            {activeClosed ? (
              <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-paper/55">
                <Badge tone="dark">Chiusa il {formatDateTime(activeHistory?.closedAt)}</Badge>
                {activeHistory?.closedByName ? <span>{activeHistory.closedByName}</span> : null}
              </p>
            ) : activeHistory?.openedAt ? (
              <p className="mt-3 text-xs text-paper/55">
                Aperta il {formatDateTime(activeHistory.openedAt)}
                {activeHistory.openedByName ? ` · ${activeHistory.openedByName}` : ""}
              </p>
            ) : null}
          </div>
          <a href="#nuova-stagione" className="btn-primary btn-sm"><Icon name="plus" /> Apri nuova stagione</a>
        </div>
      </section>

      <section id="chiusura-stagione" className="card mt-8">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="kicker mb-1">Chiusura stagione</div>
            <h2 className="panel-title">Riepilogo di fine stagione {activeYear}</h2>
            <p className="mt-1 text-sm text-nero/65">
              {activeClosed
                ? "La stagione è chiusa: il riepilogo archiviato in settings/seasons resta immutabile."
                : "Controlla i dati della stagione attiva prima di chiuderla: la chiusura salva data, autore e un riepilogo immutabile della stagione."}
            </p>
          </div>
          <Badge tone={activeClosed ? "dark" : "ok"}>{activeClosed ? "Chiusa" : "Attiva"}</Badge>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard label="Soci attivi" value={String(closureSummary.membersActive)} hint="Anagrafiche con stato attivo" />
          <StatCard
            label="Tesseramenti pagati"
            value={String(closureSummary.membershipsPaid)}
            hint={`Pagati o esenti · stagione ${activeYear}`}
          />
          <StatCard
            label="Tesseramenti da pagare"
            value={String(closureSummary.membershipsUnpaid)}
            hint={`Ancora da incassare · stagione ${activeYear}`}
          />
          <StatCard label="Totale incassato" value={euro(closureSummary.collectedCents)} hint="Prima nota della stagione" />
          <StatCard label="Eventi" value={String(closureSummary.events)} hint={`Con data nella stagione ${activeYear}`} />
          <StatCard label="Ordini" value={String(closureSummary.orders)} hint={`Vestiario nella stagione ${activeYear}`} />
        </div>
        {activeClosed ? (
          <div className="mt-5 rounded-2xl border border-nero/10 bg-paper/60 p-4">
            <p className="text-sm font-semibold">Stagione chiusa il {formatDateTime(activeHistory?.closedAt)}</p>
            <p className="mt-1 text-xs leading-relaxed text-nero/65">
              {activeHistory?.closedByName ? `Chiusa da ${activeHistory.closedByName}. ` : ""}
              Il riepilogo è archiviato in sola lettura insieme alla stagione.
            </p>
            <Link href={`/gestione/stagioni/${activeYear}`} className="btn-outline btn-sm mt-4">
              Apri archivio stagione {activeYear} <Icon name="arrow" />
            </Link>
          </div>
        ) : (
          <form action={closeSeasonAction} className="mt-5 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <div>
              <label htmlFor="f-close-season-confirm" className="label">Conferma digitando CHIUDI *</label>
              <input
                id="f-close-season-confirm"
                name="confirm"
                type="text"
                required
                autoComplete="off"
                placeholder="CHIUDI"
                className="input"
              />
              <p className="hint">
                La chiusura è definitiva: salva il riepilogo della stagione {activeYear} senza modificare tesseramenti, pagamenti, eventi o ordini.
              </p>
            </div>
            <SubmitButton variant="dark"><Icon name="check" /> Chiudi stagione</SubmitButton>
          </form>
        )}
      </section>

      <ListToolbar action="/gestione/stagioni" q={q} placeholder="Cerca anno, stato…" fields={[{name:"stato",label:"Stato",value:stato,options:[...new Set(summaries.map(s=>s.status))].map(v=>({value:v,label:seasonStatusLabel(v)}))}]} sort={sort} dir={dir} sortOptions={[{value:"anno",label:"Anno"},{value:"soci",label:"Soci"},{value:"tesseramenti",label:"Tesseramenti"},{value:"eventi",label:"Eventi"},{value:"ordini",label:"Ordini"}]} total={summaries.length} shown={visibleSummaries.length}/>
      <div className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="panel-title">Stagioni del club</h2>
            <p className="mt-1 text-sm text-nero/65">Conteggi per stagione e collegamento all&apos;archivio in sola lettura.</p>
          </div>
          <Badge tone="neutral">{visibleSummaries.length} di {summaries.length} stagioni</Badge>
        </div>
        {visibleSummaries.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Stagione</th>
                  <th>Stato</th>
                  <th>Soci</th>
                  <th>Tesseramenti</th>
                  <th>Eventi</th>
                  <th>Ordini</th>
                  <th>Archivio</th>
                </tr>
              </thead>
              <tbody>
                {visibleSummaries.map((season) => (
                  <tr key={season.year}>
                    <td className="font-semibold">{season.year}</td>
                    <td>
                      <Badge
                        tone={
                          season.status === "attiva"
                            ? "ok"
                            : season.status === "chiusa"
                              ? "dark"
                              : season.status === "passata"
                                ? "neutral"
                                : "info"
                        }
                      >
                        {seasonStatusLabel(season.status)}
                      </Badge>
                    </td>
                    <td>{season.members}</td>
                    <td>{season.memberships}</td>
                    <td>{season.events}</td>
                    <td>{season.orders}</td>
                    <td>
                      <Link href={`/gestione/stagioni/${season.year}`} className="btn-outline btn-sm">
                        Archivio <Icon name="arrow" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-nero/65">Nessuna stagione registrata.</p>
        )}
      </div>

      <section id="nuova-stagione" className="card mt-8">
        <div className="mb-5">
          <div className="kicker mb-1">Nuova stagione</div>
          <h2 className="panel-title">Apri una stagione</h2>
          <p className="mt-1 text-sm text-nero/65">
            Imposta l&apos;anno attivo e aggiunge la stagione allo storico. I tesseramenti e gli altri dati già esistenti restano invariati.
          </p>
        </div>
        <form action={openNewSeasonAction} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="f-new-season-year" className="label">Anno della nuova stagione *</label>
            <input
              id="f-new-season-year"
              name="season_year"
              type="number"
              min={activeYear + 1}
              max={2100}
              defaultValue={nextYear}
              required
              className="input"
            />
          </div>
          <div className="flex items-end">
            <SubmitButton variant="primary"><Icon name="calendar" /> Apri nuova stagione</SubmitButton>
          </div>
          <div className="sm:col-span-2">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" name="copy_types" defaultChecked className="checkbox" />
              Copia i tipi di tesseramento dalla stagione {activeYear}
            </label>
            <p className="hint">
              {activeTypes.length
                ? `Tipi disponibili ora: ${activeTypes.map((type) => `${type.name} (${euro(type.defaultFeeCents)})`).join(", ")}.`
                : `Nessun tipo di tesseramento configurato per la stagione ${activeYear}.`}
            </p>
          </div>
          <p className="text-xs leading-relaxed text-nero/60 sm:col-span-2">
            La copia crea nella nuova stagione gli stessi tipi con nome, codice, quota e ordinamento, senza modificare quelli della stagione precedente. Potrai sempre aggiungere altri tipi da Gestione → Tesseramenti.
          </p>
        </form>
      </section>
    </div>
  );
}

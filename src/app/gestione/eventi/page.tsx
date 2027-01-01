import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase";
import { importIcsEventsAction, saveEventAction } from "@/app/actions";
import { EventRecurrenceFields } from "@/components/EventRecurrenceFields";
import { formatDate, formatTime, getErrorMessage } from "@/lib/utils";
import {
  EVENT_PERIODS,
  EVENT_STATUSES,
  EVENT_TYPES,
  filterEventsForList,
  hasEventFilters,
  normalizeEventFilters,
} from "@/lib/event-filters";

export const dynamic = "force-dynamic";

export const metadata = { title: "Eventi" };

export default async function AdminEventsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await requireStaffPage("events.manage");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const icsCreati = Number(typeof sp.creati === "string" ? sp.creati : 0) || 0;
  const icsDuplicati = Number(typeof sp.duplicati === "string" ? sp.duplicati : 0) || 0;
  const icsTrovati = Number(typeof sp.trovati === "string" ? sp.trovati : 0) || 0;
  const serieCreati = Number(typeof sp.creati === "string" && ok === "serie" ? sp.creati : 0) || 0;
  const serieAggiornati = Number(typeof sp.aggiornati === "string" ? sp.aggiornati : 0) || 0;
  const avvisati = Number(typeof sp.avvisati === "string" ? sp.avvisati : 0) || 0;
  const avvisatiTipo = typeof sp.avviso === "string" ? sp.avviso : "";
  const avvisatiNote =
    avvisati > 0
      ? avvisatiTipo === "annullamento"
        ? ` Avvisati ${avvisati} iscritti dell'annullamento.`
        : ` Avvisati ${avvisati} iscritti delle modifiche.`
      : "";
  const serie = typeof sp.serie === "string" ? sp.serie.trim() : "";
  const filters = normalizeEventFilters({
    testo: typeof sp.testo === "string" ? sp.testo : "",
    tipo: typeof sp.tipo === "string" ? sp.tipo : "",
    stato: typeof sp.stato === "string" ? sp.stato : "",
    periodo: typeof sp.periodo === "string" ? sp.periodo : "",
  });
  let events: any[] = [], registrations: any[] = [];
  let loadError = "";
  try {
    [events, registrations] = await Promise.all([listAllDocs(COLLECTIONS.events, [], null, 1000), listAllDocs(COLLECTIONS.eventRegistrations, [], null, 5000)]);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  events.sort((a, b) => String(b.startAt || "").localeCompare(String(a.startAt || "")));
  const byEvent: Record<string, { confirmed: number; waitlist: number }> = {};
  for (const r of registrations) {
    if (!byEvent[r.eventId]) byEvent[r.eventId] = { confirmed: 0, waitlist: 0 };
    if (r.status === "confermata") byEvent[r.eventId].confirmed++;
    else if (r.status === "lista_attesa") byEvent[r.eventId].waitlist++;
  }
  const now = new Date().toISOString();
  const seriesCounts: Record<string, number> = {};
  for (const event of events) {
    const seriesId = String(event.seriesId || "");
    if (seriesId) seriesCounts[seriesId] = (seriesCounts[seriesId] || 0) + 1;
  }
  const eventsForList = serie ? events.filter((e) => String(e.seriesId || "") === serie) : events;
  const filtered = filterEventsForList(eventsForList, filters, now);
  const hasFilters = hasEventFilters(filters);

  return (
    <div>
      <PageHeader
        kicker="Calendario"
        title="Eventi e gare."
        intro="Crea gli appuntamenti del club, apri e chiudi le iscrizioni, gestisci posti, liste d'attesa e quote."
        actions={<a href="#nuovo-evento" className="btn-primary btn-sm"><Icon name="plus" /> Nuovo evento</a>}
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok === "evento" ? <Notice tone="ok" className="mb-6">Evento salvato.{avvisatiNote}</Notice> : null}
      {ok === "serie" && serieCreati > 0 ? (
        <Notice tone="ok" className="mb-6">
          Evento salvato: create {serieCreati} occorrenze come bozze collegate alla serie.{avvisatiNote}
        </Notice>
      ) : null}
      {ok === "serie" && serieAggiornati > 0 ? (
        <Notice tone="ok" className="mb-6">
          Serie aggiornata: {serieAggiornati} occorrenze modificate.{avvisatiNote}
        </Notice>
      ) : null}
      {ok === "serie" && serieCreati === 0 && serieAggiornati === 0 ? (
        <Notice tone="ok" className="mb-6">Evento salvato.{avvisatiNote}</Notice>
      ) : null}
      {serie ? (
        <Notice tone="info" className="mb-6">
          <div className="flex flex-wrap items-center gap-2">
            <span>Serie ricorrente: {eventsForList.length} eventi collegati.</span>
            <Link href="/gestione/eventi" className="font-semibold underline">Mostra tutti gli eventi</Link>
          </div>
        </Notice>
      ) : null}
      {ok === "ics-importati" ? (
        <Notice tone={icsCreati > 0 ? "ok" : "info"} className="mb-6">
          Importazione ICS completata: {icsTrovati} occorrenze nei prossimi 12 mesi, {icsCreati} eventi creati come bozze da controllare
          {icsDuplicati ? `; ${icsDuplicati} duplicati già presenti (stesso titolo e inizio) saltati` : ""}.
          {icsCreati > 0 ? " Trovi le bozze nell'elenco qui sotto: controllale e pubblicale quando sono pronte." : ""}
        </Notice>
      ) : null}

      <form method="get" className="card-flat mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_165px_165px_165px_auto]">
        {serie ? <input type="hidden" name="serie" value={serie} /> : null}
        <div>
          <label className="label" htmlFor="ev-q">Cerca</label>
          <input id="ev-q" name="testo" defaultValue={filters.q} className="input" placeholder="Titolo, luogo, descrizione" />
        </div>
        <div>
          <label className="label" htmlFor="ev-type">Tipo</label>
          <select id="ev-type" name="tipo" defaultValue={filters.type} className="select">
            <option value="">Tutti</option>
            {EVENT_TYPES.map((type) => (
              <option key={type.value} value={type.value}>{type.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="ev-status">Stato</label>
          <select id="ev-status" name="stato" defaultValue={filters.status} className="select">
            <option value="">Tutti</option>
            {EVENT_STATUSES.map((status) => (
              <option key={status.value} value={status.value}>{status.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="ev-period">Periodo</label>
          <select id="ev-period" name="periodo" defaultValue={filters.period} className="select">
            {EVENT_PERIODS.map((period) => (
              <option key={period.value} value={period.value}>{period.label}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <SubmitButton variant="dark"><Icon name="search" /> Filtra</SubmitButton>
          <a href="/gestione/eventi" className="btn-ghost">Azzera filtri</a>
        </div>
      </form>

      <div className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Elenco eventi</h2>
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60">{filtered.length} risultati</span>
        </div>
        {filtered.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Evento</th>
                  <th>Data</th>
                  <th>Iscrizioni</th>
                  <th>Posti</th>
                  <th>Stato</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filtered.map((e) => {
                  const counts = byEvent[e.id] || { confirmed: 0, waitlist: 0 };
                  const isPast = e.startAt && e.startAt < now;
                  return (
                    <tr key={e.id}>
                      <td>
                        <div className="font-semibold">{e.title}</div>
                        <div className="text-xs text-nero/65 capitalize">{e.type || "evento"}{e.locationName ? ` · ${e.locationName}` : ""}</div>
                        {e.seriesId ? (
                          <Link
                            href={`/gestione/eventi?serie=${encodeURIComponent(String(e.seriesId))}`}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.08em] text-cyano-dark hover:underline"
                          >
                            <Icon name="calendar" className="h-3 w-3" /> Serie{seriesCounts[e.seriesId] ? ` · ${seriesCounts[e.seriesId]} eventi` : ""}
                          </Link>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap text-sm">{formatDate(e.startAt)}{e.startAt ? ` · ${formatTime(e.startAt)}` : ""}{isPast ? <div className="text-[11px] text-nero/60">Concluso</div> : null}</td>
                      <td className="text-sm">
                        <span className="font-semibold">{counts.confirmed}</span> confermati
                        {counts.waitlist ? <div className="text-xs text-nero/65">{counts.waitlist} in lista d'attesa</div> : null}
                      </td>
                      <td className="text-sm">{Number(e.maxParticipants || 0) > 0 ? e.maxParticipants : "∞"}</td>
                      <td><Badge tone={e.status === "published" ? "ok" : e.status === "cancelled" ? "danger" : "warn"}>{e.status || "draft"}</Badge></td>
                      <td><Link href={`/gestione/eventi/${e.id}`} className="btn-outline btn-sm">Gestisci <Icon name="arrow" /></Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-10 text-center text-sm text-nero/65">
            {hasFilters ? "Nessun evento corrisponde ai filtri." : "Nessun evento creato. Usa il modulo qui sotto per il primo appuntamento."}
          </div>
        )}
      </div>

      <section className="card mt-8">
        <h2 className="panel-title mb-2">Importa eventi da file ICS</h2>
        <p className="mb-4 text-sm leading-relaxed text-nero/65">
          Carica un file <code>.ics</code> esportato da un altro calendario: l&apos;app estrae gli eventi dei prossimi 12
          mesi (anche quelli che si ripetono ogni giorno o ogni settimana) e li crea come <strong>bozze</strong> da
          controllare prima di pubblicare. Gli eventi già presenti con lo stesso titolo e la stessa data di inizio vengono
          saltati e segnalati.
        </p>
        <form action={importIcsEventsAction} className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <label htmlFor="ics-file" className="label">File .ics</label>
            <input id="ics-file" name="file" type="file" accept=".ics,text/calendar" required className="input py-2" />
          </div>
          <SubmitButton variant="outline" className="btn-sm">
            <Icon name="calendar" /> Importa come bozze
          </SubmitButton>
        </form>
      </section>

      <details id="nuovo-evento" className="card mt-8" open={events.length === 0}>
        <summary className="cursor-pointer list-none">
          <span className="panel-title">Nuovo evento</span>
          <span className="mt-1 block text-sm text-nero/65">Puoi salvare come bozza e pubblicare quando è pronto. Le iscrizioni si aprono e chiudono nelle date indicate.</span>
        </summary>
        <form action={saveEventAction} className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="f-title" className="label">Titolo *</label>
            <input id="f-title" name="title" required className="input" placeholder="Es. Giro delle colline" />
          </div>
          <div>
            <label htmlFor="f-type" className="label">Tipo</label>
            <select id="f-type" name="type" className="select">
              <option value="uscita">Uscita</option>
              <option value="gara">Gara</option>
              <option value="evento">Evento</option>
              <option value="riunione">Riunione</option>
              <option value="altro">Altro</option>
            </select>
          </div>
          <div>
            <label htmlFor="f-start-at" className="label">Inizio</label>
            <input id="f-start-at" name="start_at" type="datetime-local" className="input" />
          </div>
          <div>
            <label htmlFor="f-end-at" className="label">Fine</label>
            <input id="f-end-at" name="end_at" type="datetime-local" className="input" />
          </div>
          <div>
            <label htmlFor="f-reg-opens-at" className="label">Apertura iscrizioni</label>
            <input id="f-reg-opens-at" name="reg_opens_at" type="datetime-local" className="input" />
          </div>
          <div>
            <label htmlFor="f-reg-closes-at" className="label">Chiusura iscrizioni</label>
            <input id="f-reg-closes-at" name="reg_closes_at" type="datetime-local" className="input" />
          </div>
          <div>
            <label htmlFor="f-location-name" className="label">Luogo</label>
            <input id="f-location-name" name="location_name" className="input" placeholder="Es. Bellaria-Igea Marina" />
          </div>
          <div>
            <label htmlFor="f-address" className="label">Indirizzo</label>
            <input id="f-address" name="address" className="input" />
          </div>
          <div>
            <label htmlFor="f-max-participants" className="label">Max partecipanti (0 = nessun limite)</label>
            <input id="f-max-participants" name="max_participants" type="number" min={0} defaultValue={0} className="input" />
          </div>
          <div>
            <label htmlFor="f-fee" className="label">Quota €</label>
            <input id="f-fee" name="fee" className="input" placeholder="0,00" />
          </div>
          <div>
            <label htmlFor="f-status" className="label">Stato</label>
            <select id="f-status" name="status" className="select">
              <option value="draft">Bozza</option>
              <option value="published">Pubblicato</option>
            </select>
          </div>
          <div className="flex items-end">
            <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="waitlist_enabled" defaultChecked className="checkbox" /> Lista d'attesa se pieno</label>
          </div>
          <div className="sm:col-span-2 rounded-2xl border border-nero/10 bg-paper/60 p-4">
            <div className="eyebrow mb-3">Ricorrenza</div>
            <EventRecurrenceFields idPrefix="new-rec" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="f-description" className="label">Descrizione</label>
            <textarea id="f-description" name="description" className="textarea" placeholder="Ritrovo, percorso, note…" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="f-payment-note" className="label">Note pagamento</label>
            <input id="f-payment-note" name="payment_note" className="input" placeholder="Es. quota da versare in sede" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="f-cover" className="label">Copertina (immagine)</label>
            <input id="f-cover" name="cover" type="file" accept="image/*" className="input py-2" />
          </div>
          <div className="sm:col-span-2">
            <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="notify_members" className="h-4 w-4" /> Avvisa i soci alla pubblicazione (bozza email + Telegram da approvare in Comunicazioni)</label>
            <SubmitButton variant="primary">Crea evento <Icon name="arrow" /></SubmitButton>
          </div>
        </form>
      </details>
    </div>
  );
}


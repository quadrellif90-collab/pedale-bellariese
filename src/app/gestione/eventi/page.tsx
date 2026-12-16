import Link from "next/link";
import { Badge, Icon, Notice, PageHeader } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { listAllRows } from "@/lib/appwrite/server";
import { saveEventAction } from "@/app/actions";
import { formatDate, formatTime, getErrorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Eventi" };

export default async function AdminEventsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await requireStaffPage("events.manage");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  let events: any[] = [], registrations: any[] = [];
  let loadError = "";
  try {
    [events, registrations] = await Promise.all([listAllRows("events", [], 1000), listAllRows("event_registrations", [], 5000)]);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  events.sort((a, b) => String(b.start_at || "").localeCompare(String(a.start_at || "")));
  const byEvent: Record<string, { confirmed: number; waitlist: number }> = {};
  for (const r of registrations) {
    if (!byEvent[r.event_id]) byEvent[r.event_id] = { confirmed: 0, waitlist: 0 };
    if (r.status === "confermata") byEvent[r.event_id].confirmed++;
    else if (r.status === "lista_attesa") byEvent[r.event_id].waitlist++;
  }
  const now = new Date().toISOString();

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
      {ok === "evento" ? <Notice tone="ok" className="mb-6">Evento salvato.</Notice> : null}

      <div className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Elenco eventi</h2>
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/40">{events.length} eventi</span>
        </div>
        {events.length ? (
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
                {events.map((e) => {
                  const counts = byEvent[e.$id] || { confirmed: 0, waitlist: 0 };
                  const isPast = e.start_at && e.start_at < now;
                  return (
                    <tr key={e.$id}>
                      <td>
                        <div className="font-semibold">{e.title}</div>
                        <div className="text-xs text-nero/45 capitalize">{e.type || "evento"}{e.location_name ? ` Â· ${e.location_name}` : ""}</div>
                      </td>
                      <td className="whitespace-nowrap text-sm">{formatDate(e.start_at)}{e.start_at ? ` Â· ${formatTime(e.start_at)}` : ""}{isPast ? <div className="text-[11px] text-nero/40">Concluso</div> : null}</td>
                      <td className="text-sm">
                        <span className="font-semibold">{counts.confirmed}</span> confermati
                        {counts.waitlist ? <div className="text-xs text-nero/45">{counts.waitlist} in lista d&apos;attesa</div> : null}
                      </td>
                      <td className="text-sm">{Number(e.max_participants || 0) > 0 ? e.max_participants : "âˆž"}</td>
                      <td><Badge tone={e.status === "published" ? "ok" : e.status === "cancelled" ? "danger" : "warn"}>{e.status || "draft"}</Badge></td>
                      <td><Link href={`/gestione/eventi/${e.$id}`} className="btn-outline btn-sm">Gestisci <Icon name="arrow" /></Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-10 text-center text-sm text-nero/55">Nessun evento creato. Usa il modulo qui sotto per il primo appuntamento.</div>
        )}
      </div>

      <details id="nuovo-evento" className="card mt-8" open={events.length === 0}>
        <summary className="cursor-pointer list-none">
          <span className="panel-title">Nuovo evento</span>
          <span className="mt-1 block text-sm text-nero/55">Puoi salvare come bozza e pubblicare quando Ã¨ pronto. Le iscrizioni si aprono e chiudono nelle date indicate.</span>
        </summary>
        <form action={saveEventAction} className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Titolo *</label>
            <input name="title" required className="input" placeholder="Es. Giro delle colline" />
          </div>
          <div>
            <label className="label">Tipo</label>
            <select name="type" className="select">
              <option value="uscita">Uscita</option>
              <option value="gara">Gara</option>
              <option value="evento">Evento</option>
              <option value="riunione">Riunione</option>
              <option value="altro">Altro</option>
            </select>
          </div>
          <div>
            <label className="label">Inizio</label>
            <input name="start_at" type="datetime-local" className="input" />
          </div>
          <div>
            <label className="label">Fine</label>
            <input name="end_at" type="datetime-local" className="input" />
          </div>
          <div>
            <label className="label">Apertura iscrizioni</label>
            <input name="reg_opens_at" type="datetime-local" className="input" />
          </div>
          <div>
            <label className="label">Chiusura iscrizioni</label>
            <input name="reg_closes_at" type="datetime-local" className="input" />
          </div>
          <div>
            <label className="label">Luogo</label>
            <input name="location_name" className="input" placeholder="Es. Bellaria-Igea Marina" />
          </div>
          <div>
            <label className="label">Indirizzo</label>
            <input name="address" className="input" />
          </div>
          <div>
            <label className="label">Max partecipanti (0 = nessun limite)</label>
            <input name="max_participants" type="number" min={0} defaultValue={0} className="input" />
          </div>
          <div>
            <label className="label">Quota â‚¬</label>
            <input name="fee" className="input" placeholder="0,00" />
          </div>
          <div>
            <label className="label">Stato</label>
            <select name="status" className="select">
              <option value="draft">Bozza</option>
              <option value="published">Pubblicato</option>
            </select>
          </div>
          <div className="flex items-end">
            <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="waitlist_enabled" defaultChecked className="checkbox" /> Lista d&apos;attesa se pieno</label>
          </div>
          <div className="sm:col-span-2">
            <label className="label">Descrizione</label>
            <textarea name="description" className="textarea" placeholder="Ritrovo, percorso, noteâ€¦" />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Note pagamento</label>
            <input name="payment_note" className="input" placeholder="Es. quota da versare in sede" />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Copertina (immagine)</label>
            <input name="cover" type="file" accept="image/*" className="input py-2" />
          </div>
          <div className="sm:col-span-2">
            <button type="submit" className="btn-primary">Crea evento <Icon name="arrow" /></button>
          </div>
        </form>
      </details>
    </div>
  );
}


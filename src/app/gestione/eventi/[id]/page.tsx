import Link from "next/link";
import { notFound } from "next/navigation";
import { COLLECTIONS, getDoc, listAllDocs, where } from "@/lib/data";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { hasPermission, requireStaffPage } from "@/lib/auth";
// tipi e helper Supabase importati sopra
import { paymentStatusLabel, registrationStatusLabel } from "@/lib/domain";
import { adminRecordPaymentAction, duplicateEventAction, promoteWaitlistedRegistrationAction, saveEventAction, updateRegistrationAdminAction } from "@/app/actions";
import { euro, formatDate, formatDateTime, fullName, isoToLocalInput, randomToken, todayInRome } from "@/lib/utils";
import { exportUrl, groupEventRegistrations } from "@/lib/exports";
import { answersList, parseCustomFields } from "@/lib/event-custom-fields";
import { EventCustomFieldsEditor } from "@/components/client/EventCustomFieldsEditor";
import { ActionsMenu } from "@/components/client/ActionsMenu";
import { EventRecurrenceFields } from "@/components/EventRecurrenceFields";
import { recurrenceLabel } from "@/lib/event-recurrence";
import { remainingCentsForTarget } from "@/lib/payment-balance";

export const dynamic = "force-dynamic";

export default async function AdminEventDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const session = await requireStaffPage("events.manage");
  const canPay = hasPermission(session, "payments.manage");
  const event = await getDoc(COLLECTIONS.events, id).catch(() => null);
  if (!event) notFound();
  const [registrations, members, seriesEvents, payments] = await Promise.all([
    listAllDocs(COLLECTIONS.eventRegistrations, [where("eventId", "==", id)], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.members, [], null, 5000).catch(() => []),
    event.seriesId
      ? listAllDocs(COLLECTIONS.events, [where("seriesId", "==", event.seriesId)], null, 5000).catch(() => [])
      : Promise.resolve([]),
    listAllDocs(COLLECTIONS.payments, [], null, 5000).catch(() => []),
  ]);
  const seriesRecurrenceSource = seriesEvents.find((row: any) => row.recurrenceFrequency) || null;
  const seriesRecurrenceLabel = seriesRecurrenceSource
    ? recurrenceLabel({
        frequency: seriesRecurrenceSource.recurrenceFrequency,
        weekday: seriesRecurrenceSource.recurrenceWeekday,
        interval: seriesRecurrenceSource.recurrenceInterval,
        until: seriesRecurrenceSource.recurrenceUntil,
      })
    : "";
  const membersById: Record<string, any> = {};
  for (const m of members) membersById[m.id] = m;
  const { confirmed, waitlist, cancelled } = groupEventRegistrations(registrations);
  const customFields = parseCustomFields(event.customFields);
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const msg = typeof sp.msg === "string" ? sp.msg.slice(0, 240) : "";

  const renderReg = (r: any) => {
    const member = membersById[r.memberId];
    const answerEntries = customFields.length ? answersList(customFields, r.answers) : [];
    return (
      <div key={r.id} className="rounded-xl border border-nero/10 bg-paper/60 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-semibold">{member ? <Link href={`/gestione/soci/${member.id}`} className="hover:text-nero">{fullName(member)}</Link> : "Socio non trovato"}</div>
            <div className="text-xs text-nero/65">{member?.email || "—"} · iscritto {formatDateTime(r.registeredAt)}</div>
            {r.notes ? <div className="mt-1 text-xs text-nero/65">Note: {r.notes}</div> : null}
            {answerEntries.length ? (
              <ul className="mt-1.5 space-y-0.5 text-xs text-nero/65">
                {answerEntries.map((answer) => (
                  <li key={answer.id}><span className="font-semibold text-nero/80">{answer.label}:</span> {answer.value}</li>
                ))}
              </ul>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1.5">
              <Badge tone={r.status === "confermata" ? "ok" : r.status === "lista_attesa" ? "warn" : "neutral"}>{registrationStatusLabel(r.status)}</Badge>
              <Badge tone={r.paymentStatus === "pagato" || r.paymentStatus === "esente" ? "ok" : "warn"}>{paymentStatusLabel(r.paymentStatus)}</Badge>
            </div>
            {r.status === "lista_attesa" ? (
              <form action={promoteWaitlistedRegistrationAction}>
                <input type="hidden" name="registration_id" value={r.id} />
                <input type="hidden" name="event_id" value={event.id} />
                <input type="hidden" name="back" value={`/gestione/eventi/${event.id}`} />
                <SubmitButton variant="primary" className="btn-sm"><Icon name="arrow" className="-rotate-90" /> Promuovi</SubmitButton>
              </form>
            ) : null}
          </div>
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-nero">Gestisci iscrizione</summary>
          <form action={updateRegistrationAdminAction} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <input type="hidden" name="registration_id" value={r.id} />
            <input type="hidden" name="event_id" value={event.id} />
            <div>
              <label htmlFor="f-status" className="label">Stato</label>
              <select id="f-status" name="status" defaultValue={r.status || "confermata"} className="select">
                <option value="confermata">Confermata</option>
                <option value="lista_attesa">Lista d'attesa</option>
                <option value="annullata">Annullata</option>
              </select>
            </div>
            <div>
              <label htmlFor="f-payment-status" className="label">Pagamento</label>
              <select id="f-payment-status" name="payment_status" defaultValue={r.paymentStatus || "da_pagare"} className="select">
                <option value="da_pagare">Da pagare</option>
                <option value="pagato">Pagato</option>
                <option value="esente">Esente</option>
              </select>
            </div>
            <div>
              <label htmlFor="f-bib-number" className="label">Pettorale</label>
              <input id="f-bib-number" name="bib_number" defaultValue={r.bibNumber || ""} className="input" />
            </div>
            <div>
              <label htmlFor="f-notes" className="label">Note</label>
              <input id="f-notes" name="notes" defaultValue={r.notes || ""} className="input" />
            </div>
            <div className="flex items-end">
              <SubmitButton variant="primary" className="btn-sm w-full">Aggiorna</SubmitButton>
            </div>
          </form>
          {canPay && !["pagato", "esente"].includes(r.paymentStatus) && Number(event.feeCents || 0) > 0 ? (
            <form action={adminRecordPaymentAction} className="mt-4 grid gap-3 border-t border-nero/10 pt-4 sm:grid-cols-2 lg:grid-cols-5">
              <input type="hidden" name="member_id" value={r.memberId || ""} />
              <input type="hidden" name="target_type" value="event_registration" />
              <input type="hidden" name="target_id" value={r.id} />
              <input type="hidden" name="back" value={`/gestione/eventi/${event.id}`} />
              <input type="hidden" name="payment_request_id" value={randomToken(8)} />
              <div>
                <label htmlFor="f-amount" className="label">Importo €</label>
                <input
                  id="f-amount"
                  name="amount"
                  defaultValue={(
                    (remainingCentsForTarget({ targetType: "event_registration", target: r, event, payments }) ||
                      Number(event.feeCents || 0)) /
                    100
                  ).toFixed(2).replace(".", ",")}
                  className="input"
                />
              </div>
              <div>
                <label htmlFor="f-method" className="label">Metodo</label>
                <select id="f-method" name="method" className="select">
                  <option value="bonifico">Bonifico</option>
                  <option value="contanti">Contanti</option>
                  <option value="pos">POS</option>
                  <option value="altro">Altro</option>
                </select>
              </div>
              <div>
                <label htmlFor="f-paid-on" className="label">Data</label>
                <input id="f-paid-on" name="paid_on" type="date" defaultValue={todayInRome()} className="input" />
              </div>
              <div>
                <label htmlFor="f-receipt-no" className="label">Ricevuta</label>
                <input id="f-receipt-no" name="receipt_no" className="input" />
              </div>
              <div className="flex flex-col justify-end gap-2">
                <SubmitButton variant="primary" className="btn-sm">Registra incasso</SubmitButton>
              </div>
            </form>
          ) : null}
        </details>
      </div>
    );
  };

  return (
    <div>
      <Link href="/gestione/eventi" className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero">
        <Icon name="arrow" className="rotate-180" /> Elenco eventi
      </Link>
      <PageHeader
        kicker="Gestione evento"
        title={event.title}
        intro={`${formatDateTime(event.startAt)}${event.locationName ? ` · ${event.locationName}` : ""}${Number(event.feeCents || 0) > 0 ? ` · ${euro(event.feeCents)}` : ""}`}
        actions={
          <>
            <Badge tone={event.status === "published" ? "ok" : event.status === "cancelled" ? "danger" : "warn"}>{event.status || "draft"}</Badge>
            <form action={duplicateEventAction}>
              <input type="hidden" name="event_id" value={event.id} />
              <SubmitButton variant="outline" className="btn-sm"><Icon name="calendar" /> Duplica evento</SubmitButton>
            </form>
            <Link href={`/gestione/check-in?evento=${event.id}`} className="btn-primary btn-sm"><Icon name="check" /> Check-in presenze</Link>
            <ActionsMenu label="Stampe ed export">
              <Link href={`/gestione/eventi/${event.id}/iscritti`} className="actions-menu-item"><Icon name="file" /> Lista iscritti</Link>
              <Link href={`/gestione/eventi/${event.id}/emergenza`} className="actions-menu-item"><Icon name="file" /> Foglio di emergenza</Link>
              <a href={exportUrl("iscrizioni", "csv", { evento: event.id })} className="actions-menu-item"><Icon name="download" /> CSV iscritti</a>
              <a href={exportUrl("iscrizioni", "xlsx", { evento: event.id })} className="actions-menu-item"><Icon name="download" /> XLSX iscritti</a>
              <a href={exportUrl("presenze", "csv", { evento: event.id })} className="actions-menu-item"><Icon name="download" /> CSV presenze</a>
              <a href={exportUrl("presenze", "xlsx", { evento: event.id })} className="actions-menu-item"><Icon name="download" /> XLSX presenze</a>
            </ActionsMenu>
          </>
        }
      />
      <section className="card mb-6"><h2 className="panel-title">Mappa e meteo ritrovo</h2><p className="mt-2 text-sm text-nero/65">{event.locationName||"Bellaria-Igea Marina"}{event.address?` · ${event.address}`:""} · {formatDateTime(event.startAt)}</p><div className="mt-3 flex flex-wrap gap-2"><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.address||event.locationName||"Bellaria-Igea Marina")}`} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm">Mappa ritrovo</a><a href="https://open-meteo.com/en/docs#latitude=44.15&longitude=12.47" target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm">Meteo Bellaria</a></div></section>{errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok && msg ? (
        <Notice tone={ok === "promozione-saltata" ? "warn" : "ok"} className="mb-6">{msg}</Notice>
      ) : ok ? (
        <Notice tone="ok" className="mb-6">Operazione completata ({ok}).</Notice>
      ) : null}
      {event.seriesId ? (
        <Notice tone="info" className="mb-6">
          <div className="space-y-1">
            <div>
              Questo evento fa parte di una serie ricorrente{seriesEvents.length ? ` di ${seriesEvents.length} occorrenze` : ""}
              {seriesRecurrenceLabel ? ` (${seriesRecurrenceLabel})` : ""}.
            </div>
            <div className="flex flex-wrap gap-3 text-xs font-bold uppercase tracking-[0.08em]">
              <Link href={`/gestione/eventi?serie=${encodeURIComponent(String(event.seriesId))}`} className="underline">
                Vedi la serie
              </Link>
              {event.seriesMasterId && event.seriesMasterId !== event.id ? (
                <Link href={`/gestione/eventi/${event.seriesMasterId}`} className="underline">
                  Prima occorrenza
                </Link>
              ) : null}
            </div>
          </div>
        </Notice>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="stat-card"><div className="stat-value">{confirmed.length}</div><div className="stat-label">Confermati</div></div>
        <div className="stat-card"><div className="stat-value">{waitlist.length}</div><div className="stat-label">In lista d'attesa</div></div>
        <div className="stat-card"><div className="stat-value">{Number(event.maxParticipants || 0) > 0 ? event.maxParticipants : "∞"}</div><div className="stat-label">Posti disponibili</div></div>
        <div className="stat-card"><div className="stat-value">{cancelled.length}</div><div className="stat-label">Annullate</div></div>
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
        <section className="card">
          <h2 className="panel-title mb-4">Modifica evento</h2>
          <form action={saveEventAction} className="grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="event_id" value={event.id} />
            <div className="sm:col-span-2">
              <label htmlFor="f-title" className="label">Titolo</label>
              <input id="f-title" name="title" defaultValue={event.title || ""} required className="input" />
            </div>
            <div>
              <label htmlFor="f-type" className="label">Tipo</label>
              <select id="f-type" name="type" defaultValue={event.type || "evento"} className="select">
                {["uscita", "gara", "evento", "riunione", "altro"].map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="f-status-2" className="label">Stato</label>
              <select id="f-status-2" name="status" defaultValue={event.status || "draft"} className="select">
                <option value="draft">Bozza</option>
                <option value="published">Pubblicato</option>
                <option value="cancelled">Annullato</option>
              </select>
            </div>
            <div>
              <label htmlFor="f-start-at" className="label">Inizio</label>
              <input id="f-start-at" name="start_at" type="datetime-local" defaultValue={isoToLocalInput(event.startAt)} className="input" />
            </div>
            <div>
              <label htmlFor="f-end-at" className="label">Fine</label>
              <input id="f-end-at" name="end_at" type="datetime-local" defaultValue={isoToLocalInput(event.endAt)} className="input" />
            </div>
            <div>
              <label htmlFor="f-reg-opens-at" className="label">Apertura iscrizioni</label>
              <input id="f-reg-opens-at" name="reg_opens_at" type="datetime-local" defaultValue={isoToLocalInput(event.regOpensAt)} className="input" />
            </div>
            <div>
              <label htmlFor="f-reg-closes-at" className="label">Chiusura iscrizioni</label>
              <input id="f-reg-closes-at" name="reg_closes_at" type="datetime-local" defaultValue={isoToLocalInput(event.regClosesAt)} className="input" />
            </div>
            <div>
              <label htmlFor="f-location-name" className="label">Luogo</label>
              <input id="f-location-name" name="location_name" defaultValue={event.locationName || ""} className="input" />
            </div>
            <div>
              <label htmlFor="f-address" className="label">Indirizzo</label>
              <input id="f-address" name="address" defaultValue={event.address || ""} className="input" />
            </div>
            <div>
              <label htmlFor="f-max-participants" className="label">Max partecipanti (0 = nessun limite)</label>
              <input id="f-max-participants" name="max_participants" type="number" min={0} defaultValue={Number(event.maxParticipants || 0)} className="input" />
            </div>
            <div>
              <label htmlFor="f-fee" className="label">Quota €</label>
              <input id="f-fee" name="fee" defaultValue={(Number(event.feeCents || 0) / 100).toFixed(2).replace(".", ",")} className="input" />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="waitlist_enabled" defaultChecked={event.waitlistEnabled !== false} className="checkbox" /> Lista d'attesa</label>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="f-description" className="label">Descrizione</label>
              <textarea id="f-description" name="description" defaultValue={event.description || ""} className="textarea" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="f-payment-note" className="label">Note pagamento</label>
              <input id="f-payment-note" name="payment_note" defaultValue={event.paymentNote || ""} className="input" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="f-cover" className="label">Cambia copertina</label>
              <input id="f-cover" name="cover" type="file" accept="image/*" className="input py-2" />
            </div>
            {event.seriesId ? (
              <div className="sm:col-span-2 rounded-2xl border border-cyano/20 bg-cyano/[0.04] p-4">
                <div className="eyebrow mb-2">Modifica della serie</div>
                <div className="grid gap-2">
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <input type="radio" name="edit_scope" value="single" defaultChecked className="checkbox" />
                    Solo questa occorrenza
                  </label>
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <input type="radio" name="edit_scope" value="series" className="checkbox" />
                    Tutta la serie ({seriesEvents.length} eventi)
                  </label>
                </div>
                <p className="hint mt-2">
                  Modificando tutta la serie cambiano titolo, luogo, quota, lista d&apos;attesa, campi personalizzati e
                  orari di tutte le occorrenze collegate; ogni occorrenza mantiene la propria data.
                </p>
              </div>
            ) : (
              <div className="sm:col-span-2 rounded-2xl border border-nero/10 bg-paper/60 p-4">
                <div className="eyebrow mb-3">Ricorrenza</div>
                <EventRecurrenceFields
                  idPrefix="rec"
                  defaultFrequency={event.recurrenceFrequency || ""}
                  defaultWeekday={event.recurrenceWeekday ? String(event.recurrenceWeekday) : ""}
                  defaultInterval={Number(event.recurrenceInterval || 1)}
                  defaultUntil={event.recurrenceUntil || ""}
                />
              </div>
            )}
            <EventCustomFieldsEditor initial={customFields} />
            <div className="sm:col-span-2">
              <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="notify_members" className="h-4 w-4" /> Avvisa i soci alla pubblicazione (bozza email + Telegram da approvare in Comunicazioni)</label>
            <SubmitButton variant="primary">Salva modifiche <Icon name="check" /></SubmitButton>
            </div>
          </form>
        </section>

        <section className="space-y-6">
          <div className="card">
            <h2 className="panel-title mb-4">Iscritti confermati</h2>
            {confirmed.length ? <div className="space-y-3">{confirmed.map(renderReg)}</div> : <p className="text-sm text-nero/65">Nessun iscritto confermato.</p>}
          </div>
          <div className="card">
            <h2 className="panel-title mb-4">Lista d'attesa</h2>
            {waitlist.length ? <div className="space-y-3">{waitlist.map(renderReg)}</div> : <p className="text-sm text-nero/65">Nessuno in lista d'attesa.</p>}
          </div>
          {cancelled.length ? (
            <details className="card">
              <summary className="cursor-pointer list-none"><span className="panel-title">Iscrizioni annullate ({cancelled.length})</span></summary>
              <div className="mt-4 space-y-3">{cancelled.map(renderReg)}</div>
            </details>
          ) : null}
        </section>
      </div>
    </div>
  );
}


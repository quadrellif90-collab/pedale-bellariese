import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireMemberPage } from "@/lib/auth";
import { getPublishedEvents } from "@/lib/content";
import { COLLECTIONS, listDocs, where } from "@/lib/data";
import { eventRegistrationState, registrationStatusLabel } from "@/lib/domain";
import { parseCustomFields } from "@/lib/event-custom-fields";
import { cancelRegistrationAction, registerEventAction } from "@/app/actions";
import { euro, formatDateLong, formatTime } from "@/lib/utils";
import { ListToolbar } from "@/components/ListToolbar";
import { matches, param, sortRows } from "@/lib/list-filters";


export const dynamic = "force-dynamic";

export const metadata = { title: "Eventi" };

export default async function AreaEventsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireMemberPage();
  const [events, registrations] = await Promise.all([
    getPublishedEvents(100),
    listDocs(COLLECTIONS.eventRegistrations, [where("memberId", "==", session.member.id)], null, 100),
  ]);
  const byEvent: Record<string, any[]> = {};
  for (const r of registrations) {
    if (!byEvent[r.eventId]) byEvent[r.eventId] = [];
    byEvent[r.eventId].push(r);
  }
  const now = new Date().toISOString();
  const q=param(sp,"q"),tipo=param(sp,"tipo"),iscrizione=param(sp,"iscrizione"),sort=param(sp,"sort")||"data",dir=param(sp,"dir")||"asc";
  const types=[...new Set(events.map(e=>e.type).filter(Boolean))];
  const upcomingAll = events.filter((e) => !e.startAt || e.startAt >= now);
  const upcoming=sortRows(upcomingAll.filter(e=>{const mine=(byEvent[e.id]||[]).find(r=>r.status!=="annullata");return matches(q,e.title,e.locationName,e.address,e.description,e.type)&&(!tipo||e.type===tipo)&&(!iscrizione||(iscrizione==="iscritto"?!!mine:!mine));}),sort,dir,(e,k)=>k==="titolo"?e.title:k==="quota"?Number(e.feeCents||0):e.startAt||"",["data","titolo","quota"],"data");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  return (
    <div>
      <PageHeader
        kicker="Calendario"
        title="Eventi e iscrizioni."
        intro="Iscriviti alle prossime uscite, gare ed eventi del club. Se i posti sono esauriti puoi entrare in lista d'attesa: verrai promosso automaticamente in caso di rinuncia."
      />
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {sp.ok === "iscritto" ? <Notice tone="ok" className="mb-6">Iscrizione registrata! Trovi lo stato qui sotto.</Notice> : null}
      {sp.ok === "annullata" ? <Notice tone="ok" className="mb-6">Iscrizione annullata.</Notice> : null}
      {sp.ok === "annullata-promosso" ? <Notice tone="ok" className="mb-6">Iscrizione annullata. Il primo socio in lista d'attesa è stato promosso e avvisato.</Notice> : null}
      <ListToolbar action="/area/eventi" q={q} placeholder="Cerca evento, luogo…" fields={[{name:"tipo",label:"Tipo",value:tipo,options:types.map(t=>({value:t,label:t}))},{name:"iscrizione",label:"Iscrizione",value:iscrizione,options:[{value:"iscritto",label:"Iscritto"},{value:"non-iscritto",label:"Non iscritto"}]}]} sort={sort} dir={dir} sortOptions={[{value:"data",label:"Data"},{value:"titolo",label:"Titolo"},{value:"quota",label:"Quota"}]} total={upcomingAll.length} shown={upcoming.length}/>

      {upcoming.length ? (
        <div className="space-y-5">
          {upcoming.map((event) => {
            const state = eventRegistrationState(event, now);
            const mine = (byEvent[event.id] || []).find((r) => r.status !== "annullata");
            const lastCancelled = !mine ? (byEvent[event.id] || []).find((r) => r.status === "annullata") : null;
            const customFields = parseCustomFields(event.customFields);
            return (
              <article key={event.id} className="card">
                <div className="grid gap-5 lg:grid-cols-[1fr_230px]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="info">{event.type || "evento"}</Badge>
                      {mine ? <Badge tone={mine.status === "confermata" ? "ok" : "warn"}>{registrationStatusLabel(mine.status)}</Badge> : state.open ? <Badge tone="ok">Iscrizioni aperte</Badge> : <Badge tone="neutral">{state.reason || "Iscrizioni chiuse"}</Badge>}
                    </div>
                    <h2 className="mt-3 font-display text-3xl font-bold uppercase leading-none tracking-tight">
                      <Link href={`/eventi/${event.slug || event.id}`} className="hover:text-nero">{event.title}</Link>
                    </h2>
                    <div className="mt-3 space-y-1.5 text-sm text-nero/60">
                      {event.startAt ? <div className="flex items-center gap-2"><Icon name="calendar" className="text-cyano-dark" /> {formatDateLong(event.startAt)}{event.endAt ? ` · fino alle ${formatTime(event.endAt)}` : ""}</div> : null}
                      {event.locationName ? <div className="flex items-center gap-2"><Icon name="flag" className="text-cyano-dark" /> {event.locationName}{event.address ? ` — ${event.address}` : ""}</div> : null}
                    </div>
                    {event.description ? <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-nero/60">{event.description.replace(/[#*_`]/g, "").slice(0, 220)}</p> : null}
                    {mine?.status === "lista_attesa" ? <p className="mt-3 rounded-xl bg-amber-500/10 px-4 py-2.5 text-xs leading-relaxed text-amber-900">Sei in lista d'attesa. Se un partecipante annulla, il sistema ti promuove automaticamente e ti invia una notifica.</p> : null}
                    {lastCancelled && state.open ? <p className="mt-3 text-xs text-nero/65">Hai annullato questa iscrizione: puoi iscriverti di nuovo finché le iscrizioni sono aperte.</p> : null}
                  </div>
                  <div className="flex flex-col justify-between gap-4 rounded-2xl border border-nero/10 bg-paper/70 p-4">
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between gap-2"><span className="text-nero/65">Quota</span><span className="font-semibold">{Number(event.feeCents || 0) > 0 ? euro(event.feeCents) : "Gratuita"}</span></div>
                      <div className="flex justify-between gap-2"><span className="text-nero/65">Posti</span><span className="font-semibold">{Number(event.maxParticipants || 0) > 0 ? event.maxParticipants : "Nessun limite"}</span></div>
                      {mine?.paymentStatus ? <div className="flex justify-between gap-2"><span className="text-nero/65">Pagamento</span><span className="font-semibold capitalize">{mine.paymentStatus.replace("_", " ")}</span></div> : null}
                    </div>
                    <div className="space-y-2">
                      {mine ? (
                        <form action={cancelRegistrationAction}>
                          <input type="hidden" name="registration_id" value={mine.id} />
                          <input type="hidden" name="back" value="/area/eventi" />
                          <SubmitButton variant="outline" className="btn-sm w-full">Annulla iscrizione</SubmitButton>
                        </form>
                      ) : state.open ? (
                        <form action={registerEventAction} className="space-y-3">
                          <input type="hidden" name="event_id" value={event.id} />
                          {customFields.length ? (
                            <div className="space-y-2.5 text-left">
                              {customFields.map((field) => {
                                const inputId = `cf-${event.id}-${field.id}`;
                                const name = `cf_${field.id}`;
                                if (field.type === "checkbox") {
                                  return (
                                    <label key={field.id} className="flex items-start gap-2 text-xs font-semibold text-nero">
                                      <input id={inputId} type="checkbox" name={name} required={field.required} className="checkbox mt-0.5" />
                                      <span>{field.label}{field.required ? " *" : ""}</span>
                                    </label>
                                  );
                                }
                                return (
                                  <div key={field.id}>
                                    <label htmlFor={inputId} className="label">{field.label}{field.required ? " *" : ""}</label>
                                    {field.type === "textarea" ? (
                                      <textarea id={inputId} name={name} required={field.required} rows={2} className="textarea" />
                                    ) : field.type === "select" ? (
                                      <select id={inputId} name={name} required={field.required} defaultValue="" className="select">
                                        <option value="">— scegli —</option>
                                        {field.options.map((option) => (
                                          <option key={option} value={option}>{option}</option>
                                        ))}
                                      </select>
                                    ) : (
                                      <input id={inputId} name={name} required={field.required} className="input" />
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : null}
                          <SubmitButton variant="primary" className="btn-sm w-full">Iscriviti <Icon name="arrow" /></SubmitButton>
                        </form>
                      ) : (
                        <span className="block rounded-full bg-nero/[0.06] px-3 py-2 text-center text-[11px] font-bold uppercase tracking-[0.08em] text-nero/65">{state.reason || "Non iscrivibile"}</span>
                      )}
                      <Link href={`/eventi/${event.slug || event.id}`} className="block text-center text-xs font-bold uppercase tracking-[0.1em] text-nero/65 underline decoration-cyano underline-offset-4 hover:text-nero">Dettagli evento</Link>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-nero/20 bg-cream/60 px-6 py-10 text-center text-sm text-nero/65">
          Nessun evento in programma al momento. Torna presto o attiva le notifiche per non perdere le prossime aperture.
        </div>
      )}
    </div>
  );
}


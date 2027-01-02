import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { CheckinNotice } from "@/components/client/CheckinNotice";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, getDoc, getSetting, listAllDocs, where } from "@/lib/data";
import { checkInMemberAction } from "@/app/actions";
import { exportUrl } from "@/lib/exports";
import { formatDateLong, todayInRome } from "@/lib/utils";
import { ListToolbar } from "@/components/ListToolbar";
import { matches, param, sortRows } from "@/lib/list-filters";
import { joinLoadErrors, loadOrError } from "@/lib/load-or-error";
import { maskFiscalCode } from "@/lib/privacy-rbac";

import {
  buildCheckinRows,
  buildSelectedCheckinRow,
  checkinEventChoices,
  checkinSecret,
  eventCheckinCounts,
  pickCheckinEvent,
  verifyCheckinToken,
  type CheckinRow,
} from "@/lib/checkin";

export const dynamic = "force-dynamic";

export const metadata = { title: "Check-in presenze" };

export default async function CheckinPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await requireStaffPage("events.manage");
  const eventoParam = typeof sp.evento === "string" ? sp.evento.trim() : "";
  const socioParam = typeof sp.socio === "string" ? sp.socio.trim() : "";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const sort=param(sp,"sort")||"nome",dir=param(sp,"dir")||"asc",presenza=param(sp,"presenza");
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const today = todayInRome();

  const eventsLoad = await loadOrError(() => listAllDocs(COLLECTIONS.events, [], null, 1000), [] as any[]);
  const events: any[] = eventsLoad.data;
  let loadError = eventsLoad.error;
  let event: any = null;
  if (eventoParam) {
    event = events.find((e) => e.id === eventoParam) || (await getDoc(COLLECTIONS.events, eventoParam).catch(() => null));
  } else {
    event = pickCheckinEvent(events, today);
  }

  /* ---------------------- Nessun evento: scegli quello del check-in ---------------------- */
  if (!event) {
    const choicesAll = checkinEventChoices(events, today);
    const choices=sortRows(choicesAll.filter(e=>matches(q,e.title,e.locationName)),sort==="data"?"data":"titolo",dir,(e,k)=>k==="data"?e.startAt||"":e.title,["titolo","data"],"titolo");
    return (
      <div>
        <PageHeader
          kicker="Presenze"
          title="Check-in."
          intro="Scegli l'evento per segnare le presenze: in cima ci sono quelli di oggi."
        />
        {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
        {eventoParam ? <Notice tone="warn" className="mb-6">Evento non trovato: scegline un altro dall'elenco.</Notice> : null}
        <ListToolbar action="/gestione/check-in" q={q} placeholder="Cerca evento…" sort={sort} dir={dir} sortOptions={[{value:"nome",label:"Titolo"},{value:"data",label:"Data"}]} total={choicesAll.length} shown={choices.length}/>
        {choices.length ? (
          <div className="space-y-3">
            {choices.slice(0, 30).map((e) => (
              <Link
                key={e.id}
                href={`/gestione/check-in?evento=${encodeURIComponent(e.id)}`}
                className="flex items-center justify-between gap-4 rounded-2xl border border-nero/10 bg-paper/70 px-4 py-4 transition-colors hover:border-nero/30"
              >
                <div>
                  <div className="font-display text-2xl font-bold uppercase leading-none tracking-tight">{e.title}</div>
                  <div className="mt-1 text-xs text-nero/65">
                    {formatDateLong(e.startAt)}
                    {e.locationName ? ` · ${e.locationName}` : ""}
                  </div>
                </div>
                <Icon name="arrow" />
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-sm text-nero/65">Nessun evento in calendario.</p>
        )}
      </div>
    );
  }

  // Niente catch silenziosi: se una lettura fallisce lo staff deve saperlo,
  // altrimenti il check-in sembra vuoto e le presenze si segnano a vuoto.
  const [registrationsLoad, membersLoad, certsLoad, membershipsLoad, systemLoad] = await Promise.all([
    loadOrError(() => listAllDocs(COLLECTIONS.eventRegistrations, [where("eventId", "==", event.id)], null, 5000), [] as any[]),
    loadOrError(() => listAllDocs(COLLECTIONS.members, [], null, 5000), [] as any[]),
    loadOrError(() => listAllDocs(COLLECTIONS.medicalCertificates, [], null, 5000), [] as any[]),
    loadOrError(() => listAllDocs(COLLECTIONS.memberships, [], null, 5000), [] as any[]),
    loadOrError(() => getSetting<any>("system", {}), {} as Record<string, any>),
  ]);
  const registrations = registrationsLoad.data;
  const members = membersLoad.data;
  const certs = certsLoad.data;
  const memberships = membershipsLoad.data;
  const system = systemLoad.data;
  loadError = joinLoadErrors(loadError, registrationsLoad.error, membersLoad.error, certsLoad.error, membershipsLoad.error, systemLoad.error);

  const data = { eventId: event.id, registrations, members, certs, memberships };
  const selectedId = socioParam ? verifyCheckinToken(socioParam, checkinSecret(system)) : "";
  const selected = selectedId ? buildSelectedCheckinRow({ ...data, memberId: selectedId }) : null;
  const rowsAll = buildCheckinRows({ ...data, query: q });
  const rows=sortRows(rowsAll.filter(r=>!presenza||(presenza==="presenti"?!!r.checkedInAt:!r.checkedInAt)),sort,dir,(r,k)=>k==="presenza"?r.checkedInAt||"":k==="certificato"?r.certificateLabel:r.name,["nome","presenza","certificato"],"nome");
  const counts = eventCheckinCounts(registrations, event.id);

  const renderRow = (row: CheckinRow, big = false) => (
    <div
      key={row.memberId}
      className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 ${
        row.checkedInAt ? "border-nero/10 bg-cream" : "border-nero/15 bg-paper/70"
      }`}
    >
      <div className="min-w-0">
        <div className={`font-display font-bold uppercase leading-none tracking-tight ${big ? "text-3xl" : "text-2xl"}`}>{row.name}</div>
        <div className="mt-1.5 text-sm font-semibold text-nero/65">{maskFiscalCode(row.fiscalCode) || "—"}</div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Badge tone={row.certificateTone}>Certificato: {row.certificateLabel}</Badge>
          <Badge tone={row.feeTone}>Quota: {row.feeLabel}</Badge>
          {row.registrationStatus === "lista_attesa" ? <Badge tone="warn">Lista d'attesa</Badge> : null}
          {row.addedManually ? <Badge tone="info">Aggiunto a mano</Badge> : null}
        </div>
        {row.warnings.map((w) => (
          <p key={w} className="mt-2 flex items-start gap-1.5 text-xs font-semibold leading-relaxed text-amber-900">
            <Icon name="alert" className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {w}
          </p>
        ))}
      </div>
      <div className="shrink-0">
        {row.checkedInAt ? (
          <span className="inline-flex items-center gap-2 rounded-full bg-cyano/15 px-4 py-2.5 text-sm font-bold text-cyano-dark">
            <Icon name="check" className="h-4 w-4" /> Presente alle {row.checkedInTime}
          </span>
        ) : (
          <form action={checkInMemberAction}>
            <input type="hidden" name="event_id" value={event.id} />
            <input type="hidden" name="member_id" value={row.memberId} />
            <button
              type="submit"
              className="min-h-[58px] rounded-2xl bg-verde px-8 text-lg font-extrabold uppercase tracking-tight text-nero transition-colors hover:bg-cyano"
            >
              Presente
            </button>
          </form>
        )}
      </div>
    </div>
  );

  return (
    <div>
      <Link
        href={`/gestione/eventi/${event.id}`}
        className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
      >
        <Icon name="arrow" className="rotate-180" /> Evento
      </Link>
      <PageHeader
        kicker="Check-in presenze"
        title={event.title || "Evento"}
        intro={`${formatDateLong(event.startAt)}${event.locationName ? ` · ${event.locationName}` : ""}`}
        actions={
          <>
            <a href={exportUrl("presenze", "csv", { evento: event.id })} className="btn-outline btn-sm"><Icon name="download" /> CSV</a>
            <a href={exportUrl("presenze", "xlsx", { evento: event.id })} className="btn-outline btn-sm"><Icon name="download" /> XLSX</a>
            <div className="rounded-2xl bg-nero px-5 py-3 text-center text-paper">
              <div className="font-display text-3xl font-bold leading-none">
                {counts.present} / {counts.expected}
              </div>
              <div className="mt-1 text-[11px] font-bold uppercase tracking-[0.14em] text-paper/65">presenti</div>
            </div>
          </>
        }
      />
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {ok ? <CheckinNotice message={`Presenza registrata: ${ok}.`} focusSearch /> : null}

      {socioParam ? (
        selected ? (
          <section className="mb-6 rounded-2xl border-2 border-nero bg-paper p-4">
            <div className="eyebrow mb-3">Socio selezionato dal QR</div>
            {renderRow(selected, true)}
          </section>
        ) : (
          <Notice tone="warn" className="mb-6">Link del socio non valido: cerca il socio qui sotto.</Notice>
        )
      ) : null}

      <form method="get" className="mb-6">
        <input type="hidden" name="evento" value={event.id} />
        <label htmlFor="checkin-q" className="label text-sm">Cerca socio</label>
        <div className="flex gap-2">
          <input
            id="checkin-q"
            name="q"
            defaultValue={q}
            autoFocus
            autoComplete="off"
            enterKeyHint="search"
            placeholder="Nome, cognome o codice fiscale"
            className="input min-h-[58px] text-lg"
          />
          <SubmitButton variant="dark" className="min-h-[58px] shrink-0 px-6 text-base">
            Cerca
          </SubmitButton>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div><label className="label" htmlFor="checkin-presenza">Presenza</label><select id="checkin-presenza" name="presenza" defaultValue={presenza} className="select"><option value="">Tutti</option><option value="presenti">Presenti</option><option value="assenti">Da registrare</option></select></div>
          <div><label className="label" htmlFor="checkin-sort">Ordina per</label><select id="checkin-sort" name="sort" defaultValue={sort} className="select"><option value="nome">Nome</option><option value="presenza">Ora presenza</option><option value="certificato">Certificato</option></select></div>
          <div><label className="label" htmlFor="checkin-dir">Direzione</label><select id="checkin-dir" name="dir" defaultValue={dir} className="select"><option value="asc">Crescente ↑</option><option value="desc">Decrescente ↓</option></select></div>
        </div>
      </form>

      <div className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">{q ? `Risultati per «${q}»` : "Iscritti confermati"}</h2>
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60">
            {rows.length} {q ? "trovati" : "iscritti"}
          </span>
        </div>
        {rows.length ? (
          <div className="space-y-3">{rows.map((row) => renderRow(row))}</div>
        ) : q ? (
          <p className="text-sm text-nero/65">Nessun socio trovato per «{q}»: prova con nome, cognome o codice fiscale.</p>
        ) : (
          <p className="text-sm text-nero/65">
            Nessun iscritto confermato per questo evento. Cerca il socio qui sopra per aggiungerlo a mano.
          </p>
        )}
      </div>
    </div>
  );
}

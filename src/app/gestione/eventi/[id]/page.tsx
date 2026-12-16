import Link from "next/link";
import { notFound } from "next/navigation";
import { Query } from "node-appwrite";
import { Badge, Icon, Notice, PageHeader } from "@/components/ui";
import { hasPermission, requireStaffPage } from "@/lib/auth";
import { getRowSafe, listAllRows } from "@/lib/appwrite/server";
import { paymentStatusLabel, registrationStatusLabel } from "@/lib/domain";
import { adminRecordPaymentAction, saveEventAction, updateRegistrationAdminAction } from "@/app/actions";
import { euro, formatDate, formatDateTime, fullName, isoToLocalInput, todayInRome } from "@/lib/utils";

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
  const event = await getRowSafe("events", id).catch(() => null);
  if (!event) notFound();
  const [registrations, members] = await Promise.all([
    listAllRows("event_registrations", [Query.equal("event_id", [id])], 5000).catch(() => []),
    listAllRows("members", [], 5000).catch(() => []),
  ]);
  const membersById: Record<string, any> = {};
  for (const m of members) membersById[m.$id] = m;
  registrations.sort((a, b) => String(a.registered_at || "").localeCompare(String(b.registered_at || "")));
  const confirmed = registrations.filter((r) => r.status === "confermata");
  const waitlist = registrations.filter((r) => r.status === "lista_attesa");
  const cancelled = registrations.filter((r) => r.status === "annullata");
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const errore = typeof sp.errore === "string" ? sp.errore : "";

  const renderReg = (r: any) => {
    const member = membersById[r.member_id];
    return (
      <div key={r.$id} className="rounded-xl border border-nero/10 bg-paper/60 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-semibold">{member ? <Link href={`/gestione/soci/${member.$id}`} className="hover:text-nero">{fullName(member)}</Link> : "Socio non trovato"}</div>
            <div className="text-xs text-nero/45">{member?.email || "â€”"} Â· iscritto {formatDateTime(r.registered_at)}</div>
            {r.notes ? <div className="mt-1 text-xs text-nero/55">Note: {r.notes}</div> : null}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Badge tone={r.status === "confermata" ? "ok" : r.status === "lista_attesa" ? "warn" : "neutral"}>{registrationStatusLabel(r.status)}</Badge>
            <Badge tone={r.payment_status === "pagato" || r.payment_status === "esente" ? "ok" : "warn"}>{paymentStatusLabel(r.payment_status)}</Badge>
          </div>
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-nero">Gestisci iscrizione</summary>
          <form action={updateRegistrationAdminAction} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <input type="hidden" name="registration_id" value={r.$id} />
            <input type="hidden" name="event_id" value={event.$id} />
            <div>
              <label className="label">Stato</label>
              <select name="status" defaultValue={r.status || "confermata"} className="select">
                <option value="confermata">Confermata</option>
                <option value="lista_attesa">Lista d&apos;attesa</option>
                <option value="annullata">Annullata</option>
              </select>
            </div>
            <div>
              <label className="label">Pagamento</label>
              <select name="payment_status" defaultValue={r.payment_status || "da_pagare"} className="select">
                <option value="da_pagare">Da pagare</option>
                <option value="pagato">Pagato</option>
                <option value="esente">Esente</option>
              </select>
            </div>
            <div>
              <label className="label">Pettorale</label>
              <input name="bib_number" defaultValue={r.bib_number || ""} className="input" />
            </div>
            <div>
              <label className="label">Note</label>
              <input name="notes" defaultValue={r.notes || ""} className="input" />
            </div>
            <div className="flex items-end">
              <button type="submit" className="btn-primary btn-sm w-full">Aggiorna</button>
            </div>
          </form>
          {canPay && !["pagato", "esente"].includes(r.payment_status) && Number(event.fee_cents || 0) > 0 ? (
            <form action={adminRecordPaymentAction} className="mt-4 grid gap-3 border-t border-nero/10 pt-4 sm:grid-cols-2 lg:grid-cols-5">
              <input type="hidden" name="member_id" value={r.member_id || ""} />
              <input type="hidden" name="target_type" value="event_registration" />
              <input type="hidden" name="target_id" value={r.$id} />
              <input type="hidden" name="back" value={`/gestione/eventi/${event.$id}`} />
              <div>
                <label className="label">Importo â‚¬</label>
                <input name="amount" defaultValue={(Number(event.fee_cents || 0) / 100).toFixed(2).replace(".", ",")} className="input" />
              </div>
              <div>
                <label className="label">Metodo</label>
                <select name="method" className="select">
                  <option value="bonifico">Bonifico</option>
                  <option value="contanti">Contanti</option>
                  <option value="pos">POS</option>
                  <option value="altro">Altro</option>
                </select>
              </div>
              <div>
                <label className="label">Data</label>
                <input name="paid_on" type="date" defaultValue={todayInRome()} className="input" />
              </div>
              <div>
                <label className="label">Ricevuta</label>
                <input name="receipt_no" className="input" />
              </div>
              <div className="flex flex-col justify-end gap-2">
                <label className="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" name="mark_paid" defaultChecked className="checkbox" /> Pagato</label>
                <button type="submit" className="btn-primary btn-sm">Registra incasso</button>
              </div>
            </form>
          ) : null}
        </details>
      </div>
    );
  };

  return (
    <div>
      <Link href="/gestione/eventi" className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/50 hover:text-nero">
        <Icon name="arrow" className="rotate-180" /> Elenco eventi
      </Link>
      <PageHeader
        kicker="Gestione evento"
        title={event.title}
        intro={`${formatDateTime(event.start_at)}${event.location_name ? ` Â· ${event.location_name}` : ""}${Number(event.fee_cents || 0) > 0 ? ` Â· ${euro(event.fee_cents)}` : ""}`}
        actions={<Badge tone={event.status === "published" ? "ok" : event.status === "cancelled" ? "danger" : "warn"}>{event.status || "draft"}</Badge>}
      />
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok ? <Notice tone="ok" className="mb-6">Operazione completata ({ok}).</Notice> : null}

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="stat-card"><div className="stat-value">{confirmed.length}</div><div className="stat-label">Confermati</div></div>
        <div className="stat-card"><div className="stat-value">{waitlist.length}</div><div className="stat-label">In lista d&apos;attesa</div></div>
        <div className="stat-card"><div className="stat-value">{Number(event.max_participants || 0) > 0 ? event.max_participants : "âˆž"}</div><div className="stat-label">Posti disponibili</div></div>
        <div className="stat-card"><div className="stat-value">{cancelled.length}</div><div className="stat-label">Annullate</div></div>
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
        <section className="card">
          <h2 className="panel-title mb-4">Modifica evento</h2>
          <form action={saveEventAction} className="grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="event_id" value={event.$id} />
            <div className="sm:col-span-2">
              <label className="label">Titolo</label>
              <input name="title" defaultValue={event.title || ""} required className="input" />
            </div>
            <div>
              <label className="label">Tipo</label>
              <select name="type" defaultValue={event.type || "evento"} className="select">
                {["uscita", "gara", "evento", "riunione", "altro"].map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Stato</label>
              <select name="status" defaultValue={event.status || "draft"} className="select">
                <option value="draft">Bozza</option>
                <option value="published">Pubblicato</option>
                <option value="cancelled">Annullato</option>
              </select>
            </div>
            <div>
              <label className="label">Inizio</label>
              <input name="start_at" type="datetime-local" defaultValue={isoToLocalInput(event.start_at)} className="input" />
            </div>
            <div>
              <label className="label">Fine</label>
              <input name="end_at" type="datetime-local" defaultValue={isoToLocalInput(event.end_at)} className="input" />
            </div>
            <div>
              <label className="label">Apertura iscrizioni</label>
              <input name="reg_opens_at" type="datetime-local" defaultValue={isoToLocalInput(event.reg_opens_at)} className="input" />
            </div>
            <div>
              <label className="label">Chiusura iscrizioni</label>
              <input name="reg_closes_at" type="datetime-local" defaultValue={isoToLocalInput(event.reg_closes_at)} className="input" />
            </div>
            <div>
              <label className="label">Luogo</label>
              <input name="location_name" defaultValue={event.location_name || ""} className="input" />
            </div>
            <div>
              <label className="label">Indirizzo</label>
              <input name="address" defaultValue={event.address || ""} className="input" />
            </div>
            <div>
              <label className="label">Max partecipanti (0 = nessun limite)</label>
              <input name="max_participants" type="number" min={0} defaultValue={Number(event.max_participants || 0)} className="input" />
            </div>
            <div>
              <label className="label">Quota â‚¬</label>
              <input name="fee" defaultValue={(Number(event.fee_cents || 0) / 100).toFixed(2).replace(".", ",")} className="input" />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="waitlist_enabled" defaultChecked={event.waitlist_enabled !== false} className="checkbox" /> Lista d&apos;attesa</label>
            </div>
            <div className="sm:col-span-2">
              <label className="label">Descrizione</label>
              <textarea name="description" defaultValue={event.description || ""} className="textarea" />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Note pagamento</label>
              <input name="payment_note" defaultValue={event.payment_note || ""} className="input" />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Cambia copertina</label>
              <input name="cover" type="file" accept="image/*" className="input py-2" />
            </div>
            <div className="sm:col-span-2">
              <button type="submit" className="btn-primary">Salva modifiche <Icon name="check" /></button>
            </div>
          </form>
        </section>

        <section className="space-y-6">
          <div className="card">
            <h2 className="panel-title mb-4">Iscritti confermati</h2>
            {confirmed.length ? <div className="space-y-3">{confirmed.map(renderReg)}</div> : <p className="text-sm text-nero/55">Nessun iscritto confermato.</p>}
          </div>
          <div className="card">
            <h2 className="panel-title mb-4">Lista d&apos;attesa</h2>
            {waitlist.length ? <div className="space-y-3">{waitlist.map(renderReg)}</div> : <p className="text-sm text-nero/55">Nessuno in lista d&apos;attesa.</p>}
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


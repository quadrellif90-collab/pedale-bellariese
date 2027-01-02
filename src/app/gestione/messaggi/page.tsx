import { Badge, Icon, Notice, PageHeader, StatCard, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/data";
import { adminDeleteContactMessageAction, adminUpdateContactMessageAction } from "@/app/actions";
import { formatDateTime, getErrorMessage } from "@/lib/utils";
import { exportUrl } from "@/lib/exports";
import { param, sortRows } from "@/lib/list-filters";
import {
  CONTACT_MESSAGE_STATUSES,
  filterContactMessages,
  hasContactMessageFilters,
  normalizeContactMessageFilters,
} from "@/lib/message-filters";

export const dynamic = "force-dynamic";

export const metadata = { title: "Messaggi dal sito" };

const STATUS_LABEL: Record<string, string> = {
  nuovo: "Nuovo",
  letto: "Letto",
  archiviato: "Archiviato",
};

export default async function AdminContactMessagesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await requireStaffPage("content.manage");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const filters = normalizeContactMessageFilters({
    testo: typeof sp.testo === "string" ? sp.testo : "",
    stato: typeof sp.stato === "string" ? sp.stato : "",
  });
  let messages: any[] = [];
  let loadError = "";
  try {
    messages = await listAllDocs(COLLECTIONS.contactMessages, [], null, 2000);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  messages.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  const sort=param(sp,"sort")||"data",dir=param(sp,"dir")||"desc";
  const filtered = sortRows(filterContactMessages(messages, filters),sort,dir,(m,k)=>k==="nome"?m.name:k==="oggetto"?m.subject:k==="stato"?m.status||"nuovo":m.createdAt||"",["data","nome","oggetto","stato"],"data");
  const hasFilters = hasContactMessageFilters(filters);
  const counts = {
    nuovo: messages.filter((m) => (m.status || "nuovo") === "nuovo").length,
    letto: messages.filter((m) => m.status === "letto").length,
    archiviato: messages.filter((m) => m.status === "archiviato").length,
  };

  return (
    <div>
      <PageHeader
        kicker="Sito pubblico"
        title="Messaggi dal sito."
        intro="I messaggi inviati dal modulo contatti. Puoi segnarli come letti, archiviarli o eliminarli."
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok ? <Notice tone="ok" className="mb-6">Operazione completata ({ok}).</Notice> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Nuovi" value={String(counts.nuovo)} hint="Da leggere" />
        <StatCard label="Letti" value={String(counts.letto)} hint="In lavorazione" />
        <StatCard label="Archiviati" value={String(counts.archiviato)} hint={`${messages.length} messaggi totali`} />
      </div>

      <form method="get" className="card-flat mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_160px_160px_150px_auto]">
        <div>
          <label className="label" htmlFor="msg-q">Cerca</label>
          <input id="msg-q" name="testo" defaultValue={filters.q} className="input" placeholder="Nome, email, oggetto, messaggio" />
        </div>
        <div>
          <label className="label" htmlFor="msg-status">Stato</label>
          <select id="msg-status" name="stato" defaultValue={filters.status} className="select">
            <option value="">Tutti</option>
            {CONTACT_MESSAGE_STATUSES.map((status) => (
              <option key={status.value} value={status.value}>{status.label}</option>
            ))}
          </select>
        </div>
        <div><label className="label" htmlFor="msg-sort">Ordina per</label><select id="msg-sort" name="sort" defaultValue={sort} className="select"><option value="data">Data</option><option value="nome">Nome</option><option value="oggetto">Oggetto</option><option value="stato">Stato</option></select></div>
        <div><label className="label" htmlFor="msg-dir">Direzione</label><select id="msg-dir" name="dir" defaultValue={dir} className="select"><option value="asc">Crescente ↑</option><option value="desc">Decrescente ↓</option></select></div>
        <div className="flex flex-wrap items-end gap-2">
          <SubmitButton variant="dark"><Icon name="search" /> Filtra</SubmitButton>
          <a href="/gestione/messaggi" className="btn-ghost">Azzera filtri</a>
        </div>
      </form>

      <section className="card mt-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Messaggi ricevuti</h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60">{filtered.length} risultati</span>
            <a
              href={exportUrl("messaggi", "csv", { stato: filters.status, testo: filters.q })}
              className="btn-outline btn-sm"
            >
              <Icon name="download" /> CSV
            </a>
            <a
              href={exportUrl("messaggi", "xlsx", { stato: filters.status, testo: filters.q })}
              className="btn-outline btn-sm"
            >
              <Icon name="download" /> XLSX
            </a>
          </div>
        </div>
        {filtered.length ? (
          <div className="space-y-3">
            {filtered.map((m) => {
              const status = m.status || "nuovo";
              return (
                <article key={m.id} className="rounded-xl border border-nero/10 bg-paper/60 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="font-semibold">{m.subject || "Messaggio dal sito"}</div>
                      <div className="text-xs text-nero/65">{m.name || "—"}{m.email ? ` · ${m.email}` : ""}{m.phone ? ` · ${m.phone}` : ""} · {formatDateTime(m.createdAt)}</div>
                    </div>
                    <Badge tone={status === "nuovo" ? "warn" : status === "letto" ? "info" : "neutral"}>{STATUS_LABEL[status] || status}</Badge>
                  </div>
                  <p className="mt-3 whitespace-pre-line rounded-lg bg-white/70 px-4 py-3 text-sm leading-relaxed text-nero/75">{m.message || ""}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {m.email ? <a href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.subject || "Messaggio dal sito"}`)}`} className="btn-outline btn-sm"><Icon name="mail" /> Rispondi</a> : null}
                    <form action={adminUpdateContactMessageAction} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="message_id" value={m.id} />
                      <select name="status" defaultValue={status} className="select w-auto py-1.5 text-xs">
                        <option value="nuovo">Nuovo</option>
                        <option value="letto">Letto</option>
                        <option value="archiviato">Archiviato</option>
                      </select>
                      <SubmitButton variant="dark" className="btn-sm">Aggiorna stato</SubmitButton>
                    </form>
                    <form action={adminDeleteContactMessageAction} className="ml-auto">
                      <input type="hidden" name="message_id" value={m.id} />
                      <SubmitButton variant="ghost" className="btn-sm text-cyano-dark"><Icon name="trash" /> Elimina</SubmitButton>
                    </form>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-nero/65">
            {hasFilters ? "Nessun messaggio corrisponde ai filtri." : "Nessun messaggio ricevuto dal modulo contatti."}
          </p>
        )}
      </section>
    </div>
  );
}


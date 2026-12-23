import { Badge, Icon, Notice, PageHeader, StatCard } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase";
import { adminDeleteContactMessageAction, adminUpdateContactMessageAction } from "@/app/actions";
import { formatDateTime, getErrorMessage } from "@/lib/utils";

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
  let messages: any[] = [];
  let loadError = "";
  try {
    messages = await listAllDocs(COLLECTIONS.contactMessages, [], null, 2000);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  messages.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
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

      <section className="card mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Messaggi ricevuti</h2>
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/40">{messages.length} messaggi</span>
        </div>
        {messages.length ? (
          <div className="space-y-3">
            {messages.map((m) => {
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
                      <button type="submit" className="btn-dark btn-sm">Aggiorna stato</button>
                    </form>
                    <form action={adminDeleteContactMessageAction} className="ml-auto">
                      <input type="hidden" name="message_id" value={m.id} />
                      <button type="submit" className="btn-ghost btn-sm text-cyano-dark"><Icon name="trash" /> Elimina</button>
                    </form>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-nero/65">Nessun messaggio ricevuto dal modulo contatti.</p>
        )}
      </section>
    </div>
  );
}


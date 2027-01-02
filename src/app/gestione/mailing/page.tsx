import Link from "next/link";
import { Badge, Notice, PageHeader, StatCard } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/data";
import { formatDate, formatDateTime, getErrorMessage } from "@/lib/utils";
import { ListToolbar } from "@/components/ListToolbar";
import { matches, param, sortRows } from "@/lib/list-filters";


export const dynamic = "force-dynamic";

export const metadata = { title: "Mailing list" };

export default async function AdminMailingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await requireStaffPage("mailing.manage");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  let subscribers: any[] = [];
  let loadError = "";
  try {
    subscribers = await listAllDocs(COLLECTIONS.mailingSubscribers, [], null, 5000);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  subscribers.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  const confirmed = subscribers.filter((s) => s.status === "confermato");
  const pending = subscribers.filter((s) => s.status === "in_attesa");
  const unsubscribed = subscribers.filter((s) => s.status === "disiscritto");
  const q=param(sp,"q"),stato=param(sp,"stato"),origine=param(sp,"origine"),sort=param(sp,"sort")||"data",dir=param(sp,"dir")||"desc";
  const sources=[...new Set(subscribers.map(s=>s.source).filter(Boolean))];
  const visibleSubscribers=sortRows(subscribers.filter(s=>matches(q,s.firstName,s.lastName,s.email,s.source)&&(!stato||s.status===stato)&&(!origine||s.source===origine)),sort,dir,(s,k)=>k==="nome"?`${s.lastName||""} ${s.firstName||""}`:k==="email"?s.email:k==="stato"?s.status:s.createdAt||"",["data","nome","email","stato"],"data");

  return (
    <div>
      <PageHeader
        kicker="Mailing list"
        title="Iscritti e consensi."
        intro="La mailing list del club raccoglie chi si iscrive dal sito con doppio opt-in. È la base per newsletter e comunicazioni promozionali; i soci con consenso marketing vengono inclusi automaticamente nelle campagne."
        actions={<Link href="/gestione/comunicazioni" className="btn-primary btn-sm">Scrivi una newsletter</Link>}
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Iscritti confermati" value={String(confirmed.length)} hint="Ricevono newsletter e campagne marketing" />
        <StatCard label="In attesa di conferma" value={String(pending.length)} hint="Hanno ricevuto l'email di conferma" />
        <StatCard label="Disiscritti" value={String(unsubscribed.length)} hint="Consenso revocato o disiscrizione" />
      </div>

      <div className="mt-8"><ListToolbar action="/gestione/mailing" q={q} placeholder="Cerca nome, email…" fields={[{name:"stato",label:"Stato",value:stato,options:[{value:"confermato",label:"Confermato"},{value:"in_attesa",label:"In attesa"},{value:"disiscritto",label:"Disiscritto"}]},{name:"origine",label:"Origine",value:origine,options:sources.map(v=>({value:v,label:v}))}]} sort={sort} dir={dir} sortOptions={[{value:"data",label:"Iscrizione"},{value:"nome",label:"Nome"},{value:"email",label:"Email"},{value:"stato",label:"Stato"}]} total={subscribers.length} shown={visibleSubscribers.length}/></div>
      <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <section className="card">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="panel-title">Iscritti</h2>
            <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60">{visibleSubscribers.length} di {subscribers.length} contatti</span>
          </div>
          {visibleSubscribers.length ? (
            <div className="table-wrap">
              <table className="table-pb">
                <thead>
                  <tr>
                    <th>Contatto</th>
                    <th>Stato</th>
                    <th>Origine</th>
                    <th>Iscrizione</th>
                    <th>Conferma</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleSubscribers.slice(0, 300).map((s) => (
                    <tr key={s.id}>
                      <td>
                        <div className="font-semibold">{s.firstName ? `${s.firstName} ` : ""}{s.lastName || ""}{!s.firstName && !s.lastName ? "—" : ""}</div>
                        <div className="text-xs text-nero/65">{s.email}</div>
                      </td>
                      <td><Badge tone={s.status === "confermato" ? "ok" : s.status === "in_attesa" ? "warn" : "neutral"}>{s.status || "—"}</Badge></td>
                      <td className="text-xs text-nero/60">{s.source || "—"}</td>
                      <td className="whitespace-nowrap text-xs text-nero/65">{formatDate(s.createdAt)}</td>
                      <td className="whitespace-nowrap text-xs text-nero/65">{s.confirmedAt ? formatDateTime(s.confirmedAt) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-10 text-center text-sm text-nero/65">
              Nessun iscritto alla mailing list. Il modulo di iscrizione è nel footer del sito e nella pagina Contatti.
            </div>
          )}
        </section>

        <aside className="space-y-5">
          <div className="card-dark">
            <div className="kicker mb-2">Newsletter senza rischi</div>
            <div className="font-display text-3xl font-bold uppercase leading-none">Doppio opt-in, sempre.</div>
            <p className="mt-3 text-sm leading-relaxed text-paper/65">
              Ogni iscritto conferma via email e può disiscriversi con un clic. Nelle campagne marketing inseriamo automaticamente il link di disiscrizione e gli header List-Unsubscribe; il tracciamento aperture non è necessario.
            </p>
          </div>
          <div className="card-flat text-sm leading-relaxed text-nero/65">
            <div className="eyebrow mb-2">Soci e mailing list</div>
            <p>
              I soci attivi con consenso marketing vengono inclusi nelle campagne inviate a «Soci + mailing list». Chi non è socio entra solo tramite questo modulo pubblico con doppio opt-in. Per modificare le preferenze di un socio, apri la sua scheda dalla sezione <Link href="/gestione/soci" className="font-semibold text-nero underline underline-offset-2">Soci</Link>.
            </p>
          </div>
          <div className="card-flat text-xs leading-relaxed text-nero/65">
            <div className="eyebrow mb-2">Stato email</div>
            Le email partono tramite il provider configurato (SendGrid o Brevo). Se la chiave API o il mittente non sono configurati, le consegne restano in coda e vengono segnalate in Comunicazioni → Consegne da controllare. Configura mittente e chiave in <Link href="/gestione/impostazioni" className="font-semibold text-nero underline underline-offset-2">Impostazioni</Link> e nelle variabili d'ambiente dell'hosting.
          </div>
        </aside>
      </div>
    </div>
  );
}


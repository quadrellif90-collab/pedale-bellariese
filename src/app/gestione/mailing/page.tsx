import Link from "next/link";
import { Badge, Notice, PageHeader, StatCard } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { listAllRows } from "@/lib/appwrite/server";
import { formatDate, formatDateTime, getErrorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Mailing list" };

export default async function AdminMailingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await requireStaffPage("mailing.manage");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  let subscribers: any[] = [];
  let loadError = "";
  try {
    subscribers = await listAllRows("mailing_subscribers", [], 5000);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  subscribers.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
  const confirmed = subscribers.filter((s) => s.status === "confermato");
  const pending = subscribers.filter((s) => s.status === "in_attesa");
  const unsubscribed = subscribers.filter((s) => s.status === "disiscritto");

  return (
    <div>
      <PageHeader
        kicker="Mailing list"
        title="Iscritti e consensi."
        intro="La mailing list del club raccoglie chi si iscrive dal sito con doppio opt-in. Ãˆ la base per newsletter e comunicazioni promozionali; i soci con consenso marketing vengono inclusi automaticamente nelle campagne."
        actions={<Link href="/gestione/comunicazioni" className="btn-primary btn-sm">Scrivi una newsletter</Link>}
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Iscritti confermati" value={String(confirmed.length)} hint="Ricevono newsletter e campagne marketing" />
        <StatCard label="In attesa di conferma" value={String(pending.length)} hint="Hanno ricevuto l'email di conferma" />
        <StatCard label="Disiscritti" value={String(unsubscribed.length)} hint="Consenso revocato o disiscrizione" />
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <section className="card">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="panel-title">Iscritti</h2>
            <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/40">{subscribers.length} contatti</span>
          </div>
          {subscribers.length ? (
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
                  {subscribers.slice(0, 300).map((s) => (
                    <tr key={s.$id}>
                      <td>
                        <div className="font-semibold">{s.first_name ? `${s.first_name} ` : ""}{s.last_name || ""}{!s.first_name && !s.last_name ? "â€”" : ""}</div>
                        <div className="text-xs text-nero/50">{s.email}</div>
                      </td>
                      <td><Badge tone={s.status === "confermato" ? "ok" : s.status === "in_attesa" ? "warn" : "neutral"}>{s.status || "â€”"}</Badge></td>
                      <td className="text-xs text-nero/60">{s.source || "â€”"}</td>
                      <td className="whitespace-nowrap text-xs text-nero/55">{formatDate(s.created_at)}</td>
                      <td className="whitespace-nowrap text-xs text-nero/55">{s.confirmed_at ? formatDateTime(s.confirmed_at) : "â€”"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-10 text-center text-sm text-nero/55">
              Nessun iscritto alla mailing list. Il modulo di iscrizione Ã¨ nel footer del sito e nella pagina Contatti.
            </div>
          )}
        </section>

        <aside className="space-y-5">
          <div className="card-dark">
            <div className="kicker mb-2">Newsletter senza rischi</div>
            <div className="font-display text-3xl font-bold uppercase leading-none">Doppio opt-in, sempre.</div>
            <p className="mt-3 text-sm leading-relaxed text-paper/65">
              Ogni iscritto conferma via email e puÃ² disiscriversi con un clic. Nelle campagne marketing inseriamo automaticamente il link di disiscrizione e gli header List-Unsubscribe; il tracciamento aperture non Ã¨ necessario.
            </p>
          </div>
          <div className="card-flat text-sm leading-relaxed text-nero/65">
            <div className="eyebrow mb-2">Soci e mailing list</div>
            <p>
              I soci attivi con consenso marketing vengono inclusi nelle campagne inviate a Â«Soci + mailing listÂ». Chi non Ã¨ socio entra solo tramite questo modulo pubblico con doppio opt-in. Per modificare le preferenze di un socio, apri la sua scheda dalla sezione <Link href="/gestione/soci" className="font-semibold text-nero underline underline-offset-2">Soci</Link>.
            </p>
          </div>
          <div className="card-flat text-xs leading-relaxed text-nero/55">
            <div className="eyebrow mb-2">Stato email</div>
            Le email partono tramite Brevo. Se la chiave API o il mittente non sono configurati, le consegne restano in coda e vengono segnalate in Comunicazioni â†’ Consegne da controllare. Configura mittente e chiave in <Link href="/gestione/impostazioni" className="font-semibold text-nero underline underline-offset-2">Impostazioni</Link> e nelle variabili d&apos;ambiente dell&apos;hosting.
          </div>
        </aside>
      </div>
    </div>
  );
}


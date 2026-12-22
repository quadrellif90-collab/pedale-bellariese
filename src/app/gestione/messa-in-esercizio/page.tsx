import Link from "next/link";
import { headers } from "next/headers";
import { Badge, Icon, Notice, PageHeader, StatCard } from "@/components/ui";
import { logAudit } from "@/lib/audit";
import { requireStaffPage } from "@/lib/auth";
import { collectSetup } from "@/lib/setup";
import { SETUP_STEPS, setupSummary, type SetupItem, type SetupState } from "@/lib/setup-check";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Messa in esercizio" };

const STATE_LABEL: Record<SetupState, string> = { ok: "Pronto", warn: "Da controllare", todo: "Da fare" };
const STATE_TONE: Record<SetupState, string> = { ok: "ok", warn: "warn", todo: "danger" };

function CheckItem({ item }: { item: SetupItem }) {
  return (
    <div className="rounded-xl border border-nero/10 bg-paper/60 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="text-sm font-semibold">{item.title}</div>
        <Badge tone={STATE_TONE[item.state]}>{STATE_LABEL[item.state]}</Badge>
      </div>
      <div className="mt-1 break-words text-xs text-nero/60">{item.detail}</div>
      {item.hint ? <p className="mt-2 text-xs leading-relaxed text-nero/65">{item.hint}</p> : null}
      {item.href || item.external ? (
        <div className="mt-3 flex flex-wrap gap-4">
          {item.href ? (
            <Link href={item.href} className="text-xs font-bold uppercase tracking-[0.1em] text-nero underline decoration-cyano decoration-2 underline-offset-4 hover:text-cyano-dark">
              Apri
            </Link>
          ) : null}
          {item.external ? (
            <a
              href={item.external}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-[0.1em] text-nero underline decoration-cyano decoration-2 underline-offset-4 hover:text-cyano-dark"
            >
              Apri sito <Icon name="external" className="h-3.5 w-3.5" />
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export default async function SetupPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireStaffPage("settings.manage");
  const verify = sp.verifica === "1";
  const h = await headers();
  const host = (h.get("x-forwarded-host") || h.get("host") || "").split(",")[0].trim().toLowerCase();
  const { env, live, items } = await collectSetup({ verify, currentHost: host });
  const summary = setupSummary(items);

  if (verify) {
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "sistema.verifica-fase0",
      entityType: "system",
      entityId: "messa-in-esercizio",
      summary: `Verifica messa in esercizio: ${summary.ok} pronti, ${summary.warn} da controllare, ${summary.todo} da fare`,
    }).catch(() => undefined);
  }

  return (
    <div>
      <PageHeader
        kicker="Fase 0"
        title="Messa in esercizio."
        intro="I passi per mettere il gestionale in funzione, con lo stato di ciò che è pronto e di ciò che manca. I controlli dal vivo leggono Firestore, il bucket dell'archivio file, Cloud Scheduler e Telegram senza modificare dati."
        actions={
          <>
            <Link href="/gestione/messa-in-esercizio?verifica=1" className="btn-primary btn-sm">
              <Icon name="check" /> Esegui verifica
            </Link>
            <Link href="/gestione/impostazioni#sistema" className="btn-outline btn-sm">
              <Icon name="settings" /> Sistema
            </Link>
          </>
        }
      />

      {verify ? (
        live.error && live.collectionsTotal === 0 ? (
          <Notice tone="warn" className="mb-6">
            Verifica incompleta: {live.error}
          </Notice>
        ) : (
          <Notice tone="ok" className="mb-6">
            Verifica eseguita: {summary.ok} controlli pronti, {summary.warn} da controllare, {summary.todo} da fare.
          </Notice>
        )
      ) : (
        <Notice tone="info" className="mb-6">
          Lo stato di Firestore, dell'archivio file, di Cloud Scheduler e di Telegram si legge solo premendo «Esegui verifica». Le chiavi non si inseriscono da qui: si impostano nelle variabili d'ambiente dell'hosting, mai nel repository.
        </Notice>
      )}

      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <StatCard label="Pronti" value={summary.ok} hint="Controlli superati" />
        <StatCard label="Da controllare" value={summary.warn} hint="Funziona, ma va completato o verificato a mano" />
        <StatCard label="Da fare" value={summary.todo} hint="Manca un passaggio della Fase 0" />
      </div>

      {summary.manual > 0 ? (
        <p className="mb-8 text-xs text-nero/65">
          Verifiche manuali da confermare a mano, non conteggiate sopra: {summary.manual}. Sono il backup (passo 5) e lo stato di operatori e MFA (passo 3).
        </p>
      ) : null}

      {summary.done ? (
        <Notice tone="ok" className="mb-8">
          Fase 0 completata: puoi passare alla Fase 1 e oltre. Le verifiche dal vivo restano utili dopo ogni modifica di configurazione.
        </Notice>
      ) : null}

      <div className="space-y-6">
        {SETUP_STEPS.map((step) => {
          const stepItems = items.filter((i) => i.step === step.id);
          const stepTodo = stepItems.some((i) => i.state === "todo");
          const stepWarn = stepItems.some((i) => i.state === "warn");
          return (
            <section key={step.id} className="card">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="kicker mb-1">Passo {step.id}</div>
                  <h2 className="panel-title">{step.title}</h2>
                  <p className="mt-1 text-sm text-nero/65">{step.intro}</p>
                </div>
                <Badge tone={stepTodo ? "danger" : stepWarn ? "warn" : "ok"}>
                  {stepTodo ? "Da completare" : stepWarn ? "Da controllare" : "Pronto"}
                </Badge>
              </div>
              <div className="grid gap-3 lg:grid-cols-2">
                {stepItems.map((item) => (
                  <CheckItem key={item.id} item={item} />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <section className="card mt-8">
        <h2 className="panel-title mb-3">Come funziona la verifica</h2>
        <ul className="space-y-2 text-sm leading-relaxed text-nero/60">
          <li>
            <strong className="text-nero">Chiavi</strong>: Project ID, API key, APP_URL, BOOTSTRAP_ADMIN_EMAIL, SendGrid e Telegram vengono letti dalle variabili d'ambiente; cambiandole serve un riavvio o una nuova distribuzione.
          </li>
          <li>
            <strong className="text-nero">Firebase</strong>: la verifica conta le {live.collectionsTotal || "tutte le"} collezioni dello schema, gli amministratori e i soci.
          </li>
          <li>
            <strong className="text-nero">Archivio file (API S3)</strong>: con le variabili <code>S3_*</code> configurate viene eseguito HeadBucket; il controllo verifica l&apos;accesso, non la visibilità pubblica del bucket. Conferma nel pannello del provider che il bucket sia privato.
          </li>
          <li>
            <strong className="text-nero">Cloud Scheduler</strong>: viene letto lo stato reale del job (active, paused, deploy_in_corso, non_distribuita, errore) e salvato in Impostazioni → Sistema.
          </li>
          <li>
            <strong className="text-nero">Regole e indici</strong>: l&apos;API Firebase Rules dice se le regole Firestore sono attive e se coincidono con i file del repository.
          </li>
          <li>
            <strong className="text-nero">Telegram</strong>: con il token si chiama <code>getMe</code> per confermare il bot; i dati del bot non vengono salvati oltre al nome.
          </li>
          <li>
            <strong className="text-nero">Registro attività </strong>: ogni verifica lascia una voce con il numero di controlli pronti, da controllare e da fare.
          </li>
        </ul>
        <p className="mt-4 text-xs text-nero/65">
          Ultima verifica: {verify ? formatDateTime(new Date().toISOString()) : "non eseguita in questa pagina"} · Progetto Firebase: <code className="break-all">{env.projectId}</code>
        </p>
      </section>
    </div>
  );
}


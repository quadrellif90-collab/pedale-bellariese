import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { EnrollmentFormEditor, type EnrollmentFormEditorInitial } from "@/components/client/EnrollmentFormEditor";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, getDoc, listAllDocs, where } from "@/lib/firebase";
import { answersList, parseCustomFields } from "@/lib/event-custom-fields";
import { parseEnrollmentConsents } from "@/lib/enrollment-forms";
import { deleteEnrollmentFormAction } from "@/app/actions";
import { getSeasonSettings } from "@/lib/seasons-server";
import { formatDate, formatDateTime, getErrorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Modulo iscrizione" };

export default async function EnrollmentFormAdminPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  await requireStaffPage("members.write");
  const isNew = id === "nuova";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  let form: any = null;
  let loadError = "";
  let events: any[] = [];
  let submissions: any[] = [];
  try {
    const [loadedForm, loadedEvents, loadedSubmissions] = await Promise.all([
      isNew ? Promise.resolve(null) : getDoc(COLLECTIONS.enrollmentForms, id),
      listAllDocs(COLLECTIONS.events, [], null, 500),
      isNew ? Promise.resolve([]) : listAllDocs(COLLECTIONS.enrollmentSubmissions, [where("formId", "==", id)], null, 500),
    ]);
    form = loadedForm;
    events = loadedEvents;
    submissions = loadedSubmissions;
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  if (!isNew && !form) notFound();
  events.sort((a, b) => String(b.startAt || "").localeCompare(String(a.startAt || "")));
  submissions.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  const defaultSeasonYear = (await getSeasonSettings()).activeYear;
  const consents = parseEnrollmentConsents(form?.consents);
  const customFields = parseCustomFields(form?.customFields);
  const initial: EnrollmentFormEditorInitial = {
    id: form?.id || undefined,
    title: String(form?.title || ""),
    slug: String(form?.slug || ""),
    description: String(form?.description || ""),
    seasonYear: Number(form?.seasonYear || defaultSeasonYear),
    eventId: String(form?.eventId || ""),
    active: isNew ? true : form?.active !== false,
    consents,
    customFields,
  };
  const eventOptions = events.map((event) => ({
    id: String(event.id),
    label: `${event.title || "Evento"}${event.startAt ? ` · ${formatDate(event.startAt)}` : ""}`,
  }));
  const sharePath = form?.slug ? `/iscrizione/${form.slug}` : "";

  return (
    <div>
      <Link
        href="/gestione/iscrizioni"
        className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
      >
        <Icon name="arrow" className="rotate-180" /> Moduli di iscrizione
      </Link>
      <PageHeader
        kicker={isNew ? "Nuovo modulo" : "Modulo di iscrizione"}
        title={isNew ? "Nuovo modulo." : String(form?.title || "Modulo")}
        intro={
          isNew
            ? "Scegli titolo, stagione, consensi e campi: dopo il salvataggio ottieni il link pubblico da condividere."
            : "Modifica i dati del modulo pubblico, i consensi e i campi personalizzati. Le richieste già ricevute restano archiviate."
        }
        actions={
          form?.slug ? (
            <a href={sharePath} target="_blank" rel="noopener noreferrer" className="btn-primary btn-sm">
              <Icon name="external" /> Apri modulo pubblico
            </a>
          ) : null
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {ok === "salvato" ? <Notice tone="ok" className="mb-6">Modulo salvato.</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}

      {form?.slug ? (
        <div className="card-flat mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="eyebrow mb-1">Link pubblico da condividere</div>
            <code className="block break-all rounded-lg bg-nero/5 px-3 py-2 text-sm font-semibold text-nero">{sharePath}</code>
            <p className="hint">Chiunque abbia il link può compilare il modulo; ogni invio crea una richiesta in attesa di approvazione.</p>
          </div>
          <a href={sharePath} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm">
            <Icon name="external" /> Apri nel browser
          </a>
        </div>
      ) : null}

      <section className="card">
        <h2 className="panel-title mb-5">{isNew ? "Dati del modulo" : "Modifica modulo"}</h2>
        <EnrollmentFormEditor initial={initial} eventOptions={eventOptions} defaultSeasonYear={defaultSeasonYear} />
      </section>

      {!isNew && form ? (
        <>
          <section className="card mt-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="panel-title">Richieste ricevute</h2>
              <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/40">{submissions.length} richieste</span>
            </div>
            {submissions.length ? (
              <div className="space-y-3">
                {submissions.map((row) => {
                  const answerEntries = answersList(customFields, row.answers);
                  const acceptedConsents = (Array.isArray(row.consents) ? row.consents : [])
                    .filter((consent: any) => consent?.accepted)
                    .map((consent: any) => `${consent.text} (v${consent.version || "1.0"})`);
                  return (
                    <div key={row.id} className="rounded-xl border border-nero/10 bg-paper/60 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="font-mono text-sm font-semibold">{row.requestNumber || "—"}</div>
                          <div className="mt-0.5 text-sm font-semibold">
                            {row.memberId ? (
                              <Link href={`/gestione/soci/${row.memberId}`} className="hover:underline">{row.memberName || "Socio"}</Link>
                            ) : (
                              row.memberName || "—"
                            )}
                          </div>
                          <div className="text-xs text-nero/65">{row.email || "—"} · {formatDateTime(row.createdAt)} · IP {row.ip || "—"}</div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <Badge tone={row.status === "in_attesa" ? "warn" : "neutral"}>{row.status || "in_attesa"}</Badge>
                          {row.isMinor ? <Badge tone="info">Minorenne</Badge> : null}
                        </div>
                      </div>
                      {answerEntries.length ? (
                        <ul className="mt-2 space-y-0.5 text-xs text-nero/70">
                          {answerEntries.map((answer) => (
                            <li key={answer.id}><span className="font-semibold text-nero/85">{answer.label}:</span> {answer.value}</li>
                          ))}
                        </ul>
                      ) : null}
                      {acceptedConsents.length ? (
                        <div className="mt-2 text-xs leading-relaxed text-nero/60">
                          <span className="font-semibold text-nero/80">Consensi accettati:</span> {acceptedConsents.join(" · ")}
                        </div>
                      ) : null}
                      {row.signatureName ? (
                        <div className="mt-1 text-xs text-nero/55">Firma salvata: {row.signatureName} (spazio privato documents/)</div>
                      ) : null}
                      {row.memberId ? (
                        <div className="mt-3">
                          <Link href={`/gestione/soci/${row.memberId}`} className="btn-outline btn-sm">Scheda socio <Icon name="arrow" /></Link>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-8 text-center text-sm text-nero/65">
                Nessuna richiesta ricevuta per questo modulo.
              </div>
            )}
          </section>

          <details className="card mt-8">
            <summary className="cursor-pointer list-none">
              <span className="panel-title text-2xl">Elimina modulo</span>
              <span className="mt-1 block text-sm text-nero/65">Il link pubblico smette di funzionare; le richieste già ricevute restano nello storico e nelle schede socio.</span>
            </summary>
            <form action={deleteEnrollmentFormAction} className="mt-4">
              <input type="hidden" name="form_id" value={form.id} />
              <SubmitButton variant="danger" className="btn-sm"><Icon name="trash" /> Elimina modulo</SubmitButton>
            </form>
          </details>
        </>
      ) : null}
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BrandMark, Icon, Notice } from "@/components/ui";
import { EnrollmentPublicForm } from "@/components/client/EnrollmentPublicForm";
import { getSiteSettings } from "@/lib/content";
import { COLLECTIONS, listDocs, where } from "@/lib/firebase";
import { parseCustomFields } from "@/lib/event-custom-fields";
import { parseEnrollmentConsents } from "@/lib/enrollment-forms";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const form = (await listDocs(COLLECTIONS.enrollmentForms, [where("slug", "==", slug)], null, 1).catch(() => []))[0];
  return { title: form?.title ? `${form.title} · Iscrizione` : "Iscrizione" };
}

export default async function EnrollmentPublicPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const form = (await listDocs(COLLECTIONS.enrollmentForms, [where("slug", "==", slug)], null, 1).catch(() => []))[0];
  if (!form) notFound();
  const settings = await getSiteSettings();
  const inviata = typeof sp.inviata === "string" ? sp.inviata.slice(0, 40) : "";
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const consents = parseEnrollmentConsents(form.consents);
  const customFields = parseCustomFields(form.customFields);
  const clubName = settings.club_name || "Pedale Bellariese";

  const brandHeader = (
    <div className="flex flex-wrap items-center gap-3">
      <BrandMark />
      <span className="hidden h-8 w-px bg-nero/15 sm:block" aria-hidden="true" />
      <span className="text-xs font-bold uppercase tracking-[0.16em] text-nero/60">{clubName}</span>
    </div>
  );

  if (inviata) {
    return (
      <div className="bg-cream">
        <section className="border-b border-nero/10">
          <div className="container-pb py-6">{brandHeader}</div>
        </section>
        <div className="container-pb py-12 sm:py-16">
          <div className="mx-auto max-w-2xl">
            <div className="card-dark">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-cyano/15 text-cyano">
                <Icon name="check" className="h-6 w-6" />
              </div>
              <div className="kicker mb-2 text-cyano">Richiesta inviata</div>
              <h1 className="display text-4xl text-paper sm:text-5xl">Iscrizione inviata.</h1>
              <p className="mt-4 text-sm leading-relaxed text-paper/70">
                Abbiamo ricevuto la richiesta di iscrizione a {clubName}. Conserva il numero di richiesta per qualsiasi
                comunicazione con la segreteria.
              </p>
              <div className="mt-6 rounded-2xl border border-paper/15 bg-white/[0.05] px-5 py-4">
                <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-paper/60">Numero richiesta</div>
                <div className="enrollment-request-number mt-1 text-paper">{inviata}</div>
              </div>
            </div>

            <div className="card-flat mt-6 space-y-4">
              <h2 className="panel-title text-2xl">Cosa succede ora</h2>
              <ul className="space-y-3 text-sm leading-relaxed text-nero/75">
                <li className="flex gap-2.5">
                  <Icon name="check" className="mt-0.5 text-cyano-dark" />
                  <span>La segreteria controlla i dati, i consensi e la firma della richiesta.</span>
                </li>
                <li className="flex gap-2.5">
                  <Icon name="check" className="mt-0.5 text-cyano-dark" />
                  <span>Quando l&apos;iscrizione viene approvata ricevi un&apos;email di conferma all&apos;indirizzo indicato.</span>
                </li>
                <li className="flex gap-2.5">
                  <Icon name="check" className="mt-0.5 text-cyano-dark" />
                  <span>Porta con te il certificato medico valido per l&apos;attività sportiva e regola la quota secondo le istruzioni del club.</span>
                </li>
              </ul>
              {settings.membership_note || settings.payment_instructions ? (
                <div className="rounded-xl border border-nero/10 bg-white/60 p-4 text-sm leading-relaxed text-nero/70">
                  {settings.membership_note ? <div className="font-semibold text-nero">{settings.membership_note}</div> : null}
                  {settings.payment_instructions ? <p className="mt-1">{settings.payment_instructions}</p> : null}
                  {settings.iban ? (
                    <p className="mt-2 break-all font-mono text-[13px] text-nero">
                      IBAN {settings.iban}
                      {settings.iban_holder ? ` · ${settings.iban_holder}` : ""}
                    </p>
                  ) : null}
                </div>
              ) : null}
              <div className="flex flex-wrap gap-3 pt-1">
                <Link href="/" className="btn-primary btn-sm">Torna alla home</Link>
                {settings.email ? (
                  <a href={`mailto:${settings.email}`} className="btn-outline btn-sm">Scrivi alla segreteria</a>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const closed = form.active === false;

  return (
    <div className="bg-cream">
      <section className="border-b border-nero/10">
        <div className="container-pb py-6">{brandHeader}</div>
      </section>
      <section className="border-b border-nero/10">
        <div className="container-pb grid gap-8 py-10 sm:py-14 lg:grid-cols-[1.15fr_0.85fr] lg:items-end">
          <div>
            <div className="kicker mb-3">Modulo di iscrizione · Stagione {form.seasonYear || ""}</div>
            <h1 className="display text-4xl sm:text-6xl">{form.title || "Iscrizione"}</h1>
            {form.description ? (
              <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-nero/70">{form.description}</p>
            ) : null}
            {form.eventTitle ? (
              <p className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-nero/75">
                <Icon name="flag" className="text-cyano-dark" /> {form.eventTitle}
              </p>
            ) : null}
          </div>
          <div className="card-dark">
            <div className="kicker mb-2">Prima di iniziare</div>
            <p className="text-sm leading-relaxed text-paper/70">
              Servono i dati anagrafici, il codice fiscale, i consensi e la firma. Per i minorenni vanno indicati anche i dati
              dei tutori (genitore o tutore legale).
            </p>
            {settings.membership_note ? (
              <div className="mt-4 rounded-xl border border-paper/15 bg-white/[0.04] px-4 py-3 text-sm text-paper">
                {settings.membership_note}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <div className="container-pb grid gap-8 py-10 sm:py-14 lg:grid-cols-[1fr_320px] lg:items-start">
        <div>
          {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
          {closed ? (
            <div className="card-flat text-center">
              <div className="kicker mb-2">Iscrizioni chiuse</div>
              <h2 className="display text-3xl">Questo modulo non è al momento attivo.</h2>
              <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-nero/65">
                Per informazioni sulla stagione {form.seasonYear || "in corso"} scrivi alla segreteria del club.
              </p>
              {settings.email ? (
                <a href={`mailto:${settings.email}`} className="btn-primary btn-sm mt-5">{settings.email}</a>
              ) : null}
            </div>
          ) : (
            <EnrollmentPublicForm
              slug={form.slug || slug}
              consents={consents}
              customFields={customFields}
            />
          )}
        </div>
        <aside className="space-y-4 lg:sticky lg:top-24">
          <div className="card-flat">
            <div className="eyebrow mb-2">Il club</div>
            <div className="font-display text-2xl font-bold uppercase leading-none text-nero">{clubName}</div>
            <div className="mt-3 space-y-2 text-sm leading-relaxed text-nero/65">
              {settings.address ? <p>{settings.address}</p> : null}
              {settings.email ? (
                <p>
                  <a href={`mailto:${settings.email}`} className="font-semibold text-nero underline underline-offset-2">{settings.email}</a>
                </p>
              ) : null}
              {settings.phone ? <p>{settings.phone}</p> : null}
            </div>
          </div>
          {settings.payment_instructions || settings.iban ? (
            <div className="card-flat text-sm leading-relaxed text-nero/65">
              <div className="eyebrow mb-2">Quota e pagamento</div>
              {settings.payment_instructions ? <p>{settings.payment_instructions}</p> : null}
              {settings.iban ? (
                <p className="mt-2 break-all font-mono text-[12px] text-nero">
                  IBAN {settings.iban}
                  {settings.iban_holder ? ` · ${settings.iban_holder}` : ""}
                </p>
              ) : null}
            </div>
          ) : null}
          <div className="card-flat text-xs leading-relaxed text-nero/60">
            I dati inviati servono alla segreteria per gestire l&apos;iscrizione. I consensi sono registrati con testo, versione,
            data, ora e IP. Vedi la <Link href="/privacy" className="font-semibold text-nero underline underline-offset-2">privacy policy</Link>.
          </div>
        </aside>
      </div>
    </div>
  );
}

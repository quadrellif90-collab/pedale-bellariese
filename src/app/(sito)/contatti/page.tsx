import Link from "next/link";
import { Notice, Icon, SectionHead, SubmitButton } from "@/components/ui";
import { getSiteSettings } from "@/lib/content";
import { contactAction, subscribeMailingAction } from "@/app/actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Contatti" };

export default async function ContactPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const settings = await getSiteSettings();
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const mailing = typeof sp.mailing === "string" ? sp.mailing : "";

  const mailingMsg =
    mailing === "confermato"
      ? { tone: "ok", text: "Iscrizione confermata! Benvenuto nella mailing list del Pedale." }
      : mailing === "conferma-inviata"
        ? { tone: "ok", text: "Ti abbiamo inviato una email: conferma l'iscrizione con il link." }
        : mailing === "gia-iscritto"
          ? { tone: "info", text: "Questa email è già iscritta alla mailing list." }
          : mailing === "token-non-valido"
            ? { tone: "error", text: "Link di conferma non valido o già utilizzato." }
            : mailing === "conferma-non-inviata"
              ? { tone: "warn", text: "Iscrizione registrata, ma non è stato possibile inviare l'email di conferma. Riprova più tardi o scrivici." }
              : mailing.startsWith("errore")
                ? { tone: "error", text: "Iscrizione non riuscita: controlla i dati e riprova." }
                : null;

  return (
    <div className="container-pb py-14 sm:py-20">
      <SectionHead kicker="Contatti" title="Parliamone." intro="Domande sul club, sulle uscite, sul tesseramento o sul sito? Scrivici: risponde la segreteria." />
      {ok === "messaggio-inviato" ? <Notice tone="ok" className="mb-6">Messaggio inviato. Ti risponderemo il prima possibile.</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {mailingMsg ? <Notice tone={mailingMsg.tone} className="mb-6">{mailingMsg.text}</Notice> : null}

      <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr]">
        <form action={contactAction} className="card space-y-4">
          <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="c-name">Nome e cognome *</label>
              <input id="c-name" name="name" required className="input" autoComplete="name" />
            </div>
            <div>
              <label className="label" htmlFor="c-email">Email *</label>
              <input id="c-email" name="email" type="email" required className="input" autoComplete="email" />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="c-phone">Telefono</label>
              <input id="c-phone" name="phone" className="input" autoComplete="tel" />
            </div>
            <div>
              <label className="label" htmlFor="c-subject">Argomento</label>
              <select id="c-subject" name="subject" className="select">
                <option>Informazioni generali</option>
                <option>Voglio iscrivermi</option>
                <option>Uscite e allenamenti</option>
                <option>Tesseramento</option>
                <option>Vestiario</option>
                <option>Eventi e gare</option>
                <option>Problema con l'area soci</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="c-message">Messaggio *</label>
            <textarea id="c-message" name="message" required minLength={10} rows={6} className="textarea" placeholder="Scrivi qui la tua richiesta…" />
          </div>
          <p className="text-xs leading-relaxed text-nero/65">
            Inviando il modulo accetti il trattamento dei dati per rispondere alla richiesta. Vedi la <Link href="/privacy" className="font-semibold text-nero underline underline-offset-2">privacy policy</Link>.
          </p>
          <SubmitButton variant="primary">Invia messaggio <Icon name="send" /></SubmitButton>
        </form>

        <div className="space-y-5">
          <div className="card-dark">
            <div className="kicker mb-2">ASD Pedale Bellariese</div>
            <div className="space-y-3 text-sm text-paper/75">
              <div className="flex items-start gap-3"><Icon name="flag" className="mt-0.5 text-cyano-dark" /><span>{settings.address || settings.city}</span></div>
              {settings.email ? (
                <div className="flex items-start gap-3">
                  <Icon name="mail" className="mt-0.5 text-cyano-dark" />
                  <a href={`mailto:${settings.email}`} className="underline decoration-cyano/60 underline-offset-4 hover:text-paper">{settings.email}</a>
                </div>
              ) : null}
              {settings.phone ? <div className="flex items-start gap-3"><Icon name="user" className="mt-0.5 text-cyano-dark" /><span>{settings.phone}</span></div> : null}
              <div className="flex items-start gap-3"><Icon name="clock" className="mt-0.5 text-cyano-dark" /><span>{settings.weekly_ride || "Uscite domenicali in gruppo"}</span></div>
            </div>
            {settings.instagram || settings.facebook || settings.strava || settings.youtube ? (
              <div className="mt-5 flex flex-wrap gap-2">
                {settings.instagram ? <a href={settings.instagram} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm border-paper/25 text-paper hover:bg-paper hover:text-nero">Instagram</a> : null}
                {settings.facebook ? <a href={settings.facebook} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm border-paper/25 text-paper hover:bg-paper hover:text-nero">Facebook</a> : null}
                {settings.strava ? <a href={settings.strava} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm border-paper/25 text-paper hover:bg-paper hover:text-nero">Strava</a> : null}
                {settings.youtube ? <a href={settings.youtube} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm border-paper/25 text-paper hover:bg-paper hover:text-nero">YouTube</a> : null}
              </div>
            ) : null}
          </div>

          <div className="card">
            <div className="eyebrow mb-1">Newsletter</div>
            <h3 className="font-display text-2xl font-bold uppercase tracking-tight">Resta in gruppo</h3>
            <p className="mt-2 text-sm leading-relaxed text-nero/60">{settings.newsletter_text}</p>
            <form action={subscribeMailingAction} className="mt-4 space-y-3">
              <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
              <input type="hidden" name="redirect_to" value="/contatti" />
              <input type="hidden" name="source" value="contatti" />
              <div>
                <label className="label" htmlFor="m-name">Nome (facoltativo)</label>
                <input id="m-name" name="first_name" className="input" />
              </div>
              <div>
                <label className="label" htmlFor="m-email">Email *</label>
                <input id="m-email" name="email" type="email" required className="input" />
              </div>
              <label className="flex items-start gap-2 text-xs leading-relaxed text-nero/60">
                <input type="checkbox" name="consent" required className="checkbox mt-0.5" />
                <span>Acconsento a ricevere la newsletter e ho letto la <Link href="/privacy" className="underline underline-offset-2">privacy policy</Link>.</span>
              </label>
              <SubmitButton variant="dark" className="btn-sm w-full">Iscrivimi alla mailing list</SubmitButton>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}


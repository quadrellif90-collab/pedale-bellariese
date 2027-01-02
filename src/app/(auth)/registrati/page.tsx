import Link from "next/link";
import { Notice, Icon, SubmitButton } from "@/components/ui";
import { registerAction } from "@/app/actions";
import { isDataConfigured } from "@/lib/data/bootstrap";

export const dynamic = "force-dynamic";

export const metadata = { title: "Registrati" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const configured = isDataConfigured();
  return (
    <div>
      <div className="kicker mb-2">Diventa socio</div>
      <h1 className="display text-4xl sm:text-5xl">Entra nel Pedale.</h1>
      <p className="mt-2.5 text-sm leading-relaxed text-nero/60">
        Crea il tuo account e compila i primi dati. Se sei già socio, questa registrazione crea una richiesta separata in attesa: non collega automaticamente tessere/certificati. La segreteria verifica CF/tessera+data nascita/email e approva il collegamento alla scheda esistente, evitando doppioni. Telefono è solo suggerimento/contatto.
      </p>

      {!configured ? (
        <Notice tone="warn" className="mt-6">Backend Supabase non ancora configurato: la registrazione sarà possibile dopo aver inserito le credenziali Supabase.</Notice>
      ) : null}
      {errore ? <Notice tone="error" className="mt-6">{errore}</Notice> : null}

      <form action={registerAction} className="mt-5 space-y-3.5">
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="reg-first">Nome *</label>
            <input id="reg-first" name="first_name" required autoComplete="given-name" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="reg-last">Cognome *</label>
            <input id="reg-last" name="last_name" required autoComplete="family-name" className="input" />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="reg-email">Email *</label>
          <input id="reg-email" name="email" type="email" required autoComplete="email" className="input" />
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="reg-password">Password *</label>
            <input id="reg-password" name="password" type="password" required minLength={8} autoComplete="new-password" className="input" placeholder="Almeno 8 caratteri" />
          </div>
          <div>
            <label className="label" htmlFor="reg-phone">Telefono</label>
            <input id="reg-phone" name="phone" autoComplete="tel" className="input" />
          </div>
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="reg-cf">Codice fiscale</label>
            <input id="reg-cf" name="fiscal_code" className="input uppercase" placeholder="Facoltativo ora" />
          </div>
          <div>
            <label className="label" htmlFor="reg-card">Numero tessera se già socio</label>
            <input id="reg-card" name="card_number" className="input" placeholder="Facoltativo, aiuta verifica" />
          </div>
          <div>
            <label className="label" htmlFor="reg-birth">Data di nascita</label>
            <input id="reg-birth" name="birth_date" type="date" className="input" />
          </div>
        </div>
        <label className="flex items-start gap-2.5 text-xs leading-relaxed text-nero/65">
          <input type="checkbox" name="privacy" required className="checkbox mt-0.5" />
          <span>
            Ho letto la <Link href="/privacy" target="_blank" className="font-semibold text-nero underline underline-offset-2">privacy policy</Link> e acconsento al trattamento dei dati per la gestione del rapporto associativo. Per i minorenni il consenso va confermato dal tutore.
          </span>
        </label>
        <SubmitButton variant="primary" className="w-full">Crea il mio account <Icon name="arrow" /></SubmitButton>
      </form>

      <div className="mt-6 border-t border-nero/10 pt-5 text-sm text-nero/60">
        Hai già un account?{" "}
        <Link href="/login" className="font-bold text-nero underline decoration-cyano decoration-2 underline-offset-4 hover:text-cyano-dark">Accedi</Link>
      </div>
    </div>
  );
}


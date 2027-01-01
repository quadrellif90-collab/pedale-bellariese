import Link from "next/link";
import { Notice, Icon, SubmitButton } from "@/components/ui";
import { verifyMfaAction, mfaRecoveryCodeAction } from "@/app/actions";
import { getPendingMfa } from "@/lib/mfa";

export const dynamic = "force-dynamic";

export const metadata = { title: "Verifica in due passaggi" };

const FIXED_NEXT = (value: unknown): string => {
  const v = String(value || "");
  return v.startsWith("/") && !v.startsWith("//") ? v : "";
};

export default async function MfaPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const next = FIXED_NEXT(sp.next);
  const pending = await getPendingMfa().catch(() => null);
  const factor = pending?.factor || "";

  if (!pending) {
    return (
      <div>
        <div className="kicker mb-2">Accesso riservato</div>
        <h1 className="display text-5xl">Verifica scaduta.</h1>
        <Notice tone="warn" className="mt-6">
          La verifica a due fattori non è più valida o non è stata avviata. Torna al login e inserisci di nuovo email e password.
        </Notice>
        <div className="mt-6">
          <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="btn-primary w-full">Torna al login <Icon name="arrow" /></Link>
        </div>
      </div>
    );
  }

  const hint =
    factor === "totp"
      ? "Apri l'app di autenticazione (Google Authenticator, Authy, 1Password…) e inserisci il codice a 6 cifre del Pedale Bellariese."
      : factor === "email"
        ? "Abbiamo inviato un codice alla tua email verificata: inseriscilo qui sotto."
        : "Inserisci uno dei codici di recupero che hai salvato quando hai attivato la MFA.";

  return (
    <div>
      <div className="kicker mb-2">Accesso riservato</div>
      <h1 className="display text-5xl">Verifica in due passaggi.</h1>
      <p className="mt-3 text-sm leading-relaxed text-nero/60">{hint}</p>
      {errore ? <Notice tone="error" className="mt-6">{errore}</Notice> : null}
      {sp.ok === "codice-recupero" ? (
        <Notice tone="info" className="mt-6">
          Inserisci uno dei codici di recupero salvati all'attivazione. Ogni codice vale una volta sola: dopo l'accesso riconfigura la MFA da Gestione → Sicurezza MFA. Se non hai più i codici, contatta un amministratore.
        </Notice>
      ) : null}

      <form action={verifyMfaAction} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={next} />
        <div>
          <label className="label" htmlFor="mfa-otp">{factor === "recoveryCode" ? "Codice di recupero" : "Codice di verifica"}</label>
          <input
            id="mfa-otp"
            name="otp"
            required
            autoFocus
            autoComplete="one-time-code"
            inputMode={factor === "recoveryCode" ? "text" : "numeric"}
            className="input text-center font-mono text-xl tracking-[0.3em]"
            placeholder={factor === "recoveryCode" ? "codice" : "000000"}
          />
        </div>
        <SubmitButton variant="primary" className="w-full">Conferma e accedi <Icon name="arrow" /></SubmitButton>
      </form>

      <div className="mt-8 border-t border-nero/10 pt-6 text-sm text-nero/60">
        {factor === "totp" ? (
          <form action={mfaRecoveryCodeAction} className="mb-4">
            <input type="hidden" name="next" value={next} />
            <button type="submit" className="font-bold text-nero underline decoration-cyano decoration-2 underline-offset-4 hover:text-cyano-dark">
              Ho perso il telefono: usa un codice di recupero
            </button>
          </form>
        ) : null}
        Problemi con il codice?{" "}
        <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="font-bold text-nero underline decoration-cyano decoration-2 underline-offset-4 hover:text-cyano-dark">
          Ricomincia dal login
        </Link>
      </div>
    </div>
  );
}


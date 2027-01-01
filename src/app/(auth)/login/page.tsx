import Link from "next/link";
import { Notice, Icon, SubmitButton } from "@/components/ui";
import { loginAction } from "@/app/actions";
import { isFirebaseConfigured } from "@/lib/firebase/client";

export const dynamic = "force-dynamic";

export const metadata = { title: "Accedi" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const next = typeof sp.next === "string" && sp.next.startsWith("/") ? sp.next : "";
  const configured = isFirebaseConfigured();
  return (
    <div>
      <div className="kicker mb-2">Area soci</div>
      <h1 className="display text-4xl sm:text-5xl">Bentornato in gruppo.</h1>
      <p className="mt-3 text-sm leading-relaxed text-nero/60">Accedi con l'email e la password del tuo account.</p>

      {!configured ? (
        <Notice tone="warn" className="mt-6">
          Firebase non ancora configurato. Imposta NEXT_PUBLIC_FIREBASE_API_KEY e altre variabili nelle impostazioni e ricarica la pagina.
        </Notice>
      ) : null}
      {errore ? <Notice tone="error" className="mt-6">{errore}</Notice> : null}
      {ok === "password-aggiornata" ? <Notice tone="ok" className="mt-6">Password aggiornata. Ora puoi accedere con la nuova password.</Notice> : null}
      {ok === "account-attivato" ? <Notice tone="ok" className="mt-6">Account operatore attivato. Accedi con la tua email e la password scelta.</Notice> : null}

      <form action={loginAction} className="mt-5 space-y-4">
        <input type="hidden" name="next" value={next} />
        <div>
          <label className="label" htmlFor="login-email">Email</label>
          <input id="login-email" name="email" type="email" required autoComplete="email" className="input" placeholder="nome@email.it" />
        </div>
        <div>
          <div className="flex items-center justify-between">
            <label className="label" htmlFor="login-password">Password</label>
            <Link href="/recupera-password" className="mb-1.5 text-xs font-semibold text-nero underline decoration-cyano/60 underline-offset-4">Dimenticata?</Link>
          </div>
          <input id="login-password" name="password" type="password" required autoComplete="current-password" className="input" placeholder="••••••••" />
        </div>
        <SubmitButton variant="primary" className="w-full">Accedi <Icon name="arrow" /></SubmitButton>
      </form>

      <div className="mt-6 border-t border-nero/10 pt-5 text-sm text-nero/60">
        Non hai ancora un account?{" "}
        <Link href="/registrati" className="font-bold text-nero underline decoration-cyano decoration-2 underline-offset-4 hover:text-cyano-dark">Registrati come socio</Link>
      </div>
    </div>
  );
}


import Link from "next/link";
import { Notice, Icon } from "@/components/ui";
import { loginAction } from "@/app/actions";
import { isAppwriteConfigured } from "@/lib/appwrite/server";

export const dynamic = "force-dynamic";

export const metadata = { title: "Accedi" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const next = typeof sp.next === "string" && sp.next.startsWith("/") ? sp.next : "";
  const configured = isAppwriteConfigured();
  return (
    <div>
      <div className="kicker mb-2">Area soci</div>
      <h1 className="display text-5xl">Bentornato in gruppo.</h1>
      <p className="mt-3 text-sm leading-relaxed text-nero/60">Accedi con l&apos;email e la password del tuo account.</p>

      {!configured ? (
        <Notice tone="warn" className="mt-6">
          Backend Appwrite non ancora configurato. Imposta APPWRITE_PROJECT_ID e APPWRITE_API_KEY nelle variabili d&apos;ambiente dell&apos;hosting e ricarica la pagina.
        </Notice>
      ) : null}
      {errore ? <Notice tone="error" className="mt-6">{errore}</Notice> : null}
      {ok === "password-aggiornata" ? <Notice tone="ok" className="mt-6">Password aggiornata. Ora puoi accedere con la nuova password.</Notice> : null}

      <form action={loginAction} className="mt-6 space-y-4">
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
          <input id="login-password" name="password" type="password" required autoComplete="current-password" className="input" placeholder="â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢" />
        </div>
        <button type="submit" className="btn-primary w-full">Accedi <Icon name="arrow" /></button>
      </form>

      <div className="mt-8 border-t border-nero/10 pt-6 text-sm text-nero/60">
        Non hai ancora un account?{" "}
        <Link href="/registrati" className="font-bold text-nero underline decoration-cyano decoration-2 underline-offset-4 hover:text-cyano">Registrati come socio</Link>
      </div>
    </div>
  );
}


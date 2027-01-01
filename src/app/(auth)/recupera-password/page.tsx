import Link from "next/link";
import { Notice, Icon, SubmitButton } from "@/components/ui";
import { forgotPasswordAction } from "@/app/actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Recupera password" };

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const inviato = sp.ok === "inviato";
  return (
    <div>
      <div className="kicker mb-2">Accesso</div>
      <h1 className="display text-5xl">Password smarrita?</h1>
      <p className="mt-3 text-sm leading-relaxed text-nero/60">Inserisci l'email del tuo account: ti invieremo un link per scegliere una nuova password.</p>
      {errore ? <Notice tone="error" className="mt-6">{errore}</Notice> : null}
      {inviato ? (
        <Notice tone="ok" className="mt-6">
          Se l'email è registrata, riceverai a breve un messaggio con il link per reimpostare la password. Controlla anche la cartella spam.
        </Notice>
      ) : null}
      <form action={forgotPasswordAction} className="mt-6 space-y-4">
        <div>
          <label className="label" htmlFor="forgot-email">Email</label>
          <input id="forgot-email" name="email" type="email" required autoComplete="email" className="input" />
        </div>
        <SubmitButton variant="primary" className="w-full">Invia link di recupero <Icon name="mail" /></SubmitButton>
      </form>
      <div className="mt-8 border-t border-nero/10 pt-6 text-sm text-nero/60">
        <Link href="/login" className="font-bold text-nero underline decoration-cyano decoration-2 underline-offset-4 hover:text-cyano-dark">Torna al login</Link>
      </div>
    </div>
  );
}


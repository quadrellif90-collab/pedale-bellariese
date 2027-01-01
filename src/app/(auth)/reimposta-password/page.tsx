import Link from "next/link";
import { Notice, Icon, SubmitButton } from "@/components/ui";
import { resetPasswordAction } from "@/app/actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Nuova password" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const userId = typeof sp.userId === "string" ? sp.userId : "";
  const secret = typeof sp.secret === "string" ? sp.secret : "";
  const email = typeof sp.email === "string" ? sp.email : "";
  const valid = Boolean(userId && secret);
  return (
    <div>
      <div className="kicker mb-2">Sicurezza</div>
      <h1 className="display text-5xl">Scegli la nuova password.</h1>
      {errore ? <Notice tone="error" className="mt-6">{errore}</Notice> : null}
      {!valid ? (
        <Notice tone="warn" className="mt-6">
          Link di reimpostazione non valido o incompleto. Richiedi un nuovo link dalla pagina{" "}
          <Link href="/recupera-password" className="font-semibold underline">Recupera password</Link>.
        </Notice>
      ) : (
        <>
          <p className="mt-3 text-sm leading-relaxed text-nero/60">La nuova password deve avere almeno 8 caratteri.</p>
          <form action={resetPasswordAction} className="mt-6 space-y-4">
            <input type="hidden" name="userId" value={userId} />
            <input type="hidden" name="secret" value={secret} />
            <input type="hidden" name="email" value={email} />
            <div>
              <label className="label" htmlFor="reset-pass">Nuova password</label>
              <input id="reset-pass" name="password" type="password" required minLength={8} autoComplete="new-password" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="reset-confirm">Ripeti la password</label>
              <input id="reset-confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" className="input" />
            </div>
            <SubmitButton variant="primary" className="w-full">Salva la nuova password <Icon name="check" /></SubmitButton>
          </form>
        </>
      )}
    </div>
  );
}


import Link from "next/link";
import { redirect } from "next/navigation";
import { Notice, Icon } from "@/components/ui";
import { adminAccount, isAppwriteConfigured, sessionAccount } from "@/lib/appwrite/server";
import { getSessionSecret } from "@/lib/auth";
import { getErrorMessage } from "@/lib/utils";
import { resendVerificationAction } from "@/app/actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Verifica email" };

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const userId = typeof sp.userId === "string" ? sp.userId : "";
  const secret = typeof sp.secret === "string" ? sp.secret : "";
  let error = "";
  let done = false;
  if (userId && secret && isAppwriteConfigured()) {
    const sessionSecret = await getSessionSecret();
    try {
      if (sessionSecret) {
        await sessionAccount(sessionSecret).updateVerification({ userId, secret });
      } else {
        await adminAccount().updateVerification({ userId, secret });
      }
      done = true;
    } catch (e1) {
      try {
        await adminAccount().updateVerification({ userId, secret });
        done = true;
      } catch (e2) {
        error = getErrorMessage(e2);
      }
    }
  }
  if (done) redirect("/area?ok=email-verificata");
  return (
    <div>
      <div className="kicker mb-2">Verifica email</div>
      <h1 className="display text-5xl">{error ? "Link non valido." : "Controlla la tua casella."}</h1>
      {error ? (
        <Notice tone="error" className="mt-6">Non Ã¨ stato possibile verificare l&apos;email: il link potrebbe essere scaduto o giÃ  utilizzato.</Notice>
      ) : (
        <p className="mt-3 text-sm leading-relaxed text-nero/60">
          Dopo la registrazione ti abbiamo inviato una email con il link di verifica. Apri il link dallo stesso browser in cui hai fatto l&apos;accesso.
        </p>
      )}
      <div className="mt-6 flex flex-col gap-3">
        <form action={resendVerificationAction}>
          <input type="hidden" name="back" value="/verifica-email" />
          <button type="submit" className="btn-primary w-full">Invia di nuovo la email di verifica <Icon name="mail" /></button>
        </form>
        <Link href="/area" className="btn-outline w-full">Vai all&apos;area soci</Link>
        <Link href="/login" className="btn-ghost w-full">Torna al login</Link>
      </div>
    </div>
  );
}


import Link from "next/link";
import { redirect } from "next/navigation";
import { Notice, Icon, SubmitButton } from "@/components/ui";
import { getErrorMessage } from "@/lib/utils";
import { resendVerificationAction } from "@/app/actions";
import { markEmailVerified, verifyAccountToken } from "@/lib/firebase/auth";

export const dynamic = "force-dynamic";

export const metadata = { title: "Verifica email" };

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const userId = typeof sp.userId === "string" ? sp.userId : "";
  const token = typeof sp.token === "string" ? sp.token : typeof sp.secret === "string" ? sp.secret : "";
  let error = "";
  let done = false;
  if (userId && token) {
    try {
      if (await verifyAccountToken(userId, token, "verifica-email")) {
        await markEmailVerified(userId);
        done = true;
      } else {
        error = "Link non valido o già utilizzato.";
      }
    } catch (e) {
      error = getErrorMessage(e);
    }
  }
  if (done) redirect("/area?ok=email-verificata");
  return (
    <div>
      <div className="kicker mb-2">Verifica email</div>
      <h1 className="display text-5xl">{error ? "Link non valido." : "Controlla la tua casella."}</h1>
      {error ? (
        <Notice tone="error" className="mt-6">Non è stato possibile verificare l'email: il link potrebbe essere scaduto o già stato utilizzato.</Notice>
      ) : (
        <p className="mt-3 text-sm leading-relaxed text-nero/60">
          Dopo la registrazione ti abbiamo inviato una email con il link di verifica. Apri il link dallo stesso browser in cui hai fatto l'accesso.
        </p>
      )}
      <div className="mt-6 flex flex-col gap-3">
        <form action={resendVerificationAction}>
          <input type="hidden" name="back" value="/verifica-email" />
          <SubmitButton variant="primary" className="w-full">Invia di nuovo la email di verifica <Icon name="mail" /></SubmitButton>
        </form>
        <Link href="/area" className="btn-outline w-full">Vai all'area soci</Link>
        <Link href="/login" className="btn-ghost w-full">Torna al login</Link>
      </div>
    </div>
  );
}
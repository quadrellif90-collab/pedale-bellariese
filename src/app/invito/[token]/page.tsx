import Link from "next/link";
import { Badge, BrandMark, Notice } from "@/components/ui";
import { InviteActivateForm } from "@/components/client/InviteActivateForm";
import { COLLECTIONS, getDoc } from "@/lib/firebase";
import { verifyOperatorInviteLink } from "@/lib/firebase/auth";
import { parseOperatorInviteToken, type OperatorInviteCheck } from "@/lib/operator-invites";
import { formatDate, getErrorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Invito operatore" };

type InvitePageStatus = OperatorInviteCheck | "role" | "error";

export default async function OperatorInvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  let status: InvitePageStatus = "invalid";
  let invite: any = null;
  let roleName = "";
  const parsed = parseOperatorInviteToken(token);
  if (parsed) {
    try {
      const record = await getDoc(COLLECTIONS.operatorInvites, parsed.id);
      if (record) {
        invite = record;
        status = await verifyOperatorInviteLink(record, token);
        if (status === "valid") {
          const role = await getDoc(COLLECTIONS.roles, String(record.roleId || "")).catch(() => null);
          roleName = String(role?.name || record.roleName || record.roleId || "");
          if (!role) status = "role";
        }
      }
    } catch (error) {
      console.warn("[invito] verifica:", getErrorMessage(error));
      status = "error";
    }
  }

  const title =
    status === "expired"
      ? "Invito scaduto."
      : status === "used"
        ? "Invito già utilizzato."
        : status === "role"
          ? "Ruolo non disponibile."
          : status === "error"
            ? "Verifica non riuscita."
            : status === "valid"
              ? "Attiva il tuo account."
              : "Link non valido.";

  const invalidMessage =
    status === "expired"
      ? "Questo invito è scaduto: chiedi alla segreteria del club di generarne uno nuovo."
      : status === "used"
        ? "Questo invito è già stato utilizzato: se devi accedere usa la pagina di login o chiedi un nuovo invito."
        : status === "role"
          ? "Il ruolo associato a questo invito non esiste più: chiedi alla segreteria del club di generarne uno nuovo."
          : status === "error"
            ? "Non è stato possibile verificare il link in questo momento: riprova tra poco."
            : "Il link di invito non è valido o è stato modificato: chiedi alla segreteria del club di generarne uno nuovo.";

  return (
    <div className="min-h-dvh bg-cream">
      <header className="border-b border-nero/10">
        <div className="container-pb flex flex-wrap items-center justify-between gap-3 py-6">
          <Link href="/" aria-label="Torna al sito">
            <BrandMark />
          </Link>
          <span className="text-xs font-bold uppercase tracking-[0.16em] text-nero/60">Area operatori</span>
        </div>
      </header>
      <main className="container-pb flex justify-center py-10 sm:py-16">
        <div className="w-full max-w-lg">
          <div className="card-flat">
            <div className="kicker mb-2">Invito operatore</div>
            <h1 className="display text-4xl sm:text-5xl">{title}</h1>
            {status === "valid" && invite ? (
              <>
                <p className="mt-3 text-sm leading-relaxed text-nero/60">
                  Imposta la password per entrare nella gestione del club con il ruolo assegnato.
                </p>
                {errore ? <Notice tone="error" className="mt-5">{errore}</Notice> : null}
                <div className="mt-5 rounded-2xl border border-nero/10 bg-paper/60 p-4">
                  <div className="eyebrow mb-2">Invitato</div>
                  <div className="text-base font-semibold text-nero">{invite.name || invite.email}</div>
                  <div className="text-sm text-nero/65">{invite.email}</div>
                  <div className="mt-2">
                    <Badge tone="info">{roleName || invite.roleId}</Badge>
                  </div>
                </div>
                <InviteActivateForm token={token} />
                <div className="mt-5">
                  <Link
                    href="/login"
                    className="text-sm font-semibold text-nero underline decoration-cyano/60 underline-offset-4 hover:text-cyano-dark"
                  >
                    Torna al login
                  </Link>
                </div>
                <p className="mt-6 border-t border-nero/10 pt-4 text-xs leading-relaxed text-nero/60">
                  Il link scade il <strong>{formatDate(invite.expiresOn)}</strong> e può essere utilizzato una sola volta. Dopo
                  l&apos;attivazione potrai accedere con la tua email e la password scelta.
                </p>
              </>
            ) : (
              <>
                <Notice tone={status === "error" ? "error" : "warn"} className="mt-6">
                  {invalidMessage}
                </Notice>
                <div className="mt-6">
                  <Link href="/login" className="btn-primary w-full">
                    Torna al login
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

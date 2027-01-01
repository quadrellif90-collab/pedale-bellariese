import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark, Icon, Notice, SubmitButton } from "@/components/ui";
import { startStripeCheckoutAction } from "@/app/actions";
import { getSiteSettings } from "@/lib/content";
import { COLLECTIONS, getDoc } from "@/lib/firebase";
import { loadStripePaymentState } from "@/lib/stripe-server";
import { parseStripePaymentToken, resolveStripePaymentTarget, type StripePayable } from "@/lib/stripe";
import { euro, fullName } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pagamento online",
  robots: { index: false, follow: false },
};

function PublicBrand({ clubName }: { clubName: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <BrandMark />
      <span className="hidden h-8 w-px bg-nero/15 sm:block" aria-hidden="true" />
      <span className="text-xs font-bold uppercase tracking-[0.16em] text-nero/60">{clubName}</span>
    </div>
  );
}

export default async function StripePaymentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token : "";
  const esito = typeof sp.esito === "string" ? sp.esito : "";
  const errore = typeof sp.errore === "string" ? sp.errore.slice(0, 240) : "";
  const [site, stripeState] = await Promise.all([
    getSiteSettings(),
    loadStripePaymentState({ withBaseUrl: false }),
  ]);
  const clubName = site.club_name || "Pedale Bellariese";
  const parsed = token ? parseStripePaymentToken(token, stripeState.secret) : null;
  const target = parsed
    ? parsed.targetType === "membership"
      ? await getDoc(COLLECTIONS.memberships, parsed.targetId).catch(() => null)
      : await getDoc(COLLECTIONS.clothingOrders, parsed.targetId).catch(() => null)
    : null;
  const member =
    target && String(target.memberId || "")
      ? await getDoc(COLLECTIONS.members, String(target.memberId)).catch(() => null)
      : null;
  const payable: StripePayable | null =
    parsed && target
      ? resolveStripePaymentTarget({
          targetType: parsed.targetType,
          targetId: parsed.targetId,
          membership: parsed.targetType === "membership" ? target : null,
          order: parsed.targetType === "clothing_order" ? target : null,
          member,
        })
      : null;
  const success = esito === "ok" && Boolean(parsed && target);
  const cancelled = esito === "annullato";
  const returnHref = parsed?.targetType === "clothing_order" ? "/area/vestiario" : "/area/tesseramento";

  return (
    <div className="bg-cream">
      <section className="border-b border-nero/10">
        <div className="container-pb py-6">
          <PublicBrand clubName={clubName} />
        </div>
      </section>
      <div className="container-pb py-10 sm:py-14">
        <div className="mx-auto max-w-xl">
          {!parsed || !target ? (
            <div className="card space-y-4">
              <div className="kicker">Pagamento online</div>
              <h1 className="display text-3xl sm:text-4xl">Link non valido.</h1>
              <Notice tone="warn">Il link di pagamento non è valido o non è più disponibile. Chiedi alla segreteria un nuovo link.</Notice>
              <Link href="/" className="btn-primary btn-sm">Torna alla home</Link>
            </div>
          ) : success ? (
            <div className="card-dark">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-cyano/15 text-cyano">
                <Icon name="check" className="h-6 w-6" />
              </div>
              <div className="kicker mb-2 text-cyano">Pagamento completato</div>
              <h1 className="display text-4xl text-paper sm:text-5xl">Grazie!</h1>
              <p className="mt-4 text-sm leading-relaxed text-paper/70">
                Il pagamento con Stripe è andato a buon fine. L&apos;incasso viene registrato automaticamente e lo stato
                si aggiorna nell&apos;area soci; se non lo vedi ancora, ricarica tra qualche secondo.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href={returnHref} className="btn-primary btn-sm">Vai all&apos;area soci <Icon name="arrow" /></Link>
                <Link href="/" className="btn-outline btn-sm border-paper/25 text-paper hover:bg-paper hover:text-nero">Torna alla home</Link>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {errore ? <Notice tone="error">{errore}</Notice> : null}
              {cancelled ? (
                <Notice tone="warn">Pagamento annullato: non è stato addebitato nulla. Puoi riprovare quando vuoi.</Notice>
              ) : null}
              {stripeState.settings.enabled && !stripeState.availability.ready ? (
                <Notice tone="warn">{stripeState.availability.memberMessage}</Notice>
              ) : null}
              {payable && !payable.ok ? <Notice tone="info">{payable.error}</Notice> : null}
              <div className="card">
                <div className="kicker mb-2">Pagamento online</div>
                <h1 className="display text-3xl sm:text-4xl">
                  {parsed.targetType === "membership" ? "Quota associativa." : "Ordine vestiario."}
                </h1>
                {member ? (
                  <p className="mt-2 text-sm text-nero/65">Per {fullName(member)}</p>
                ) : null}
                {payable?.ok ? (
                  <>
                    <div className="mt-5 rounded-2xl border border-nero/10 bg-paper/70 px-5 py-4">
                      <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-nero/60">Causale</div>
                      <div className="mt-1 font-semibold">{payable.description}</div>
                      <div className="mt-4 font-display text-4xl font-bold tracking-tight">{euro(payable.amountCents)}</div>
                    </div>
                    {stripeState.availability.ready ? (
                      <>
                        <form action={startStripeCheckoutAction} className="mt-5">
                          <input type="hidden" name="token" value={token} />
                          <input type="hidden" name="back" value={`/pagamento?token=${encodeURIComponent(token)}`} />
                          <SubmitButton variant="primary" className="w-full">Paga con Stripe <Icon name="external" /></SubmitButton>
                        </form>
                        <p className="mt-3 text-xs leading-relaxed text-nero/60">
                          Pagamento sicuro gestito da Stripe Checkout. Al termine torni su questa pagina; non inserire dati
                          della carta qui, li chiede Stripe.
                        </p>
                      </>
                    ) : (
                      <div className="mt-5 rounded-xl border border-nero/10 bg-paper/70 px-4 py-3 text-sm leading-relaxed text-nero/70">
                        {!stripeState.settings.enabled ? (
                          <p>I pagamenti online non sono attivi in questo momento. Puoi pagare con bonifico o contattare la segreteria.</p>
                        ) : null}
                        {site.payment_instructions ? <p className="mt-2">{site.payment_instructions}</p> : null}
                        {site.iban ? (
                          <p className="mt-2 break-all font-mono text-[13px] text-nero">
                            IBAN {site.iban}{site.iban_holder ? ` · ${site.iban_holder}` : ""}
                          </p>
                        ) : null}
                        {site.email ? (
                          <p className="mt-2">
                            Segreteria: <a href={`mailto:${site.email}`} className="font-semibold underline">{site.email}</a>
                          </p>
                        ) : null}
                      </div>
                    )}
                  </>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-3">
                <Link href="/" className="btn-outline btn-sm">Torna al sito</Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

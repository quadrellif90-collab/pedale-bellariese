import Link from "next/link";
import { Badge, Icon, Notice, PageHeader } from "@/components/ui";
import { requireMemberPage } from "@/lib/auth";
import { getMemberMemberships, getMemberPayments, getSiteSettings } from "@/lib/content";
import { membershipStatusLabel, paymentStatusLabel } from "@/lib/domain";
import { paymentReasonLabel } from "@/lib/exports";
import { paymentMethodLabel } from "@/lib/payment-receipt";
import { euro, formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Tesseramento" };

export default async function MembershipPage() {
  const session = await requireMemberPage();
  const [memberships, settings, payments] = await Promise.all([
    getMemberMemberships(session.memberId),
    getSiteSettings(),
    getMemberPayments(session.memberId).catch(() => []),
  ]);
  const currentYear = Number(new Date().toLocaleString("en-CA", { timeZone: "Europe/Rome", year: "numeric" }).slice(0, 4));
  return (
    <div>
      <PageHeader
        kicker="Tessera e quota"
        title="Il tuo tesseramento."
        intro="Qui trovi lo stato della tessera associativa e federale, le scadenze e i riferimenti per il pagamento della quota."
      />
      {!memberships.length ? (
        <Notice tone="warn" className="mb-6">
          Non risulta ancora nessun tesseramento per il {currentYear}. La segreteria lo attiva dopo la verifica dei requisiti e il pagamento della quota: se hai bisogno di chiarimenti <Link href="/contatti" className="font-semibold underline">scrivici</Link>.
        </Notice>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="space-y-4">
          {memberships.length ? (
            memberships.map((ms) => (
              <div key={ms.id} className="card">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="eyebrow">Stagione {ms.seasonYear}</div>
                    <h2 className="mt-1 font-display text-3xl font-bold uppercase leading-none tracking-tight">{ms.membershipTypeName || "Tesseramento"}</h2>
                    {ms.federation ? <div className="mt-2 text-sm text-nero/60">Federazione: {ms.federation}{ms.cardNumber ? ` · Tessera ${ms.cardNumber}` : ""}</div> : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Badge tone={ms.status === "attiva" ? "ok" : ms.status === "in_attesa" ? "warn" : "neutral"}>{membershipStatusLabel(ms.status)}</Badge>
                    <Badge tone={ms.paymentStatus === "pagato" || ms.paymentStatus === "esente" ? "ok" : "danger"}>{paymentStatusLabel(ms.paymentStatus)}</Badge>
                  </div>
                </div>
                <div className="mt-5 grid gap-4 border-t border-nero/10 pt-4 sm:grid-cols-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-nero/65">Validità</div>
                    <div className="mt-1 text-sm font-semibold">{formatDate(ms.validFrom)} → {formatDate(ms.validUntil)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-nero/65">Quota</div>
                    <div className="mt-1 text-sm font-semibold">{euro(ms.feeCents)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-nero/65">Pagamento</div>
                    <div className="mt-1 text-sm font-semibold">
                      {ms.paymentStatus === "pagato" || ms.paymentStatus === "esente"
                        ? `${paymentStatusLabel(ms.paymentStatus)}${ms.paidOn ? ` il ${formatDate(ms.paidOn)}` : ""}${ms.paymentMethod ? ` · ${ms.paymentMethod}` : ""}`
                        : "In attesa di pagamento"}
                    </div>
                  </div>
                </div>
                {ms.notes ? <p className="mt-3 rounded-xl bg-paper/70 px-4 py-3 text-xs leading-relaxed text-nero/60">{ms.notes}</p> : null}
              </div>
            ))
          ) : (
            <div className="card text-sm leading-relaxed text-nero/60">
              <div className="eyebrow mb-2">Come funziona</div>
              La segreteria registra il tesseramento annuale dopo aver verificato anagrafica, certificato medico e pagamento. Lo stato diventa <strong>attivo</strong> quando tutto è in regola; riceverai un avviso prima della scadenza.
            </div>
          )}

          <div className="card">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="panel-title">Pagamenti registrati</h2>
              <Badge tone="neutral">{payments.length}</Badge>
            </div>
            {payments.length ? (
              <div className="space-y-2.5">
                {payments.map((payment) => (
                  <div key={payment.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                    <div>
                      <div className="text-sm font-semibold">{paymentReasonLabel(payment)}</div>
                      <div className="text-xs text-nero/65">
                        {payment.paidOn ? formatDate(payment.paidOn) : "—"}
                        {payment.method ? ` · ${paymentMethodLabel(payment.method)}` : ""}
                      </div>
                      <div className="mt-1 text-sm font-semibold">{euro(payment.amountCents)}</div>
                    </div>
                    <Link href={`/area/ricevute/${payment.id}`} className="btn-outline btn-sm">
                      <Icon name="file" /> Ricevuta
                    </Link>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-nero/65">Nessun pagamento registrato finora.</p>
            )}
          </div>
        </section>

        <aside className="space-y-5">
          <div className="card-dark">
            <div className="kicker mb-2">Pagamento quota</div>
            <div className="font-display text-3xl font-bold uppercase leading-none">{settings.membership_note}</div>
            <p className="mt-3 text-sm leading-relaxed text-paper/65">{settings.payment_instructions}</p>
            {settings.iban ? (
              <div className="mt-4 rounded-xl border border-paper/15 bg-white/[0.04] px-4 py-3">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-paper/65">IBAN</div>
                <div className="mt-1 break-all font-mono text-[13px]">{settings.iban}</div>
                <div className="mt-1 text-xs text-paper/55">{settings.iban_holder}</div>
              </div>
            ) : (
              <p className="mt-4 text-xs text-paper/50">Chiedi alla segreteria le coordinate per il bonifico.</p>
            )}
          </div>
          <div className="card-flat text-sm leading-relaxed text-nero/60">
            <div className="eyebrow mb-2">Hai pagato ma risulta ancora da pagare?</div>
            <p>La registrazione dei pagamenti è manuale: se hai appena bonificato, invia la ricevuta alla segreteria o <Link href="/contatti" className="font-semibold text-nero underline underline-offset-2">scrivici dal modulo contatti</Link>. Lo stato si aggiorna appena l'operatore registra l'incasso.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}


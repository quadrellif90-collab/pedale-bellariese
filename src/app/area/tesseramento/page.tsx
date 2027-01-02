import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { PaymentLinkBox } from "@/components/PaymentLinkBox";
import { requireMemberPage } from "@/lib/auth";
import { getMemberMemberships, getMemberPayments, getSiteSettings } from "@/lib/content";
import { membershipStatusLabel, paymentStatusLabel } from "@/lib/domain";
import { paymentReasonLabel } from "@/lib/exports";
import { paymentMethodLabel } from "@/lib/payment-receipt";
import { effectiveMembershipPaymentStatus, summarizeMembershipInstallments } from "@/lib/membership-installments";
import { startStripeCheckoutAction } from "@/app/actions";
import { resolveStripePaymentTarget } from "@/lib/stripe";
import { loadStripePaymentState, stripePaymentLinkFor } from "@/lib/stripe-server";
import { euro, formatDate, todayInRome } from "@/lib/utils";
import { ListToolbar } from "@/components/ListToolbar";
import { matches, param, sortRows } from "@/lib/list-filters";


export const dynamic = "force-dynamic";

export const metadata = { title: "Tesseramento" };

export default async function MembershipPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const session = await requireMemberPage();
  const [allMemberships, settings, allPayments, stripeState] = await Promise.all([
    getMemberMemberships(session.memberId),
    getSiteSettings(),
    getMemberPayments(session.memberId).catch(() => []),
    loadStripePaymentState(),
  ]);
  const currentYear = Number(new Date().toLocaleString("en-CA", { timeZone: "Europe/Rome", year: "numeric" }).slice(0, 4));
  const today = todayInRome();
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const q=param(sp,"q"),stato=param(sp,"stato"),sort=param(sp,"sort")||"anno",dir=param(sp,"dir")||"desc";
  const memberships=sortRows(allMemberships.filter(ms=>matches(q,ms.seasonYear,ms.typeName,ms.cardNumber,ms.status)&&(!stato||ms.status===stato||ms.paymentStatus===stato)),sort,dir,(ms,k)=>k==="quota"?Number(ms.feeCents||0):k==="stato"?ms.status:Number(ms.seasonYear||0),["anno","quota","stato"],"anno");
  const payments=sortRows(allPayments.filter(p=>matches(q,p.reason,p.method,p.receiptNo)&&(!stato||p.status===stato)),sort,dir,(p,k)=>k==="quota"?Number(p.amountCents||0):p.paidAt||p.createdAt||"",["anno","quota","stato"],"anno");
  return (
    <div>
      <PageHeader
        kicker="Tessera e quota"
        title="Il tuo tesseramento."
        intro="Qui trovi lo stato della tessera associativa e federale, le scadenze e i riferimenti per il pagamento della quota."
      />
      {ok === "pagamento-online" ? (
        <Notice tone="ok" className="mb-6">
          Pagamento completato su Stripe. L&apos;incasso viene registrato automaticamente: trovi la ricevuta qui sotto appena confermato.
        </Notice>
      ) : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {stripeState.settings.enabled && !stripeState.availability.ready ? (
        <Notice tone="warn" className="mb-6">{stripeState.availability.memberMessage}</Notice>
      ) : null}
      {!memberships.length ? (
        <Notice tone="warn" className="mb-6">
          Non risulta ancora nessun tesseramento per il {currentYear}. La segreteria lo attiva dopo la verifica dei requisiti e il pagamento della quota: se hai bisogno di chiarimenti <Link href="/contatti" className="font-semibold underline">scrivici</Link>.
        </Notice>
      ) : null}
      <ListToolbar action="/area/tesseramento" q={q} placeholder="Cerca anno, tessera, pagamento…" fields={[{name:"stato",label:"Stato",value:stato,options:[...new Set([...allMemberships.map(m=>m.status),...allMemberships.map(m=>m.paymentStatus)].filter(Boolean))].map(v=>({value:v,label:v}))}]} sort={sort} dir={dir} sortOptions={[{value:"anno",label:"Anno / data"},{value:"quota",label:"Importo"},{value:"stato",label:"Stato"}]} total={allMemberships.length+allPayments.length} shown={memberships.length+payments.length}/>
      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="space-y-4">
          {memberships.length ? (
            memberships.map((ms) => {
              const plan = summarizeMembershipInstallments(ms, today);
              const paymentStatus = effectiveMembershipPaymentStatus(ms, today);
              const unpaid = paymentStatus !== "pagato" && paymentStatus !== "esente";
              const payable = unpaid && stripeState.availability.ready
                ? resolveStripePaymentTarget({
                    targetType: "membership",
                    targetId: ms.id,
                    membership: ms,
                    member: session.member,
                    today,
                  })
                : null;
              const paymentLink = payable?.ok ? stripePaymentLinkFor(stripeState, "membership", ms.id) : "";
              return (
                <div key={ms.id} className="card">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="eyebrow">Stagione {ms.seasonYear}</div>
                      <h2 className="mt-1 font-display text-3xl font-bold uppercase leading-none tracking-tight">{ms.membershipTypeName || "Tesseramento"}</h2>
                      {ms.federation ? <div className="mt-2 text-sm text-nero/60">Federazione: {ms.federation}{ms.cardNumber ? ` · Tessera ${ms.cardNumber}` : ""}</div> : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Badge tone={ms.status === "attiva" ? "ok" : ms.status === "in_attesa" ? "warn" : "neutral"}>{membershipStatusLabel(ms.status)}</Badge>
                      <Badge tone={paymentStatus === "pagato" || paymentStatus === "esente" ? "ok" : paymentStatus === "parziale" ? "info" : "danger"}>{paymentStatusLabel(paymentStatus)}</Badge>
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
                      {plan.hasPlan ? <div className="mt-1 text-xs text-nero/65">Saldo residuo: {euro(plan.remainingCents)}</div> : null}
                    </div>
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-nero/65">Pagamento</div>
                      <div className="mt-1 text-sm font-semibold">
                        {paymentStatus === "pagato" || paymentStatus === "esente"
                          ? `${paymentStatusLabel(paymentStatus)}${ms.paidOn ? ` il ${formatDate(ms.paidOn)}` : ""}${ms.paymentMethod ? ` · ${ms.paymentMethod}` : ""}`
                          : paymentStatus === "parziale"
                            ? `Parziale · ${plan.paidCount}/${plan.totalCount} rate pagate`
                            : "In attesa di pagamento"}
                      </div>
                    </div>
                  </div>
                  {plan.hasPlan ? (
                    <div className="mt-4 border-t border-nero/10 pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-nero/65">
                        <span>Piano rate</span>
                        <span>{plan.paidCount}/{plan.totalCount} pagate{plan.overdueCount ? ` · ${plan.overdueCount} scadute` : ""} · Saldo {euro(plan.remainingCents)}</span>
                      </div>
                      <div className="mt-2 space-y-1.5">
                        {plan.installments.map((row) => (
                          <div key={row.number} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-nero/10 bg-paper/60 px-3 py-2 text-sm">
                            <span className="font-semibold">Rata {row.number} · scadenza {row.dueDate ? formatDate(row.dueDate) : "—"} · {euro(row.amountCents)}</span>
                            <Badge tone={row.status === "pagata" ? "ok" : row.status === "scaduta" ? "danger" : "warn"}>{row.statusLabel}</Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {ms.notes ? <p className="mt-3 rounded-xl bg-paper/70 px-4 py-3 text-xs leading-relaxed text-nero/60">{ms.notes}</p> : null}
                  {payable?.ok ? (
                    <div className="mt-4 border-t border-nero/10 pt-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <form action={startStripeCheckoutAction}>
                          <input type="hidden" name="target_type" value="membership" />
                          <input type="hidden" name="target_id" value={ms.id} />
                          <input type="hidden" name="back" value="/area/tesseramento" />
                          <SubmitButton variant="primary" className="btn-sm">
                            <Icon name="external" /> Paga online {euro(payable.amountCents)}
                          </SubmitButton>
                        </form>
                        <span className="text-xs text-nero/60">Carta o altri metodi su Stripe Checkout.</span>
                      </div>
                      <PaymentLinkBox url={paymentLink} />
                    </div>
                  ) : null}
                </div>
              );
            })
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
                        {payment.receiptNo ? ` · ricevuta ${payment.receiptNo}` : ""}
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
                <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-paper/65">IBAN</div>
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


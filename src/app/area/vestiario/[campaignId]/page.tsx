import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import GarmentPopup from "@/components/GarmentPopup";
import { mediaUrl } from "@/lib/storage";
import { PaymentLinkBox } from "@/components/PaymentLinkBox";
import { requireMemberPage } from "@/lib/auth";
import { COLLECTIONS, getDoc, listAllDocs, listDocs, where } from "@/lib/firebase";
import { campaignEffectiveStatus, campaignStatusLabel, orderStage, orderStatusLabel, orderStatusTone, paymentStatusLabel } from "@/lib/domain";
import { startStripeCheckoutAction, submitOrderAction } from "@/app/actions";
import { resolveStripePaymentTarget } from "@/lib/stripe";
import { loadStripePaymentState, stripePaymentLinkFor } from "@/lib/stripe-server";
import { euro, formatDate, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function OrderCampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ campaignId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { campaignId } = await params;
  const sp = await searchParams;
  const session = await requireMemberPage();
  const stripeState = await loadStripePaymentState();
  const campaign = await getDoc(COLLECTIONS.orderCampaigns, campaignId).catch(() => null);
  if (!campaign) notFound();
  const status = campaignEffectiveStatus(campaign);
  const items = (await listDocs(COLLECTIONS.campaignItems, [where("campaignId", "==", campaignId)], null, 100)).filter((i) => i.active !== false);
  const expanded = await Promise.all(
    items.map(async (ci) => {
      const garment = await getDoc(COLLECTIONS.garments, ci.garmentId).catch(() => null);
      const variants = garment
        ? (await listDocs(COLLECTIONS.garmentVariants, [where("garmentId", "==", garment.id)], null, 100)).filter((v) => v.active !== false)
        : [];
      return { ci, garment, variants };
    }),
  );
  const myOrders = (await listDocs(COLLECTIONS.clothingOrders, [where("campaignId", "==", campaignId), where("memberId", "==", session.member.id)], null, 100)).sort((a, b) =>
    String(b.submittedAt || "").localeCompare(String(a.submittedAt || "")),
  );
  const orderItemsByOrder: Record<string, any[]> = {};
  await Promise.all(
    myOrders.map(async (o) => {
      orderItemsByOrder[o.id] = await listAllDocs(COLLECTIONS.orderItems, [where("orderId", "==", o.id)], null, 200).catch(() => []);
    }),
  );
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const canOrder = status === "open" && session.member.status === "attivo";

  return (
    <div>
      <Link href="/area/vestiario" className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero">
        <Icon name="arrow" className="rotate-180" /> Vestiario
      </Link>
      <PageHeader
        kicker={`Campagna ordini${campaign.season ? ` · ${campaign.season}` : ""}`}
        title={campaign.name || "Campagna"}
        intro={campaign.description || undefined}
        actions={<Badge tone={status === "open" ? "ok" : status === "scheduled" ? "info" : "neutral"}>{campaignStatusLabel(status)}</Badge>}
      />
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {stripeState.settings.enabled && !stripeState.availability.ready ? (
        <Notice tone="warn" className="mb-6">{stripeState.availability.memberMessage}</Notice>
      ) : null}

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="card-flat">
          <div className="eyebrow">Apertura</div>
          <div className="mt-1 font-semibold">{formatDateTime(campaign.opensAt)}</div>
        </div>
        <div className="card-flat">
          <div className="eyebrow">Chiusura</div>
          <div className="mt-1 font-semibold">{formatDateTime(campaign.closesAt)}</div>
        </div>
        <div className="card-flat">
          <div className="eyebrow">Ritiro</div>
          <div className="mt-1 text-sm text-nero/70">{campaign.pickupInfo || "Comunicato dalla segreteria"}</div>
        </div>
      </div>

      {status !== "open" ? (
        <Notice tone={status === "scheduled" ? "info" : "warn"} className="mb-6">
          {status === "scheduled" ? `Gli ordini apriranno il ${formatDateTime(campaign.opensAt)}.` : "Questa campagna non accetta nuovi ordini in questo momento."} Puoi comunque consultare i tuoi ordini qui sotto.
        </Notice>
      ) : session.member.status !== "attivo" ? (
        <Notice tone="warn" className="mb-6">La tua scheda socio non è ancora attiva: potrai ordinare dopo l'approvazione della segreteria.</Notice>
      ) : null}

      {canOrder && expanded.length ? (
        <form action={submitOrderAction} className="space-y-6">
          <ol className="grid gap-3 sm:grid-cols-3 text-sm font-semibold">
            <li className="card-flat">1 · Scegli capi e taglie dalle foto</li>
            <li className="card-flat">2 · Indica quantità e variazioni nelle note (+5€)</li>
            <li className="card-flat">3 · Controlla e invia: paghi come indicato dalla segreteria</li>
          </ol>
          <input type="hidden" name="campaign_id" value={campaignId} />
          {expanded.map(({ ci, garment, variants }) =>
            garment ? (
              <section key={ci.id} className="card">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-nero/10 pb-4">
                  <GarmentPopup name={garment.name} category={garment.category} description={garment.description} imageUrl={mediaUrl(garment.imageFileId)||garment.imageUrl} priceLabel={euro(Number(ci.priceCents||0)>0?ci.priceCents:garment.basePriceCents)} variants={variants.map(v=>({...v,priceLabel:euro(Number(v.priceCents||0)>0?v.priceCents:(Number(ci.priceCents||0)>0?ci.priceCents:garment.basePriceCents))}))} triggerClassName="h-52 w-full rounded-2xl sm:w-72" maxPerMember={ci.maxPerMember} />
                  <div>
                    <div className="eyebrow">{garment.category || "Abbigliamento"}</div>
                    <h2 className="mt-1 font-display text-3xl font-bold uppercase leading-none tracking-tight">{garment.name}</h2>
                    {garment.description ? <p className="mt-2 max-w-2xl text-sm leading-relaxed text-nero/60">{garment.description}</p> : null}
                  </div>
                  <div className="text-right">
                    <div className="font-display text-3xl font-bold">{euro(Number(ci.priceCents || 0) > 0 ? ci.priceCents : garment.basePriceCents)}</div>
                    {ci.maxPerMember ? <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-nero/65">Massimo {ci.maxPerMember} pz per socio</div> : null}
                  </div>
                </div>
                {variants.length ? (
                  <div className="mt-4 space-y-2.5">
                    {variants.map((v) => {
                      const price = Number(v.priceCents || 0) > 0 ? Number(v.priceCents) : Number(ci.priceCents || 0) > 0 ? Number(ci.priceCents) : Number(garment.basePriceCents || 0);
                      return (
                        <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                          <div>
                            <div className="font-semibold">{v.label || [v.size, v.color].filter(Boolean).join(" · ")}</div>
                            <div className="text-xs text-nero/65">{v.sku ? `Cod. ${v.sku} · ` : ""}{euro(price)}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <label className="text-xs font-bold uppercase tracking-[0.08em] text-nero/65" htmlFor={`qty_${ci.id}_${v.id}`}>Quantità </label>
                            <input id={`qty_${ci.id}_${v.id}`} name={`qty_${ci.id}_${v.id}`} type="number" min={0} max={20} defaultValue={0} className="input w-20 text-center" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-nero/65">Varianti in definizione: questo capo non è ancora ordinabile.</p>
                )}
              </section>
            ) : null,
          )}
          <section className="card">
            <label className="label" htmlFor="order-notes">Note per la segreteria (facoltative)</label>
            <textarea id="order-notes" name="notes" className="textarea" placeholder="Es. ritiro in sede, esigenze particolari…" />
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <p className="max-w-xl text-xs leading-relaxed text-nero/65">Inviando l'ordine accetti le condizioni indicate dalla campagna. Il pagamento viene registrato manualmente dalla segreteria (bonifico, contanti o POS).</p>
              <SubmitButton variant="primary">Invia ordine <Icon name="arrow" /></SubmitButton>
            </div>
          </section>
        </form>
      ) : expanded.length ? null : (
        <Notice tone="info">Questa campagna non ha ancora articoli pubblicati.</Notice>
      )}

      {campaign.termsMd ? <div className="mt-8 rounded-2xl border border-nero/10 bg-cream p-5 text-sm leading-relaxed text-nero/65 whitespace-pre-line">{campaign.termsMd}</div> : null}

      <section className="mt-12">
        <h2 className="panel-title mb-4">I miei ordini in questa campagna</h2>
        {myOrders.length ? (
          <div className="space-y-4">
            {myOrders.map((o) => {
              const payable = resolveStripePaymentTarget({
                targetType: "clothing_order",
                targetId: o.id,
                order: o,
                member: session.member,
              });
              const paymentLink = payable.ok && stripeState.availability.ready
                ? stripePaymentLinkFor(stripeState, "clothing_order", o.id)
                : "";
              return (
              <div key={o.id} className="card-flat">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-mono text-xs font-bold text-nero/65">{o.orderNumber}</div>
                    <div className="mt-1 text-sm text-nero/65">Inviato il {formatDate(o.submittedAt)}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={orderStatusTone(o.status)}>{orderStatusLabel(o.status)}</Badge>
                    <Badge tone={o.paymentStatus === "pagato" || o.paymentStatus === "esente" ? "ok" : "warn"}>{paymentStatusLabel(o.paymentStatus)}</Badge>
                    <span className="font-display text-2xl font-bold">{euro(o.totalCents)}</span>
                  </div>
                </div>
                {orderStage(o.status) === "pronto_ritiro" ? (
                  <div className="mt-3 rounded-xl border border-cyano/20 bg-cyano/[0.06] px-4 py-3 text-sm text-nero/75">
                    Pronto per il ritiro{campaign.pickupInfo ? `: ${campaign.pickupInfo}` : ""}. Mostra il numero d&apos;ordine alla segreteria quando ritiri.
                  </div>
                ) : null}
                {orderStage(o.status) === "consegnato" ? (
                  <div className="mt-3 text-xs text-nero/65">
                    Consegnato{o.deliveredAt ? ` il ${formatDate(o.deliveredAt)}` : ""}{o.pickedUpBy ? ` · ritirato da ${o.pickedUpBy}` : ""}.
                  </div>
                ) : null}
                <ul className="mt-4 space-y-1.5 border-t border-nero/10 pt-3 text-sm text-nero/70">
                  {(orderItemsByOrder[o.id] || []).map((it) => (
                    <li key={it.id} className="flex justify-between gap-4">
                      <span>{it.quantity} × {it.nameSnapshot}{it.variantLabel ? ` · ${it.variantLabel}` : ""}{Number(it.deliveredQty || 0) > 0 ? ` · ${it.deliveredQty} ritirati` : ""}</span>
                      <span className="font-semibold">{euro(it.lineTotalCents)}</span>
                    </li>
                  ))}
                </ul>
                {o.notes ? <p className="mt-3 text-xs text-nero/65">Note: {o.notes}</p> : null}
                {payable.ok && stripeState.availability.ready ? (
                  <div className="mt-4 border-t border-nero/10 pt-3">
                    <form action={startStripeCheckoutAction}>
                      <input type="hidden" name="target_type" value="clothing_order" />
                      <input type="hidden" name="target_id" value={o.id} />
                      <input type="hidden" name="back" value={`/area/vestiario/${campaignId}`} />
                      <SubmitButton variant="primary" className="btn-sm">
                        <Icon name="external" /> Paga online {euro(payable.amountCents)}
                      </SubmitButton>
                    </form>
                    <PaymentLinkBox url={paymentLink} />
                  </div>
                ) : null}
              </div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-nero/65">Nessun ordine inviato in questa campagna.</p>
        )}
      </section>
    </div>
  );
}


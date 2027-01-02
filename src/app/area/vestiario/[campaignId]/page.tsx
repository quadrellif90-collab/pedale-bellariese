import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import OrderGarmentPicker from "@/components/client/OrderGarmentPicker";
import OrderLiveTotal from "@/components/client/OrderLiveTotal";
import { mediaUrl } from "@/lib/storage";
import { PaymentLinkBox } from "@/components/PaymentLinkBox";
import { requireMemberPage } from "@/lib/auth";
import { COLLECTIONS, getDoc, listAllDocs, listDocs, where } from "@/lib/data";
import { campaignEffectiveStatus, campaignStatusLabel, orderStage, orderStatusLabel, orderStatusTone, paymentStatusLabel } from "@/lib/domain";
import { retryOrderNotificationAction, startStripeCheckoutAction, submitOrderAction } from "@/app/actions";
import { enrichOrderItems, matchedExistingOrderLines, memberCanEditOrder, orderIsDraft, orderPieces, primaryOrderForMember, variationFeeCents } from "@/lib/order-flow";
import { orderPickerKey } from "@/lib/order-picker";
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
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const primaryOrder = primaryOrderForMember(myOrders);
  const primaryItems = primaryOrder ? orderItemsByOrder[primaryOrder.id] || [] : [];
  const catalog = expanded.filter((entry) => entry.garment).map((entry) => ({
    campaignItem: entry.ci,
    garment: entry.garment,
    variants: entry.variants,
  }));
  const primaryByKey = matchedExistingOrderLines(catalog, primaryItems);
  for (const order of myOrders) {
    orderItemsByOrder[order.id] = enrichOrderItems(orderItemsByOrder[order.id] || [], catalog);
  }
  const editCheck = memberCanEditOrder(campaign, primaryOrder, session.member);
  const canOrder = editCheck.ok;
  const feeCents = variationFeeCents(campaign);
  const versions = primaryOrder
    ? (await listAllDocs(COLLECTIONS.orderVersions, [where("orderId", "==", primaryOrder.id)], null, 100).catch(() => []))
        .sort((a: any, b: any) => Number(b.version || 0) - Number(a.version || 0))
    : [];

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
      {ok ? <Notice tone="ok" className="mb-6">{ok === "bozza-salvata" ? "Bozza salvata: puoi modificarla fino alla chiusura." : ok === "ordine-salvato-notifica-da-controllare" ? "Ordine salvato, ma una notifica non è partita: puoi riprovarla qui sotto." : ok === "notifica-riprovata" ? "Notifica riprovata." : "Ordine salvato e confermato. Puoi modificarlo fino alla chiusura."}</Notice> : null}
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
        <form id="order-form" action={submitOrderAction} className="space-y-6">
          <ol className="grid gap-3 sm:grid-cols-3 text-sm font-semibold">
            <li className="card-flat">1 · Cerca il capo e apri la sua scheda foto</li>
            <li className="card-flat">2 · Scegli taglia dal menu, quantità e variazione{feeCents ? ` (+${euro(feeCents)}/pz)` : " (nessun supplemento applicato)"}</li>
            <li className="card-flat">3 · Salva bozza o invia: modificabile fino alla chiusura</li>
          </ol>
          <input type="hidden" name="campaign_id" value={campaignId} />
          {primaryOrder ? <><input type="hidden" name="order_id" value={primaryOrder.id} /><input type="hidden" name="expected_version" value={Number(primaryOrder.version || 1)} /></> : null}
          {primaryOrder ? <Notice tone="info">Stai modificando l'ordine {primaryOrder.orderNumber} · {orderStatusLabel(primaryOrder.status)} · versione {Number(primaryOrder.version || 1)}. Un solo ordine principale per campagna.</Notice> : null}
          <OrderGarmentPicker
            idPrefix="member-order"
            variationFeeCents={feeCents}
            items={expanded.filter(({ garment }) => garment).map(({ ci, garment, variants }) => ({
              campaignItemId: ci.id,
              name: garment.name,
              category: garment.category,
              description: garment.description,
              imageUrl: mediaUrl(garment.imageFileId) || garment.imageUrl,
              priceCents: Number(ci.priceCents || 0) > 0 ? Number(ci.priceCents) : Number(garment.basePriceCents || 0),
              maxPerMember: ci.maxPerMember ? Number(ci.maxPerMember) : undefined,
              variants: variants.map((variant) => ({
                id: variant.id,
                label: variant.label || [variant.size, variant.color].filter(Boolean).join(" · ") || "Variante",
                sku: variant.sku,
                priceCents: Number(variant.priceCents || 0) > 0 ? Number(variant.priceCents) : Number(ci.priceCents || 0) > 0 ? Number(ci.priceCents) : Number(garment.basePriceCents || 0),
              })),
            }))}
            initialLines={Object.fromEntries(
              expanded.flatMap(({ ci, variants }) => variants.flatMap((variant) => {
                const line = primaryByKey.get(orderPickerKey(ci.id, variant.id));
                return line ? [[orderPickerKey(ci.id, variant.id), { quantity: Number(line.quantity || 0), variation: line.variation || "" }]] : [];
              })),
            )}
          />
          <section className="card">
            <label className="label" htmlFor="order-notes">Note per la segreteria (facoltative)</label>
            <textarea id="order-notes" name="notes" defaultValue={primaryOrder?.notes || ""} data-initial-value={primaryOrder?.notes || ""} className="textarea" placeholder="Es. ritiro in sede, esigenze particolari…" />
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <p className="max-w-xl text-xs leading-relaxed text-nero/65">Bozza e ordine inviato restano modificabili fino alla chiusura. Ricevi conferma in-app, email, Telegram se collegato e push se attiva.</p>
              <div className="flex flex-wrap gap-2">
                <button type="submit" name="mode" value="bozza" className="btn-outline">Salva bozza</button>
                <button type="submit" name="mode" value="inviato" className="btn-primary">{primaryOrder && !orderIsDraft(primaryOrder) ? "Salva modifiche" : "Invia ordine"} <Icon name="arrow" /></button>
              </div>
            </div>
          </section>
          <OrderLiveTotal formId="order-form" variationFeeCents={feeCents} initialPieces={orderPieces(primaryItems)} initialTotalCents={Number(primaryOrder?.totalCents || 0)} />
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
                    <div className="mt-1 text-sm text-nero/65">{orderIsDraft(o) ? "Bozza salvata" : "Inviato"} il {formatDate(o.submittedAt || o.savedAt || o.updatedAt)} · versione {Number(o.version || 1)}{primaryOrder?.id === o.id ? " · ordine principale modificabile" : " · storico/secondo ordine"}</div>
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
                      <span>{it.quantity} × {it.nameSnapshot}{it.variantLabel ? ` · ${it.variantLabel}` : ""}{it.variation ? ` · variazione: ${it.variation}${Number(it.variationFeeCents || 0) ? ` (+${euro(it.variationFeeCents)}/pz)` : ""}` : ""}{Number(it.deliveredQty || 0) > 0 ? ` · ${it.deliveredQty} ritirati` : ""}</span>
                      <span className="font-semibold">{euro(it.lineTotalCents)}</span>
                    </li>
                  ))}
                </ul>
                {o.notes ? <p className="mt-3 text-xs text-nero/65">Note: {o.notes}</p> : null}
                {o.notificationStatus ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-nero/65">
                    <span>Notifiche: <strong>{o.notificationStatus.status}</strong>{o.notificationStatus.channels?.length ? ` (${o.notificationStatus.channels.join(", ")})` : ""}</span>
                    {["fallita", "parziale"].includes(o.notificationStatus.status) ? (
                      <form action={retryOrderNotificationAction}>
                        <input type="hidden" name="order_id" value={o.id} />
                        <input type="hidden" name="back" value={`/area/vestiario/${campaignId}`} />
                        <SubmitButton variant="outline" className="btn-sm">Riprova notifica</SubmitButton>
                      </form>
                    ) : null}
                  </div>
                ) : null}
                {primaryOrder?.id === o.id && versions.length ? (
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer font-bold">Storico versioni ({versions.length})</summary>
                    <ul className="mt-2 space-y-1 text-xs text-nero/65">
                      {versions.map((version: any) => <li key={version.id}>v{version.version} · {formatDateTime(version.createdAt)} · {version.actorName || version.actorKind} · {version.summary}</li>)}
                    </ul>
                  </details>
                ) : null}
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


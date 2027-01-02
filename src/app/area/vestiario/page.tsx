import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireMemberPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs, listDocs, where } from "@/lib/data";
import { campaignEffectiveStatus, campaignStatusLabel, orderStage, orderStatusLabel, orderStatusTone, paymentStatusLabel } from "@/lib/domain";
import { deliveredQtyFor, pickupSummary, remainingToDeliver } from "@/lib/clothing";
import { startStripeCheckoutAction } from "@/app/actions";
import { resolveStripePaymentTarget } from "@/lib/stripe";
import { loadStripePaymentState } from "@/lib/stripe-server";
import { formatDate, formatDateTime, euro } from "@/lib/utils";
import { ListToolbar } from "@/components/ListToolbar";
import { matches, param, sortRows } from "@/lib/list-filters";


export const dynamic = "force-dynamic";

export const metadata = { title: "Vestiario" };

export default async function AreaClothingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireMemberPage();
  const [campaigns, orders, stripeState] = await Promise.all([
    listDocs(COLLECTIONS.orderCampaigns, [], null, 100).catch(() => []),
    listDocs(COLLECTIONS.clothingOrders, [where("memberId", "==", session.member.id)], null, 100).catch(() => []),
    loadStripePaymentState(),
  ]);
  const sortedCampaigns = campaigns
    .filter((c) => c.status !== "draft")
    .sort((a, b) => String(a.opensAt || "").localeCompare(String(b.opensAt || "")));
  const campaignNames: Record<string, string> = {};
  for (const c of campaigns) campaignNames[c.id] = c.name || "Campagna";
  const sortedOrders = orders.sort((a, b) => String(b.submittedAt || "").localeCompare(String(a.submittedAt || "")));
  const pickupByCampaign: Record<string, string> = {};
  for (const c of campaigns) pickupByCampaign[c.id] = String(c.pickupInfo || "");
  const readyOrders = sortedOrders.filter((o) => orderStage(o.status) === "pronto_ritiro");
  const pickupNotes = Array.from(new Set(readyOrders.map((o) => pickupByCampaign[o.campaignId] || "").filter(Boolean))).join(" · ");
  const orderItems: any[] = (
    await Promise.all(
      sortedOrders.map((o) => listAllDocs(COLLECTIONS.orderItems, [where("orderId", "==", o.id)], null, 200).catch(() => [])),
    )
  ).flat();
  const pickup = pickupSummary(sortedOrders, orderItems);
  const q=param(sp,"q"),stato=param(sp,"stato"),pagamento=param(sp,"pagamento"),sort=param(sp,"sort")||"data",dir=param(sp,"dir")||"desc";
  const visibleOrders=sortRows(sortedOrders.filter(o=>matches(q,campaignNames[o.campaignId],o.status,o.paymentStatus,o.notes)&&(!stato||o.status===stato)&&(!pagamento||o.paymentStatus===pagamento)),sort,dir,(o,k)=>k==="totale"?Number(o.totalCents||0):k==="campagna"?campaignNames[o.campaignId]:k==="stato"?o.status:o.submittedAt||o.createdAt||"",["data","totale","campagna","stato"],"data");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const payableForOrder = (order: any) =>
    stripeState.availability.ready
      ? resolveStripePaymentTarget({ targetType: "clothing_order", targetId: order.id, order, member: session.member })
      : null;
  return (
    <div>
      <PageHeader
        kicker="Vestiario ufficiale"
        title="Ordini e taglie."
        intro="Scegli la campagna aperta, indica le quantità per ogni variante e invia il tuo ordine. Lo stato e il pagamento vengono aggiornati dalla segreteria."
      />
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {sp.ok === "ordine-inviato" ? <Notice tone="ok" className="mb-6">Ordine inviato! Trovi il riepilogo qui sotto. La segreteria ti contatterà per pagamento e ritiro.</Notice> : null}
      {sp.ok === "pagamento-online" ? <Notice tone="ok" className="mb-6">Pagamento completato su Stripe. L&apos;incasso viene registrato automaticamente.</Notice> : null}
      {stripeState.settings.enabled && !stripeState.availability.ready ? (
        <Notice tone="warn" className="mb-6">{stripeState.availability.memberMessage}</Notice>
      ) : null}
      {readyOrders.length ? (
        <Notice tone="ok" className="mb-6">
          {readyOrders.length === 1 ? "Un ordine è pronto per il ritiro." : `${readyOrders.length} ordini sono pronti per il ritiro.`}
          {pickupNotes ? ` ${pickupNotes}` : ""}
        </Notice>
      ) : null}

      <section className="mb-10">
        <h2 className="panel-title mb-4">Campagne</h2>
        {sortedCampaigns.length ? (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {sortedCampaigns.map((c) => {
              const status = campaignEffectiveStatus(c);
              return (
                <div key={c.id} className="card flex flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge tone={status === "open" ? "ok" : status === "scheduled" ? "info" : "neutral"}>{campaignStatusLabel(status)}</Badge>
                    {c.season ? <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-nero/65">{c.season}</span> : null}
                  </div>
                  <h3 className="mt-3 font-display text-3xl font-bold uppercase leading-none tracking-tight">{c.name}</h3>
                  {c.description ? <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-nero/60">{c.description}</p> : null}
                  <div className="mt-4 space-y-1.5 text-xs text-nero/65">
                    <div className="flex items-center gap-2"><Icon name="calendar" className="text-cyano-dark" /> Apre {formatDateTime(c.opensAt)}</div>
                    <div className="flex items-center gap-2"><Icon name="clock" className="text-cyano-dark" /> Chiude {formatDateTime(c.closesAt)}</div>
                  </div>
                  <div className="mt-5 pt-2">
                    {status === "open" ? (
                      <Link href={`/area/vestiario/${c.id}`} className="btn-primary btn-sm w-full">Ordina ora <Icon name="arrow" /></Link>
                    ) : status === "scheduled" ? (
                      <span className="block rounded-full bg-nero/[0.06] px-4 py-2.5 text-center text-xs font-bold uppercase tracking-[0.08em] text-nero/65">Apre presto</span>
                    ) : (
                      <Link href={`/area/vestiario/${c.id}`} className="btn-outline btn-sm w-full">Vedi dettagli</Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-nero/20 bg-cream/60 px-6 py-8 text-center text-sm text-nero/65">
            Nessuna campagna ordini disponibile al momento. Ti avviseremo all'apertura del prossimo ordine.
          </div>
        )}
      </section>

      <section>
        <h2 className="panel-title mb-4">I miei ordini</h2>
        <ListToolbar action="/area/vestiario" q={q} placeholder="Cerca campagna, stato…" fields={[{name:"stato",label:"Stato",value:stato,options:[...new Set(sortedOrders.map(o=>o.status).filter(Boolean))].map(v=>({value:v,label:orderStatusLabel(v)}))},{name:"pagamento",label:"Pagamento",value:pagamento,options:[...new Set(sortedOrders.map(o=>o.paymentStatus).filter(Boolean))].map(v=>({value:v,label:paymentStatusLabel(v)}))}]} sort={sort} dir={dir} sortOptions={[{value:"data",label:"Data"},{value:"totale",label:"Totale"},{value:"campagna",label:"Campagna"},{value:"stato",label:"Stato"}]} total={sortedOrders.length} shown={visibleOrders.length}/>
        {visibleOrders.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Ordine</th>
                  <th>Campagna</th>
                  <th>Inviato</th>
                  <th>Totale</th>
                  <th>Stato</th>
                  <th>Pagamento</th>
                </tr>
              </thead>
              <tbody>
                {visibleOrders.map((o) => {
                  const payable = payableForOrder(o);
                  return (
                    <tr key={o.id}>
                      <td className="font-mono text-xs font-bold"><Link href={`/area/vestiario/${o.campaignId}`} className="underline decoration-cyano decoration-2 underline-offset-4">{o.orderNumber || o.id.slice(0, 8)}</Link><div className="mt-1 font-sans font-normal text-nero/60">v{Number(o.version || 1)}{o.notificationStatus ? ` · notifiche ${o.notificationStatus.status}` : ""}</div></td>
                      <td className="font-semibold">{campaignNames[o.campaignId] || "—"}</td>
                      <td className="whitespace-nowrap text-nero/60">{formatDate(o.submittedAt || o.savedAt || o.updatedAt)}</td>
                      <td className="font-semibold">{euro(o.totalCents)}</td>
                      <td>
                        <Badge tone={orderStatusTone(o.status)}>{orderStatusLabel(o.status)}</Badge>
                        {orderStage(o.status) === "consegnato" && o.deliveredAt ? (
                          <div className="mt-1 text-[11px] text-nero/65">Consegnato il {formatDate(o.deliveredAt)}{o.pickedUpBy ? ` · ${o.pickedUpBy}` : ""}</div>
                        ) : null}
                      </td>
                      <td>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={o.paymentStatus === "pagato" || o.paymentStatus === "esente" ? "ok" : "warn"}>{paymentStatusLabel(o.paymentStatus)}</Badge>
                          {payable?.ok ? (
                            <form action={startStripeCheckoutAction}>
                              <input type="hidden" name="target_type" value="clothing_order" />
                              <input type="hidden" name="target_id" value={o.id} />
                              <input type="hidden" name="back" value="/area/vestiario" />
                              <SubmitButton variant="primary" className="btn-sm">Paga online {euro(payable.amountCents)}</SubmitButton>
                            </form>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-nero/65">{sortedOrders.length?"Nessun ordine corrisponde ai filtri.":"Non hai ancora effettuato ordini."}</p>
        )}
      </section>

      <section className="mt-10">
        <h2 className="panel-title mb-4">Riepilogo ritiri</h2>
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card">
            <div className="eyebrow mb-3">Da ritirare</div>
            {pickup.toPick.length ? (
              <div className="space-y-4">
                {pickup.toPick.map(({ order, items: rows }) => (
                  <div key={order.id}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-nero/65">{order.orderNumber}</span>
                      <Badge tone={orderStatusTone(order.status)}>{orderStatusLabel(order.status)}</Badge>
                    </div>
                    <div className="mt-1 text-xs text-nero/65">{campaignNames[order.campaignId] || "—"}</div>
                    {orderStage(order.status) === "pronto_ritiro" && pickupByCampaign[order.campaignId] ? (
                      <div className="mt-1 text-xs text-nero/75">{pickupByCampaign[order.campaignId]}</div>
                    ) : null}
                    <ul className="mt-2 space-y-1 text-sm text-nero/70">
                      {rows.map((item) => (
                        <li key={item.id} className="flex justify-between gap-4">
                          <span>{item.nameSnapshot}{item.variantLabel ? ` · ${item.variantLabel}` : ""}</span>
                          <span className="font-semibold">{remainingToDeliver(item)} pz</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-nero/65">Nessun capo da ritirare.</p>
            )}
          </div>
          <div className="card">
            <div className="eyebrow mb-3">Già consegnati</div>
            {pickup.delivered.length ? (
              <div className="space-y-4">
                {pickup.delivered.map(({ order, items: rows }, index) => (
                  <div key={`${order.id}-${index}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-nero/65">{order.orderNumber}</span>
                      <Badge tone={orderStatusTone(order.status)}>{orderStatusLabel(order.status)}</Badge>
                    </div>
                    <div className="mt-1 text-xs text-nero/65">
                      {campaignNames[order.campaignId] || "—"}
                      {order.deliveredAt ? ` · consegnato il ${formatDate(order.deliveredAt)}` : ""}
                      {order.pickedUpBy ? ` · ${order.pickedUpBy}` : ""}
                    </div>
                    <ul className="mt-2 space-y-1 text-sm text-nero/70">
                      {rows.map((item) => (
                        <li key={item.id} className="flex justify-between gap-4">
                          <span>{item.nameSnapshot}{item.variantLabel ? ` · ${item.variantLabel}` : ""}</span>
                          <span className="font-semibold">{deliveredQtyFor(order, item)} pz</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-nero/65">Nessun capo ancora consegnato.</p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}


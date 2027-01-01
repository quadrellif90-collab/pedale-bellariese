import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Icon, Notice, PageHeader, StatCard, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, getDoc, listAllDocs, where } from "@/lib/firebase";
import { orderStage, orderStatusLabel, orderStatusTone, paymentStatusLabel } from "@/lib/domain";
import { deliveredQtyFor, pickupSummary, remainingToDeliver } from "@/lib/clothing";
import { deliverOrderAction, updateOrderStatusAction } from "@/app/actions";
import { formatDate, formatDateTime, fullName, getErrorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Riepilogo ritiri" };

/**
 * Riepilogo ritiri per socio: capi da ritirare (ordinati o pronti) e capi già
 * consegnati, con la consegna che salva data e nome di chi ritira e scala le
 * giacenze del magazzino.
 */
export default async function MemberPickupPage({
  params,
  searchParams,
}: {
  params: Promise<{ memberId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { memberId } = await params;
  const sp = await searchParams;
  await requireStaffPage("clothing.manage");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  let member: any = null;
  let orders: any[] = [];
  let items: any[] = [];
  let campaigns: any[] = [];
  let loadError = "";
  try {
    [member, orders, items, campaigns] = await Promise.all([
      getDoc(COLLECTIONS.members, memberId),
      listAllDocs(COLLECTIONS.clothingOrders, [where("memberId", "==", memberId)], null, 1000),
      listAllDocs(COLLECTIONS.orderItems, [], null, 5000),
      listAllDocs(COLLECTIONS.orderCampaigns, [], null, 500),
    ]);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  if (!loadError && !member) notFound();
  const campaignNames: Record<string, string> = {};
  for (const c of campaigns) campaignNames[c.id] = c.name || "Campagna";
  const myOrderIds = new Set(orders.map((o) => o.id));
  const myItems = items.filter((item) => myOrderIds.has(item.orderId));
  const { toPick, delivered } = pickupSummary(orders, myItems);
  const toPickQty = toPick.reduce((sum, group) => sum + group.items.reduce((n, item) => n + remainingToDeliver(item), 0), 0);
  const deliveredQty = delivered.reduce((sum, group) => sum + group.items.reduce((n, item) => n + deliveredQtyFor(group.order, item), 0), 0);
  const readyOrders = toPick.filter((group) => orderStage(group.order.status) === "pronto_ritiro");

  return (
    <div>
      <Link href="/gestione/vestiario" className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero">
        <Icon name="arrow" className="rotate-180" /> Vestiario
      </Link>
      <PageHeader
        kicker="Vestiario · Ritiri"
        title={member ? `Ritiri di ${fullName(member)}` : "Riepilogo ritiri"}
        intro="Capi da ritirare e capi già consegnati di questo socio. La consegna salva data e nome di chi ritira e scala le giacenze del magazzino."
        actions={
          <Link href={`/gestione/soci/${memberId}`} className="btn-outline btn-sm">Scheda socio</Link>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok === "consegnato" ? <Notice tone="ok" className="mb-6">Consegna registrata: giacenze aggiornate.</Notice> : null}
      {ok === "ordine" ? <Notice tone="ok" className="mb-6">Ordine aggiornato.</Notice> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Capi da ritirare" value={String(toPickQty)} hint={`${toPick.length} ordini in sospeso`} />
        <StatCard label="Pronti per il ritiro" value={String(readyOrders.length)} hint="Ordini da consegnare" />
        <StatCard label="Già consegnati" value={String(deliveredQty)} hint={`${delivered.length} ordini consegnati`} />
      </div>

      <section className="mt-8">
        <h2 className="panel-title mb-4">Da ritirare</h2>
        {toPick.length ? (
          <div className="space-y-5">
            {toPick.map(({ order, items: rows }) => {
              const stage = orderStage(order.status);
              const partial = rows.some((item) => Number(item.deliveredQty || 0) > 0);
              return (
                <article key={order.id} className="card">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-nero/65">{order.orderNumber}</span>
                        <Badge tone={orderStatusTone(order.status)}>{orderStatusLabel(order.status)}</Badge>
                        <Badge tone={order.paymentStatus === "pagato" || order.paymentStatus === "esente" ? "ok" : "warn"}>{paymentStatusLabel(order.paymentStatus)}</Badge>
                      </div>
                      <div className="mt-1 text-sm text-nero/65">{campaignNames[order.campaignId] || "Campagna"} · inviato il {formatDate(order.submittedAt)}</div>
                    </div>
                    {stage === "ordinato" ? (
                      <form action={updateOrderStatusAction}>
                        <input type="hidden" name="order_id" value={order.id} />
                        <input type="hidden" name="status" value="pronto_ritiro" />
                        <input type="hidden" name="back" value={`/gestione/vestiario/ritiri/${memberId}`} />
                        <SubmitButton variant="dark" className="btn-sm">Segna pronto per il ritiro</SubmitButton>
                      </form>
                    ) : null}
                  </div>

                  <div className="mt-4 space-y-1.5 rounded-xl border border-nero/10 bg-paper/60 px-4 py-3 text-sm">
                    {rows.map((item) => (
                      <div key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>{item.nameSnapshot}{item.variantLabel ? ` · ${item.variantLabel}` : ""}</span>
                        <span className="text-xs text-nero/65">
                          {Number(item.deliveredQty || 0) > 0 ? `${Number(item.deliveredQty || 0)} di ${item.quantity} già ritirati · ` : ""}da ritirare {remainingToDeliver(item)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {stage === "pronto_ritiro" ? (
                    <form action={deliverOrderAction} className="mt-4 grid gap-3 border-t border-nero/10 pt-4">
                      <input type="hidden" name="order_id" value={order.id} />
                      <div className="eyebrow">Registra consegna{partial ? " (parziale)" : ""}</div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {rows.map((item) => (
                          <div key={item.id}>
                            <label htmlFor={`qty_${item.id}`} className="label">{item.nameSnapshot}{item.variantLabel ? ` · ${item.variantLabel}` : ""} · quantità</label>
                            <input id={`qty_${item.id}`} name={`qty_${item.id}`} type="number" min={0} max={remainingToDeliver(item)} defaultValue={remainingToDeliver(item)} className="input" />
                          </div>
                        ))}
                      </div>
                      <div>
                        <label htmlFor={`pickup_${order.id}`} className="label">Chi ritira *</label>
                        <input id={`pickup_${order.id}`} name="picked_up_by" required className="input" placeholder="Nome e cognome di chi ritira" />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="max-w-md text-xs leading-relaxed text-nero/65">Puoi consegnare al massimo i capi ordinati: le quantità scalano le giacenze per variante.</p>
                        <SubmitButton variant="primary" className="btn-sm">Consegna <Icon name="check" /></SubmitButton>
                      </div>
                    </form>
                  ) : stage === "ordinato" ? (
                    <p className="mt-4 border-t border-nero/10 pt-3 text-xs text-nero/65">Segna «Pronto per il ritiro» quando i capi arrivano: solo allora si registra la consegna.</p>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-nero/20 bg-cream/60 px-6 py-8 text-center text-sm text-nero/65">Nessun capo da ritirare per questo socio.</div>
        )}
      </section>

      <section className="mt-10">
        <h2 className="panel-title mb-4">Già consegnati</h2>
        {delivered.length ? (
          <div className="space-y-3">
            {delivered.map(({ order, items: rows }, index) => {
              const stage = orderStage(order.status);
              return (
                <article key={`${order.id}-${index}`} className="card-flat">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold text-nero/65">{order.orderNumber}</span>
                      <span className="ml-2 text-sm font-semibold">{campaignNames[order.campaignId] || "Campagna"}</span>
                    </div>
                    <Badge tone={orderStatusTone(order.status)}>{orderStatusLabel(order.status)}</Badge>
                  </div>
                  <div className="mt-2 text-xs text-nero/65">
                    {order.deliveredAt ? `${stage === "consegnato" ? "Consegnato" : "Consegna registrata"} il ${formatDateTime(order.deliveredAt)}` : "Consegna registrata"}
                    {order.pickedUpBy ? ` · ritirato da ${order.pickedUpBy}` : ""}
                  </div>
                  <ul className="mt-3 space-y-1 border-t border-nero/10 pt-3 text-sm text-nero/70">
                    {rows.map((item) => (
                      <li key={item.id} className="flex justify-between gap-4">
                        <span>{item.nameSnapshot}{item.variantLabel ? ` · ${item.variantLabel}` : ""}</span>
                        <span className="font-semibold">{deliveredQtyFor(order, item)} pz</span>
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-nero/65">Nessun capo consegnato per questo socio.</p>
        )}
      </section>
    </div>
  );
}

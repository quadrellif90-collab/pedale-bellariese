import Link from "next/link";
import { notFound } from "next/navigation";
import { Query } from "node-appwrite";
import { Badge, Icon, Notice, PageHeader } from "@/components/ui";
import { requireMemberPage } from "@/lib/auth";
import { getRowSafe, listAllRows, safeListRows } from "@/lib/appwrite/server";
import { campaignEffectiveStatus, campaignStatusLabel, orderStatusLabel, paymentStatusLabel } from "@/lib/domain";
import { submitOrderAction } from "@/app/actions";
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
  const campaign = await getRowSafe("order_campaigns", campaignId).catch(() => null);
  if (!campaign) notFound();
  const status = campaignEffectiveStatus(campaign);
  const items = (await safeListRows("campaign_items", [Query.equal("campaign_id", [campaignId])], 100)).filter((i) => i.active !== false);
  const expanded = await Promise.all(
    items.map(async (ci) => {
      const garment = await getRowSafe("garments", ci.garment_id).catch(() => null);
      const variants = garment
        ? (await safeListRows("garment_variants", [Query.equal("garment_id", [garment.$id])], 100)).filter((v) => v.active !== false)
        : [];
      return { ci, garment, variants };
    }),
  );
  const myOrders = (await safeListRows("clothing_orders", [Query.equal("campaign_id", [campaignId]), Query.equal("member_id", [session.member.$id])], 100)).sort((a, b) =>
    String(b.submitted_at || "").localeCompare(String(a.submitted_at || "")),
  );
  const orderItemsByOrder: Record<string, any[]> = {};
  for (const o of myOrders) {
    orderItemsByOrder[o.$id] = await listAllRows("order_items", [Query.equal("order_id", [o.$id])], 200).catch(() => []);
  }
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const canOrder = status === "open" && session.member.status === "attivo";

  return (
    <div>
      <Link href="/area/vestiario" className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/50 hover:text-nero">
        <Icon name="arrow" className="rotate-180" /> Vestiario
      </Link>
      <PageHeader
        kicker={`Campagna ordini${campaign.season ? ` Â· ${campaign.season}` : ""}`}
        title={campaign.name || "Campagna"}
        intro={campaign.description || undefined}
        actions={<Badge tone={status === "open" ? "ok" : status === "scheduled" ? "info" : "neutral"}>{campaignStatusLabel(status)}</Badge>}
      />
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="card-flat">
          <div className="eyebrow">Apertura</div>
          <div className="mt-1 font-semibold">{formatDateTime(campaign.opens_at)}</div>
        </div>
        <div className="card-flat">
          <div className="eyebrow">Chiusura</div>
          <div className="mt-1 font-semibold">{formatDateTime(campaign.closes_at)}</div>
        </div>
        <div className="card-flat">
          <div className="eyebrow">Ritiro</div>
          <div className="mt-1 text-sm text-nero/70">{campaign.pickup_info || "Comunicato dalla segreteria"}</div>
        </div>
      </div>

      {status !== "open" ? (
        <Notice tone={status === "scheduled" ? "info" : "warn"} className="mb-6">
          {status === "scheduled" ? `Gli ordini apriranno il ${formatDateTime(campaign.opens_at)}.` : "Questa campagna non accetta nuovi ordini in questo momento."} Puoi comunque consultare i tuoi ordini qui sotto.
        </Notice>
      ) : session.member.status !== "attivo" ? (
        <Notice tone="warn" className="mb-6">La tua scheda socio non Ã¨ ancora attiva: potrai ordinare dopo l&apos;approvazione della segreteria.</Notice>
      ) : null}

      {canOrder && expanded.length ? (
        <form action={submitOrderAction} className="space-y-6">
          <input type="hidden" name="campaign_id" value={campaignId} />
          {expanded.map(({ ci, garment, variants }) =>
            garment ? (
              <section key={ci.$id} className="card">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-nero/10 pb-4">
                  <div>
                    <div className="eyebrow">{garment.category || "Abbigliamento"}</div>
                    <h2 className="mt-1 font-display text-3xl font-bold uppercase leading-none tracking-tight">{garment.name}</h2>
                    {garment.description ? <p className="mt-2 max-w-2xl text-sm leading-relaxed text-nero/60">{garment.description}</p> : null}
                  </div>
                  <div className="text-right">
                    <div className="font-display text-3xl font-bold">{euro(Number(ci.price_cents || 0) > 0 ? ci.price_cents : garment.base_price_cents)}</div>
                    {ci.max_per_member ? <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-nero/45">Massimo {ci.max_per_member} pz per socio</div> : null}
                  </div>
                </div>
                {variants.length ? (
                  <div className="mt-4 space-y-2.5">
                    {variants.map((v) => {
                      const price = Number(v.price_cents || 0) > 0 ? Number(v.price_cents) : Number(ci.price_cents || 0) > 0 ? Number(ci.price_cents) : Number(garment.base_price_cents || 0);
                      return (
                        <div key={v.$id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                          <div>
                            <div className="font-semibold">{v.label || [v.size, v.color].filter(Boolean).join(" Â· ")}</div>
                            <div className="text-xs text-nero/50">{v.sku ? `Cod. ${v.sku} Â· ` : ""}{euro(price)}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <label className="text-xs font-bold uppercase tracking-[0.08em] text-nero/50" htmlFor={`qty_${ci.$id}_${v.$id}`}>QuantitÃ </label>
                            <input id={`qty_${ci.$id}_${v.$id}`} name={`qty_${ci.$id}_${v.$id}`} type="number" min={0} max={20} defaultValue={0} className="input w-20 text-center" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-nero/55">Varianti in definizione: questo capo non Ã¨ ancora ordinabile.</p>
                )}
              </section>
            ) : null,
          )}
          <section className="card">
            <label className="label" htmlFor="order-notes">Note per la segreteria (facoltative)</label>
            <textarea id="order-notes" name="notes" className="textarea" placeholder="Es. ritiro in sede, esigenze particolariâ€¦" />
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <p className="max-w-xl text-xs leading-relaxed text-nero/50">Inviando l&apos;ordine accetti le condizioni indicate dalla campagna. Il pagamento viene registrato manualmente dalla segreteria (bonifico, contanti o POS).</p>
              <button type="submit" className="btn-primary">Invia ordine <Icon name="arrow" /></button>
            </div>
          </section>
        </form>
      ) : expanded.length ? null : (
        <Notice tone="info">Questa campagna non ha ancora articoli pubblicati.</Notice>
      )}

      {campaign.terms_md ? <div className="mt-8 rounded-2xl border border-nero/10 bg-cream p-5 text-sm leading-relaxed text-nero/65 whitespace-pre-line">{campaign.terms_md}</div> : null}

      <section className="mt-12">
        <h2 className="panel-title mb-4">I miei ordini in questa campagna</h2>
        {myOrders.length ? (
          <div className="space-y-4">
            {myOrders.map((o) => (
              <div key={o.$id} className="card-flat">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-mono text-xs font-bold text-nero/50">{o.order_number}</div>
                    <div className="mt-1 text-sm text-nero/55">Inviato il {formatDate(o.submitted_at)}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={o.status === "annullata" ? "danger" : o.status === "consegnata" ? "ok" : "info"}>{orderStatusLabel(o.status)}</Badge>
                    <Badge tone={o.payment_status === "pagato" || o.payment_status === "esente" ? "ok" : "warn"}>{paymentStatusLabel(o.payment_status)}</Badge>
                    <span className="font-display text-2xl font-bold">{euro(o.total_cents)}</span>
                  </div>
                </div>
                <ul className="mt-4 space-y-1.5 border-t border-nero/10 pt-3 text-sm text-nero/70">
                  {(orderItemsByOrder[o.$id] || []).map((it) => (
                    <li key={it.$id} className="flex justify-between gap-4">
                      <span>{it.quantity}Ã— {it.name_snapshot}{it.variant_label ? ` Â· ${it.variant_label}` : ""}</span>
                      <span className="font-semibold">{euro(it.line_total_cents)}</span>
                    </li>
                  ))}
                </ul>
                {o.notes ? <p className="mt-3 text-xs text-nero/50">Note: {o.notes}</p> : null}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-nero/55">Nessun ordine inviato in questa campagna.</p>
        )}
      </section>
    </div>
  );
}


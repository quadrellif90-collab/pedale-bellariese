import Link from "next/link";
import { Badge, Icon, Notice, PageHeader } from "@/components/ui";
import { requireMemberPage } from "@/lib/auth";
import { COLLECTIONS, listDocs, where } from "@/lib/firebase";
import { campaignEffectiveStatus, campaignStatusLabel, orderStatusLabel, paymentStatusLabel } from "@/lib/domain";
import { formatDate, formatDateTime, euro } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Vestiario" };

export default async function AreaClothingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireMemberPage();
  const [campaigns, orders] = await Promise.all([
    listDocs(COLLECTIONS.orderCampaigns, [], null, 100).catch(() => []),
    listDocs(COLLECTIONS.clothingOrders, [where("memberId", "==", session.member.id)], null, 100).catch(() => []),
  ]);
  const sortedCampaigns = campaigns
    .filter((c) => c.status !== "draft")
    .sort((a, b) => String(a.opensAt || "").localeCompare(String(b.opensAt || "")));
  const campaignNames: Record<string, string> = {};
  for (const c of campaigns) campaignNames[c.id] = c.name || "Campagna";
  const sortedOrders = orders.sort((a, b) => String(b.submittedAt || "").localeCompare(String(a.submittedAt || "")));
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  return (
    <div>
      <PageHeader
        kicker="Vestiario ufficiale"
        title="Ordini e taglie."
        intro="Scegli la campagna aperta, indica le quantità per ogni variante e invia il tuo ordine. Lo stato e il pagamento vengono aggiornati dalla segreteria."
      />
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {sp.ok === "ordine-inviato" ? <Notice tone="ok" className="mb-6">Ordine inviato! Trovi il riepilogo qui sotto. La segreteria ti contatterà per pagamento e ritiro.</Notice> : null}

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
        {sortedOrders.length ? (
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
                {sortedOrders.map((o) => (
                  <tr key={o.id}>
                    <td className="font-mono text-xs font-bold">{o.orderNumber || o.id.slice(0, 8)}</td>
                    <td className="font-semibold">{campaignNames[o.campaignId] || "—"}</td>
                    <td className="whitespace-nowrap text-nero/60">{formatDate(o.submittedAt)}</td>
                    <td className="font-semibold">{euro(o.totalCents)}</td>
                    <td><Badge tone={o.status === "consegnata" ? "ok" : o.status === "annullata" ? "danger" : "info"}>{orderStatusLabel(o.status)}</Badge></td>
                    <td><Badge tone={o.paymentStatus === "pagato" || o.paymentStatus === "esente" ? "ok" : "warn"}>{paymentStatusLabel(o.paymentStatus)}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-nero/65">Non hai ancora effettuato ordini.</p>
        )}
      </section>
    </div>
  );
}


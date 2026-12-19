import { Badge, Icon, Notice, PageHeader, StatCard } from "@/components/ui";
import { hasPermission, requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase";
import { campaignEffectiveStatus, campaignStatusLabel, orderStatusLabel, paymentStatusLabel } from "@/lib/domain";
import {
  addCampaignItemAction,
  adminRecordPaymentAction,
  saveCampaignAction,
  saveGarmentAction,
  saveVariantAction,
  updateOrderStatusAction,
} from "@/app/actions";
import { euro, formatDate, formatDateTime, fullName, getErrorMessage, isoToLocalInput, todayInRome } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Vestiario" };

export default async function AdminClothingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireStaffPage("clothing.manage");
  const canPay = hasPermission(session, "payments.manage");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  let garments: any[] = [], variants: any[] = [], campaigns: any[] = [], items: any[] = [], orders: any[] = [], members: any[] = [];
  let loadError = "";
  try {
    [garments, variants, campaigns, items, orders, members] = await Promise.all([
      listAllDocs(COLLECTIONS.garments, [], null, 500),
      listAllDocs(COLLECTIONS.garmentVariants, [], null, 1000),
      listAllDocs(COLLECTIONS.orderCampaigns, [], null, 500),
      listAllDocs(COLLECTIONS.campaignItems, [], null, 1000),
      listAllDocs(COLLECTIONS.clothingOrders, [], null, 2000),
      listAllDocs(COLLECTIONS.members, [], null, 5000),
    ]);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const membersById: Record<string, any> = {};
  for (const m of members) membersById[m.id] = m;
  const garmentsById: Record<string, any> = {};
  for (const g of garments) garmentsById[g.id] = g;
  const campaignsById: Record<string, any> = {};
  for (const c of campaigns) campaignsById[c.id] = c;
  campaigns.sort((a, b) => String(b.opens_at || "").localeCompare(String(a.opens_at || "")));
  orders.sort((a, b) => String(b.submitted_at || "").localeCompare(String(a.submitted_at || "")));
  const openCampaigns = campaigns.filter((c) => campaignEffectiveStatus(c) === "open");
  const workingOrders = orders.filter((o) => ["inviata", "confermata"].includes(o.status));

  return (
    <div>
      <PageHeader
        kicker="Vestiario e ordini"
        title="Vestiario."
        intro="Catalogo, varianti, campagne a finestra e ordini dei soci. Tutto quello che serve per raccogliere le taglie e preparare il riepilogo per il fornitore."
        actions={
          <>
            <a href="#nuova-campagna" className="btn-primary btn-sm"><Icon name="plus" /> Nuova campagna</a>
            <a href="#nuovo-capo" className="btn-outline btn-sm"><Icon name="plus" /> Nuovo capo</a>
          </>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok ? <Notice tone="ok" className="mb-6">Operazione completata ({ok}).</Notice> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Campagne aperte" value={String(openCampaigns.length)} hint={`${campaigns.length} campagne totali`} />
        <StatCard label="Ordini in lavorazione" value={String(workingOrders.length)} hint={`${orders.length} ordini totali`} />
        <StatCard label="Capi a catalogo" value={String(garments.length)} hint={`${variants.length} varianti`} />
        <StatCard label="Campagne in bozza" value={String(campaigns.filter((c) => c.status === "draft").length)} hint="Da aprire o completare" />
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <section>
          <h2 className="panel-title mb-4">Campagne ordini</h2>
          <div className="space-y-4">
            {campaigns.length ? campaigns.map((c) => {
              const status = campaignEffectiveStatus(c);
              const cItems = items.filter((i) => i.campaignId === c.id);
              return (
                <article key={c.id} className="card">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={status === "open" ? "ok" : status === "scheduled" ? "info" : status === "draft" ? "warn" : "neutral"}>{campaignStatusLabel(status)}</Badge>
                        {c.season ? <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-nero/45">{c.season}</span> : null}
                      </div>
                      <h3 className="mt-2 font-display text-3xl font-bold uppercase leading-none tracking-tight">{c.name}</h3>
                      <div className="mt-2 text-xs text-nero/55">Apre {formatDateTime(c.opensAt)} · Chiude {formatDateTime(c.closesAt)}</div>
                    </div>
                    <span className="text-xs font-semibold text-nero/50">{cItems.length} articoli</span>
                  </div>
                  {c.description ? <p className="mt-2 text-sm leading-relaxed text-nero/60">{c.description}</p> : null}
                  {cItems.length ? (
                    <div className="mt-4 space-y-1.5">
                      {cItems.map((ci) => {
                        const g = garmentsById[ci.garment_id];
                        return (
                          <div key={ci.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-paper/70 px-3 py-2 text-sm">
                            <span className="font-semibold">{g?.name || "Capo"}</span>
                            <span className="text-xs text-nero/55">{euro(Number(ci.priceCents || 0) > 0 ? ci.priceCents : g?.base_price_cents)} {ci.maxPerMember ? `· max ${ci.maxPerMember} pz` : ""}</span>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                  <details className="mt-4 border-t border-nero/10 pt-3">
                    <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-nero">Aggiungi capo alla campagna</summary>
                    <form action={addCampaignItemAction} className="mt-3 grid gap-3 sm:grid-cols-[1fr_120px_120px_auto]">
                      <input type="hidden" name="campaign_id" value={c.id} />
                      <div>
                        <label className="label">Capo</label>
                        <select name="garment_id" required className="select">
                          <option value="">Seleziona…</option>
                          {garments.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="label">Prezzo €</label>
                        <input name="price" className="input" placeholder="0,00" />
                      </div>
                      <div>
                        <label className="label">Max per socio</label>
                        <input name="max_per_member" type="number" min={0} defaultValue={0} className="input" />
                      </div>
                      <div className="flex items-end">
                        <button type="submit" className="btn-dark btn-sm w-full">Aggiungi</button>
                      </div>
                    </form>
                  </details>
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-nero/50">Modifica campagna / apri / chiudi</summary>
                    <form action={saveCampaignAction} className="mt-3 grid gap-3 sm:grid-cols-2">
                      <input type="hidden" name="campaign_id" value={c.id} />
                      <div>
                        <label className="label">Nome</label>
                        <input name="name" defaultValue={c.name || ""} required className="input" />
                      </div>
                      <div>
                        <label className="label">Stagione</label>
                        <input name="season" defaultValue={c.season || ""} className="input" />
                      </div>
                      <div>
                        <label className="label">Apertura</label>
                        <input name="opens_at" type="datetime-local" defaultValue={isoToLocalInput(c.opensAt)} className="input" />
                      </div>
                      <div>
                        <label className="label">Chiusura</label>
                        <input name="closes_at" type="datetime-local" defaultValue={isoToLocalInput(c.closesAt)} className="input" />
                      </div>
                      <div>
                        <label className="label">Stato</label>
                        <select name="status" defaultValue={c.status || "draft"} className="select">
                          <option value="draft">Bozza</option>
                          <option value="open">Aperta (ordini attivi nella finestra)</option>
                          <option value="closed">Chiusa</option>
                          <option value="completed">Completata</option>
                        </select>
                      </div>
                      <div>
                        <label className="label">Informazioni ritiro</label>
                        <input name="pickup_info" defaultValue={c.pickupInfo || ""} className="input" />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="label">Descrizione</label>
                        <textarea name="description" defaultValue={c.description || ""} className="textarea" />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="label">Note / condizioni</label>
                        <textarea name="terms_md" defaultValue={c.termsMd || ""} className="textarea" />
                      </div>
                      <div className="sm:col-span-2">
                        <button type="submit" className="btn-primary btn-sm">Salva campagna</button>
                      </div>
                    </form>
                  </details>
                </article>
              );
            }) : <p className="text-sm text-nero/55">Nessuna campagna creata.</p>}
          </div>

          <details id="nuova-campagna" className="card mt-6" open={campaigns.length === 0}>
            <summary className="cursor-pointer list-none">
              <span className="panel-title">Nuova campagna ordini</span>
              <span className="mt-1 block text-sm text-nero/55">Definisci la finestra: gli ordini dei soci sono accettati solo tra apertura e chiusura.</span>
            </summary>
            <form action={saveCampaignAction} className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Nome *</label>
                <input name="name" required className="input" placeholder="Es. Collezione Primavera 2026" />
              </div>
              <div>
                <label className="label">Stagione</label>
                <input name="season" className="input" placeholder="Es. 2026" />
              </div>
              <div>
                <label className="label">Apertura</label>
                <input name="opens_at" type="datetime-local" className="input" />
              </div>
              <div>
                <label className="label">Chiusura</label>
                <input name="closes_at" type="datetime-local" className="input" />
              </div>
              <div>
                <label className="label">Stato</label>
                <select name="status" className="select">
                  <option value="draft">Bozza</option>
                  <option value="open">Aperta</option>
                </select>
              </div>
              <div>
                <label className="label">Ritiro</label>
                <input name="pickup_info" className="input" placeholder="Es. in sede il venerdÃ¬ sera" />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Descrizione</label>
                <textarea name="description" className="textarea" />
              </div>
              <div className="sm:col-span-2">
                <button type="submit" className="btn-primary">Crea campagna <Icon name="arrow" /></button>
              </div>
            </form>
          </details>
        </section>

        <section>
          <h2 className="panel-title mb-4">Capi e varianti</h2>
          <div className="space-y-4">
            {garments.length ? garments.map((g) => {
              const vs = variants.filter((v) => v.garmentId === g.id);
              return (
                <article key={g.id} className="card-flat">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="eyebrow">{g.category || "Abbigliamento"}</div>
                      <h3 className="mt-1 font-display text-2xl font-bold uppercase leading-none tracking-tight">{g.name}</h3>
                      <div className="mt-1 text-sm text-nero/55">{euro(g.basePriceCents)} · {vs.length} varianti</div>
                    </div>
                    <Badge tone={g.active !== false ? "ok" : "neutral"}>{g.active !== false ? "Attivo" : "Disattivo"}</Badge>
                  </div>
                  {vs.length ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {vs.map((v) => (
                        <span key={v.id} className="rounded-full border border-nero/15 px-2.5 py-1 text-[11px] font-semibold text-nero/65">{v.label || [v.size, v.color].filter(Boolean).join(" · ")}{Number(v.priceCents || 0) > 0 ? ` · ${euro(v.priceCents)}` : ""}</span>
                      ))}
                    </div>
                  ) : null}
                  <details className="mt-3">
                    <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-nero">Aggiungi variante</summary>
                    <form action={saveVariantAction} className="mt-3 grid gap-2 sm:grid-cols-2">
                      <input type="hidden" name="garment_id" value={g.id} />
                      <div>
                        <label className="label">Etichetta</label>
                        <input name="label" className="input" placeholder="Es. L · Blu notte" />
                      </div>
                      <div>
                        <label className="label">SKU</label>
                        <input name="sku" className="input" />
                      </div>
                      <div>
                        <label className="label">Taglia</label>
                        <input name="size" className="input" />
                      </div>
                      <div>
                        <label className="label">Colore</label>
                        <input name="color" className="input" />
                      </div>
                      <div>
                        <label className="label">Prezzo €</label>
                        <input name="price" className="input" placeholder="0,00" />
                      </div>
                      <div className="flex items-end">
                        <label className="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" name="active" defaultChecked className="checkbox" /> Attiva</label>
                      </div>
                      <div className="sm:col-span-2">
                        <button type="submit" className="btn-dark btn-sm w-full">Aggiungi variante</button>
                      </div>
                    </form>
                  </details>
                </article>
              );
            }) : <p className="text-sm text-nero/55">Nessun capo a catalogo.</p>}
          </div>

          <details id="nuovo-capo" className="card mt-6" open={garments.length === 0}>
            <summary className="cursor-pointer list-none">
              <span className="panel-title">Nuovo capo</span>
              <span className="mt-1 block text-sm text-nero/55">Aggiungi un capo al catalogo; potrai inserirlo nelle campagne e aggiungere le varianti.</span>
            </summary>
            <form action={saveGarmentAction} className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Nome *</label>
                <input name="name" required className="input" placeholder="Es. Maglia estiva" />
              </div>
              <div>
                <label className="label">Categoria</label>
                <input name="category" className="input" placeholder="Es. Maglie, Pantaloncini" />
              </div>
              <div>
                <label className="label">Prezzo base €</label>
                <input name="base_price" className="input" placeholder="0,00" />
              </div>
              <div>
                <label className="label">Immagine</label>
                <input name="image" type="file" accept="image/*" className="input py-2" />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Descrizione</label>
                <textarea name="description" className="textarea" />
              </div>
              <div className="sm:col-span-2 flex items-center gap-4">
                <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="active" defaultChecked className="checkbox" /> Attivo</label>
                <button type="submit" className="btn-primary">Crea capo <Icon name="arrow" /></button>
              </div>
            </form>
          </details>
        </section>
      </div>

      <section className="card mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Ordini dei soci</h2>
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/40">{orders.length} ordini</span>
        </div>
        {orders.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Ordine</th>
                  <th>Socio</th>
                  <th>Campagna</th>
                  <th>Inviato</th>
                  <th>Totale</th>
                  <th>Stato</th>
                  <th>Pagamento</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {orders.slice(0, 200).map((o) => (
                  <tr key={o.id}>
                    <td className="font-mono text-xs font-bold">{o.orderNumber}</td>
                    <td className="font-semibold">{membersById[o.memberId] ? fullName(membersById[o.memberId]) : "—"}</td>
                    <td>{campaignsById[o.campaignId]?.name || "—"}</td>
                    <td className="whitespace-nowrap text-nero/60">{formatDate(o.submittedAt)}</td>
                    <td className="font-semibold">{euro(o.totalCents)}</td>
                    <td><Badge tone={o.status === "consegnata" ? "ok" : o.status === "annullata" ? "danger" : "info"}>{orderStatusLabel(o.status)}</Badge></td>
                    <td><Badge tone={o.paymentStatus === "pagato" || o.paymentStatus === "esente" ? "ok" : "warn"}>{paymentStatusLabel(o.paymentStatus)}</Badge></td>
                    <td>
                      <details>
                        <summary className="btn-outline btn-sm cursor-pointer list-none">Gestisci</summary>
                        <div className="mt-2 w-[280px] rounded-2xl border border-nero/10 bg-cream p-4 shadow-lg">
                          <form action={updateOrderStatusAction} className="grid gap-3">
                            <input type="hidden" name="order_id" value={o.id} />
                            <div>
                              <label className="label">Stato ordine</label>
                              <select name="status" defaultValue={o.status || "inviata"} className="select">
                                <option value="inviata">Inviata</option>
                                <option value="confermata">Confermata</option>
                                <option value="consegnata">Consegnata</option>
                                <option value="annullata">Annullata</option>
                              </select>
                            </div>
                            <div>
                              <label className="label">Pagamento</label>
                              <select name="payment_status" defaultValue={o.paymentStatus || "da_pagare"} className="select">
                                <option value="da_pagare">Da pagare</option>
                                <option value="parziale">Parziale</option>
                                <option value="pagato">Pagato</option>
                                <option value="esente">Esente</option>
                              </select>
                            </div>
                            <div>
                              <label className="label">Note</label>
                              <textarea name="notes" defaultValue={o.notes || ""} className="textarea min-h-[70px]" />
                            </div>
                            <button type="submit" className="btn-primary btn-sm">Aggiorna ordine</button>
                          </form>
                          {canPay && !["pagato", "esente"].includes(o.paymentStatus) && Number(o.totalCents || 0) > 0 ? (
                            <form action={adminRecordPaymentAction} className="mt-4 grid gap-3 border-t border-nero/10 pt-4">
                              <input type="hidden" name="member_id" value={o.memberId || ""} />
                              <input type="hidden" name="target_type" value="clothing_order" />
                              <input type="hidden" name="target_id" value={o.id} />
                              <input type="hidden" name="back" value="/gestione/vestiario" />
                              <div>
                                <label className="label">Importo €</label>
                                <input name="amount" defaultValue={(Number(o.totalCents || 0) / 100).toFixed(2).replace(".", ",")} className="input" />
                              </div>
                              <div>
                                <label className="label">Metodo</label>
                                <select name="method" className="select">
                                  <option value="bonifico">Bonifico</option>
                                  <option value="contanti">Contanti</option>
                                  <option value="pos">POS</option>
                                  <option value="altro">Altro</option>
                                </select>
                              </div>
                              <div>
                                <label className="label">Data</label>
                                <input name="paid_on" type="date" defaultValue={todayInRome()} className="input" />
                              </div>
                              <div>
                                <label className="label">Ricevuta</label>
                                <input name="receipt_no" className="input" />
                              </div>
                              <label className="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" name="mark_paid" defaultChecked className="checkbox" /> Segna come pagato</label>
                              <button type="submit" className="btn-primary btn-sm">Registra incasso</button>
                            </form>
                          ) : null}
                        </div>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-nero/55">Nessun ordine ricevuto.</p>}
      </section>
    </div>
  );
}


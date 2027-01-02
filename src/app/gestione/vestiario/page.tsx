import Link from "next/link";
import GarmentPopup from "@/components/GarmentPopup";
import { mediaUrl } from "@/lib/storage";
import { Badge, Icon, Notice, PageHeader, StatCard, SubmitButton } from "@/components/ui";
import { ActionsMenu } from "@/components/client/ActionsMenu";
import { hasPermission, requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/data";
import { campaignEffectiveStatus, campaignStatusLabel, orderStage, orderStatusLabel, orderStatusTone, paymentStatusLabel } from "@/lib/domain";
import { isOpenOrder } from "@/lib/clothing";
import {
  addCampaignItemAction,
  adminRecordPaymentAction,
  saveCampaignAction,
  saveGarmentAction,
  saveVariantAction,
  updateOrderStatusAction,
  updateVariantStockAction,
  adminCreateOrderAction,
  adminCancelOrderAction,
  createOrderSnapshotAction,
  emailOrderDocumentsAction,
  retryOrderNotificationAction,
  sendOrderConfirmationAction,
} from "@/app/actions";
import OrderLiveTotal from "@/components/client/OrderLiveTotal";
import {
  campaignOrderTotals,
  enrichOrderItems,
  matchedExistingOrderLines,
  orderConfirmationChannels,
  orderIsDraft,
  orderLineKey,
  orderPieces,
  unmatchedExistingOrderItems,
  variationFeeCents,
} from "@/lib/order-flow";
import { euro, formatDate, formatDateTime, fullName, getErrorMessage, isoToLocalInput, randomToken, todayInRome } from "@/lib/utils";
import { exportUrl, sortOrdersForList } from "@/lib/exports";
import {
  ORDER_STATUS_OPTIONS,
  filterOrdersForList,
  hasOrderFilters,
  normalizeOrderFilters,
} from "@/lib/order-filters";
import { getSeasonSettings } from "@/lib/seasons-server";
import { remainingCentsForTarget } from "@/lib/payment-balance";
import { ListToolbar } from "@/components/ListToolbar";
import { matches,param,sortRows } from "@/lib/list-filters";

export const dynamic = "force-dynamic";

export const metadata = { title: "Vestiario" };

export default async function AdminClothingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireStaffPage("clothing.manage");
  const activeSeason = (await getSeasonSettings()).activeYear;
  const canPay = hasPermission(session, "payments.manage");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const filters = normalizeOrderFilters({
    campagna: typeof sp.campagna === "string" ? sp.campagna : "",
    stato: typeof sp.stato === "string" ? sp.stato : "",
  });
  let garments: any[] = [], variants: any[] = [], campaigns: any[] = [], items: any[] = [], orders: any[] = [], members: any[] = [], payments: any[] = [], orderItems: any[] = [], orderVersions: any[] = [], orderSnapshots: any[] = [], telegramLinks: any[] = [], pushSubscriptions: any[] = [];
  let loadError = "";
  try {
    [garments, variants, campaigns, items, orders, members, payments, orderItems, orderVersions, orderSnapshots, telegramLinks, pushSubscriptions] = await Promise.all([
      listAllDocs(COLLECTIONS.garments, [], null, 500),
      listAllDocs(COLLECTIONS.garmentVariants, [], null, 1000),
      listAllDocs(COLLECTIONS.orderCampaigns, [], null, 500),
      listAllDocs(COLLECTIONS.campaignItems, [], null, 1000),
      listAllDocs(COLLECTIONS.clothingOrders, [], null, 2000),
      listAllDocs(COLLECTIONS.members, [], null, 5000),
      listAllDocs(COLLECTIONS.payments, [], null, 5000),
      listAllDocs(COLLECTIONS.orderItems, [], null, 10000),
      listAllDocs(COLLECTIONS.orderVersions, [], null, 3000).catch(() => []),
      listAllDocs(COLLECTIONS.orderSnapshots, [], null, 300).catch(() => []),
      listAllDocs(COLLECTIONS.telegramLinks, [], null, 2000).catch(() => []),
      listAllDocs(COLLECTIONS.pushSubscriptions, [], null, 5000).catch(() => []),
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
  campaigns.sort((a, b) => String(b.opensAt || "").localeCompare(String(a.opensAt || "")));
  orders = sortOrdersForList(orders);
  const q=param(sp,"q"),pagamento=param(sp,"pagamento"),sort=param(sp,"sort")||"data",dir=param(sp,"dir")||"desc";
  const capoQ=param(sp,"capo_q"),categoria=param(sp,"categoria"),capoSort=param(sp,"capo_sort")||"nome",capoDir=param(sp,"capo_dir")||"asc",capoStato=param(sp,"capo_stato"),giacenza=param(sp,"giacenza");
  const stockOf=(g:any)=>variants.filter((v:any)=>v.garmentId===g.id).reduce((a:number,v:any)=>a+Number(v.stockQty||0),0);
  const filteredGarments=sortRows(garments.filter((g:any)=>matches(capoQ,g.name,g.category,g.description,...variants.filter((v:any)=>v.garmentId===g.id).map((v:any)=>v.label||v.size))&&(!categoria||g.category===categoria)&&(!capoStato||(capoStato==="attivo"?g.active!==false:g.active===false))&&(!giacenza||(giacenza==="disponibile"?stockOf(g)>0:stockOf(g)<=0))),capoSort,capoDir,(g:any,k:string)=>k==="prezzo"?g.basePriceCents||0:k==="categoria"?g.category||"":k==="giacenza"?stockOf(g):g.name||"",["nome","prezzo","categoria","giacenza"],"nome");
  const filteredOrders = sortRows(filterOrdersForList(orders,filters).filter((o:any)=>matches(q,fullName(membersById[o.memberId]||{}),campaignsById[o.campaignId]?.name,o.id)&&(!pagamento||String(o.paymentStatus||"")===pagamento)),sort,dir,(o:any,k:string)=>k==="totale"?o.totalCents||0:k==="nome"?fullName(membersById[o.memberId]||{}):k==="stato"?o.status||"":o.createdAt||o.submittedAt||"",["data","totale","nome","stato"],"data");
  const hasFilters = hasOrderFilters(filters);
  const exportFilters = { campagna: filters.campaign, stato: filters.status };
  const openCampaigns = campaigns.filter((c) => campaignEffectiveStatus(c) === "open");
  const workingOrders = orders.filter((o) => isOpenOrder(o));
  const readyOrders = orders.filter((o) => orderStage(o.status) === "pronto_ritiro");
  const itemsByOrder: Record<string, any[]> = {};
  for (const it of orderItems) (itemsByOrder[it.orderId] = itemsByOrder[it.orderId] || []).push(it);
  const focusCampaign = campaignsById[filters.campaign] || openCampaigns[0] || campaigns[0];
  const orderedMemberIds = new Set(orders.filter((o) => focusCampaign && o.campaignId === focusCampaign.id && !["annullato", "bozza"].includes(orderStage(o.status))).map((o) => o.memberId));
  const draftMemberIds = new Set(orders.filter((o) => focusCampaign && o.campaignId === focusCampaign.id && orderIsDraft(o)).map((o) => o.memberId));
  const focusOrders = focusCampaign ? orders.filter((o) => o.campaignId === focusCampaign.id) : [];
  const focusOrderIds = new Set(focusOrders.map((o) => o.id));
  const focusTotals = campaignOrderTotals(focusOrders, orderItems.filter((item) => focusOrderIds.has(item.orderId)));
  const versionsByOrder: Record<string, any[]> = {};
  for (const version of orderVersions) (versionsByOrder[version.orderId] = versionsByOrder[version.orderId] || []).push(version);
  for (const list of Object.values(versionsByOrder)) list.sort((a, b) => Number(b.version || 0) - Number(a.version || 0));
  const focusSnapshots = orderSnapshots.filter((snapshot) => !focusCampaign || snapshot.campaignId === focusCampaign.id)
    .sort((a, b) => String(b.generatedAt || "").localeCompare(String(a.generatedAt || "")));
  const missingMembers = members.filter((m) => m.status === "attivo" && !orderedMemberIds.has(m.id));
  const variantsByGarment: Record<string, any[]> = {};
  for (const v of variants) (variantsByGarment[v.garmentId] = variantsByGarment[v.garmentId] || []).push(v);
  const catalogByCampaign: Record<string, any[]> = {};
  for (const campaign of campaigns) {
    catalogByCampaign[campaign.id] = items
      .filter((ci) => ci.campaignId === campaign.id)
      .map((campaignItem) => ({
        campaignItem,
        garment: garmentsById[campaignItem.garmentId],
        variants: variantsByGarment[campaignItem.garmentId] || [],
      }))
      .filter((entry) => entry.garment);
  }
  const editLinesByOrder: Record<string, Map<string, any>> = {};
  const unmatchedByOrder: Record<string, any[]> = {};
  const displayItemsByOrder: Record<string, any[]> = {};
  for (const order of orders) {
    const catalog = catalogByCampaign[order.campaignId] || [];
    const existing = itemsByOrder[order.id] || [];
    editLinesByOrder[order.id] = matchedExistingOrderLines(catalog, existing);
    unmatchedByOrder[order.id] = unmatchedExistingOrderItems(catalog, existing);
    displayItemsByOrder[order.id] = enrichOrderItems(existing, catalog);
  }
  const telegramByUser = new Map(telegramLinks.filter((link) => link.active && link.chatId).map((link) => [String(link.id || link.userId), link]));
  const pushUsers = new Set(pushSubscriptions.filter((sub) => sub.active !== false && sub.userId).map((sub) => String(sub.userId)));
  const confirmationChannelsFor = (member: any) => orderConfirmationChannels({
    member,
    telegramLinked: Boolean(member?.userId && telegramByUser.has(String(member.userId))),
    pushActive: Boolean(member?.userId && pushUsers.has(String(member.userId))),
  });

  return (
    <div>
      <PageHeader
        kicker="Vestiario e ordini"
        title="Vestiario."
        intro="Catalogo, varianti, campagne a finestra e ordini dei soci. Tutto quello che serve per raccogliere le taglie e preparare il riepilogo per il fornitore."
        actions={
          <>
            <a href="#nuova-campagna" className="btn-primary btn-sm"><Icon name="plus" /> Nuova campagna</a>
            <ActionsMenu label="Altro">
              <a href="#nuovo-capo" className="actions-menu-item"><Icon name="plus" /> Nuovo capo</a>
            </ActionsMenu>
          </>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok ? <Notice tone="ok" className="mb-6">Operazione completata ({ok}).</Notice> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Campagne aperte" value={String(openCampaigns.length)} hint={`${campaigns.length} campagne totali`} />
        <StatCard label="Ordini in lavorazione" value={String(workingOrders.length)} hint={`${readyOrders.length} pronti per il ritiro · ${orders.length} ordini totali`} />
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
                        {c.season ? <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-nero/65">{c.season}</span> : null}
                      </div>
                      <h3 className="mt-2 font-display text-3xl font-bold uppercase leading-none tracking-tight">{c.name}</h3>
                      <div className="mt-2 text-xs text-nero/65">Apre {formatDateTime(c.opensAt)} · Chiude {formatDateTime(c.closesAt)}</div>
                    </div>
                    <span className="text-xs font-semibold text-nero/65">{cItems.length} articoli</span>
                  </div>
                  {c.description ? <p className="mt-2 text-sm leading-relaxed text-nero/60">{c.description}</p> : null}
                  {cItems.length ? (
                    <div className="mt-4 space-y-1.5">
                      {cItems.map((ci) => {
                        const g = garmentsById[ci.garmentId];
                        return (
                          <div key={ci.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-paper/70 px-3 py-2 text-sm">
                            <span className="font-semibold">{g?.name || `Articolo ${ci.garmentId}`}</span>
                            <span className="text-xs text-nero/65">{euro(Number(ci.priceCents || 0) > 0 ? ci.priceCents : g?.basePriceCents)} {ci.maxPerMember ? `· max ${ci.maxPerMember} pz` : ""}</span>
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
                        <label htmlFor="f-garment-id" className="label">Capo</label>
                        <select id="f-garment-id" name="garment_id" required className="select">
                          <option value="">Seleziona…</option>
                          {garments.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="f-price" className="label">Prezzo €</label>
                        <input id="f-price" name="price" className="input" placeholder="0,00" />
                      </div>
                      <div>
                        <label htmlFor="f-max-per-member" className="label">Max per socio</label>
                        <input id="f-max-per-member" name="max_per_member" type="number" min={0} defaultValue={0} className="input" />
                      </div>
                      <div className="flex items-end">
                        <SubmitButton variant="dark" className="btn-sm w-full">Aggiungi</SubmitButton>
                      </div>
                    </form>
                  </details>
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-nero/65">Modifica campagna / apri / chiudi</summary>
                    <form action={saveCampaignAction} className="mt-3 grid gap-3 sm:grid-cols-2">
                      <input type="hidden" name="campaign_id" value={c.id} />
                      <div>
                        <label htmlFor="f-name" className="label">Nome</label>
                        <input id="f-name" name="name" defaultValue={c.name || ""} required className="input" />
                      </div>
                      <div>
                        <label htmlFor="f-season" className="label">Stagione</label>
                        <input id="f-season" name="season" defaultValue={c.season || String(activeSeason)} className="input" />
                      </div>
                      <div>
                        <label htmlFor="f-opens-at" className="label">Apertura</label>
                        <input id="f-opens-at" name="opens_at" type="datetime-local" defaultValue={isoToLocalInput(c.opensAt)} className="input" />
                      </div>
                      <div>
                        <label htmlFor="f-closes-at" className="label">Chiusura</label>
                        <input id="f-closes-at" name="closes_at" type="datetime-local" defaultValue={isoToLocalInput(c.closesAt)} className="input" />
                      </div>
                      <div>
                        <label htmlFor="f-status" className="label">Stato</label>
                        <select id="f-status" name="status" defaultValue={c.status || "draft"} className="select">
                          <option value="draft">Bozza</option>
                          <option value="open">Aperta (ordini attivi nella finestra)</option>
                          <option value="closed">Chiusa</option>
                          <option value="completed">Completata</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="f-pickup-info" className="label">Informazioni ritiro</label>
                        <input id="f-pickup-info" name="pickup_info" defaultValue={c.pickupInfo || ""} className="input" />
                      </div>
                      <div className="sm:col-span-2">
                        <label htmlFor="f-description" className="label">Descrizione</label>
                        <textarea id="f-description" name="description" defaultValue={c.description || ""} className="textarea" />
                      </div>
                      <div>
                        <label htmlFor={`f-variation-fee-${c.id}`} className="label">Supplemento variazione €/pezzo</label>
                        <input id={`f-variation-fee-${c.id}`} name="variation_fee" inputMode="decimal" defaultValue={(variationFeeCents(c) / 100).toFixed(2).replace(".", ",")} className="input" />
                        <p className="mt-1 text-xs text-nero/60">0 = variazioni annotate senza supplemento. Non cambia ordini storici già salvati.</p>
                      </div>
                      <div className="sm:col-span-2">
                        <label htmlFor="f-terms-md" className="label">Note / condizioni</label>
                        <textarea id="f-terms-md" name="terms_md" defaultValue={c.termsMd || ""} className="textarea" />
                      </div>
                      <div className="sm:col-span-2">
                        <SubmitButton variant="primary" className="btn-sm">Salva campagna</SubmitButton>
                      </div>
                    </form>
                  </details>
                </article>
              );
            }) : <p className="text-sm text-nero/65">Nessuna campagna creata.</p>}
          </div>

          <details id="nuova-campagna" className="card mt-6" open={campaigns.length === 0}>
            <summary className="cursor-pointer list-none">
              <span className="panel-title">Nuova campagna ordini</span>
              <span className="mt-1 block text-sm text-nero/65">Definisci la finestra: gli ordini dei soci sono accettati solo tra apertura e chiusura.</span>
            </summary>
            <form action={saveCampaignAction} className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="f-name-2" className="label">Nome *</label>
                <input id="f-name-2" name="name" required className="input" placeholder="Es. Collezione Primavera 2026" />
              </div>
              <div>
                <label htmlFor="f-season-2" className="label">Stagione</label>
                <input id="f-season-2" name="season" defaultValue={activeSeason} className="input" placeholder="Es. 2026" />
              </div>
              <div>
                <label htmlFor="f-opens-at-2" className="label">Apertura</label>
                <input id="f-opens-at-2" name="opens_at" type="datetime-local" className="input" />
              </div>
              <div>
                <label htmlFor="f-closes-at-2" className="label">Chiusura</label>
                <input id="f-closes-at-2" name="closes_at" type="datetime-local" className="input" />
              </div>
              <div>
                <label htmlFor="f-status-2" className="label">Stato</label>
                <select id="f-status-2" name="status" className="select">
                  <option value="draft">Bozza</option>
                  <option value="open">Aperta</option>
                </select>
              </div>
              <div>
                <label htmlFor="f-pickup-info-2" className="label">Ritiro</label>
                <input id="f-pickup-info-2" name="pickup_info" className="input" placeholder="Es. in sede il venerdì sera" />
              </div>
              <div>
                <label htmlFor="f-variation-fee-2" className="label">Supplemento variazione €/pezzo</label>
                <input id="f-variation-fee-2" name="variation_fee" inputMode="decimal" defaultValue="0,00" className="input" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="f-description-2" className="label">Descrizione</label>
                <textarea id="f-description-2" name="description" className="textarea" />
              </div>
              <div className="sm:col-span-2">
                <SubmitButton variant="primary">Crea campagna <Icon name="arrow" /></SubmitButton>
              </div>
            </form>
          </details>
        </section>

        <section>
          <h2 className="panel-title mb-4">Magazzino</h2><div className="mb-6 grid gap-3 sm:grid-cols-3"><div className="card-flat"><div className="eyebrow">Pezzi a magazzino</div><div className="stat-value">{variants.reduce((a,v)=>a+Number(v.stockQty||0),0)}</div></div><div className="card-flat"><div className="eyebrow">Varianti a zero</div><div className="stat-value">{variants.filter(v=>Number(v.stockQty||0)<=0).length}</div></div><div className="card-flat"><div className="eyebrow">Capi catalogo</div><div className="stat-value">{garments.length}</div></div></div><h2 className="panel-title mb-4">Capi e varianti</h2><ListToolbar action="/gestione/vestiario" q={capoQ} qName="capo_q" sortName="capo_sort" dirName="capo_dir" placeholder="Cerca capo…" total={garments.length} shown={filteredGarments.length} sort={capoSort} dir={capoDir} sortOptions={[{value:"nome",label:"Nome capo"},{value:"prezzo",label:"Prezzo"},{value:"categoria",label:"Categoria"},{value:"giacenza",label:"Giacenza magazzino"}]} fields={[{name:"categoria",label:"Categoria",value:categoria,options:[...new Set(garments.map((g:any)=>g.category).filter(Boolean))].map((x:any)=>({value:x,label:x}))},{name:"capo_stato",label:"Stato capo",value:capoStato,options:[{value:"attivo",label:"Attivo"},{value:"inattivo",label:"Inattivo"}]},{name:"giacenza",label:"Giacenza",value:giacenza,options:[{value:"disponibile",label:"Disponibile"},{value:"zero",label:"A zero"}]}]} />
          <div className="space-y-4">
            {filteredGarments.length ? filteredGarments.map((g) => {
              const vs = sortRows(variants.filter((v) => v.garmentId === g.id),capoSort==="giacenza"?"giacenza":"etichetta",capoDir,(v:any,k:string)=>k==="giacenza"?Number(v.stockQty||0):v.label||v.size||"",["etichetta","giacenza"],"etichetta");
              return (
                <article key={g.id} className="card-flat">
                  <GarmentPopup name={g.name} category={g.category} description={g.description} imageUrl={mediaUrl(g.imageFileId)||g.imageUrl} priceLabel={euro(g.basePriceCents)} variants={vs.map(v=>({...v,priceLabel:Number(v.priceCents||0)>0?euro(v.priceCents):undefined}))} triggerClassName="mb-4 h-60 w-full rounded-2xl" />
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="eyebrow">{g.category || "Abbigliamento"}</div>
                      <h3 className="mt-1 font-display text-2xl font-bold uppercase leading-none tracking-tight">{g.name}</h3>
                      <div className="mt-1 text-sm text-nero/65">{euro(g.basePriceCents)} · {vs.length} varianti</div>
                    </div>
                    <Badge tone={g.active !== false ? "ok" : "neutral"}>{g.active !== false ? "Attivo" : "Disattivo"}</Badge>
                  </div>
                  {vs.length ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {vs.map((v) => (
                        <span key={v.id} className="rounded-full border border-nero/15 px-2.5 py-1 text-[11px] font-semibold text-nero/65">{v.label || [v.size, v.color].filter(Boolean).join(" · ")}{Number(v.priceCents || 0) > 0 ? ` · ${euro(v.priceCents)}` : ""} · Giacenza {Number(v.stockQty || 0)}</span>
                      ))}
                    </div>
                  ) : null}
                  {vs.length ? (
                    <details className="mt-3">
                      <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-nero/65">Aggiorna giacenze</summary>
                      <div className="mt-3 space-y-2">
                        {vs.map((v) => (
                          <form key={v.id} action={updateVariantStockAction} className="flex items-end gap-2">
                            <input type="hidden" name="variant_id" value={v.id} />
                            <div className="flex-1">
                              <label htmlFor={`stock_${v.id}`} className="label">{v.label || [v.size, v.color].filter(Boolean).join(" · ") || "Variante"} · Giacenza</label>
                              <input id={`stock_${v.id}`} name="stock_qty" type="number" min={0} defaultValue={Number(v.stockQty || 0)} className="input" />
                            </div>
                            <SubmitButton variant="dark" className="btn-sm">Salva</SubmitButton>
                          </form>
                        ))}
                      </div>
                    </details>
                  ) : null}
                  <details className="mt-3">
                    <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-nero">Modifica capo e foto {g.imageFileId || g.imageUrl ? "" : "(foto mancante)"}</summary>
                    <form action={saveGarmentAction} className="mt-3 grid gap-3 sm:grid-cols-2">
                      <input type="hidden" name="garment_id" value={g.id} />
                      <div><label className="label" htmlFor={`name_${g.id}`}>Nome</label><input id={`name_${g.id}`} name="name" required defaultValue={g.name} className="input" /></div>
                      <div><label className="label" htmlFor={`cat_${g.id}`}>Categoria</label><input id={`cat_${g.id}`} name="category" defaultValue={g.category || ""} className="input" /></div>
                      <div><label className="label" htmlFor={`price_${g.id}`}>Prezzo base €</label><input id={`price_${g.id}`} name="base_price" defaultValue={(Number(g.basePriceCents||0)/100).toFixed(2).replace(".",",")} className="input" /></div>
                      <div><label className="label" htmlFor={`img_${g.id}`}>Foto capo</label><input id={`img_${g.id}`} name="image" type="file" accept="image/*" className="input py-2" /></div>
                      <div className="sm:col-span-2"><label className="label" htmlFor={`desc_${g.id}`}>Descrizione</label><textarea id={`desc_${g.id}`} name="description" defaultValue={g.description || ""} className="textarea" /></div>
                      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="active" defaultChecked={g.active !== false} className="checkbox" /> Attivo</label>
                      <SubmitButton variant="primary" className="btn-sm">Salva capo e foto</SubmitButton>
                    </form>
                  </details>
                  <details className="mt-3">
                    <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-nero">Aggiungi variante</summary>
                    <form action={saveVariantAction} className="mt-3 grid gap-2 sm:grid-cols-2">
                      <input type="hidden" name="garment_id" value={g.id} />
                      <div>
                        <label htmlFor="f-label" className="label">Etichetta</label>
                        <input id="f-label" name="label" className="input" placeholder="Es. L · Blu notte" />
                      </div>
                      <div>
                        <label htmlFor="f-sku" className="label">SKU</label>
                        <input id="f-sku" name="sku" className="input" />
                      </div>
                      <div>
                        <label htmlFor="f-size" className="label">Taglia/e (separate da virgola per crearle in blocco)</label>
                        <input id="f-size" name="size" className="input" placeholder="Es. XS,S,M,L,XL,2XL" />
                      </div>
                      <div>
                        <label htmlFor="f-color" className="label">Colore</label>
                        <input id="f-color" name="color" className="input" />
                      </div>
                      <div>
                        <label htmlFor="f-price-2" className="label">Prezzo €</label>
                        <input id="f-price-2" name="price" className="input" placeholder="0,00" />
                      </div>
                      <div>
                        <label htmlFor="f-stock" className="label">Giacenza</label>
                        <input id="f-stock" name="stock_qty" type="number" min={0} defaultValue={0} className="input" />
                      </div>
                      <div className="flex items-end">
                        <label className="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" name="active" defaultChecked className="checkbox" /> Attiva</label>
                      </div>
                      <div className="sm:col-span-2">
                        <SubmitButton variant="dark" className="btn-sm w-full">Aggiungi variante</SubmitButton>
                      </div>
                    </form>
                  </details>
                </article>
              );
            }) : <p className="text-sm text-nero/65">Nessun capo a catalogo.</p>}
          </div>

          <details id="nuovo-capo" className="card mt-6" open={garments.length === 0}>
            <summary className="cursor-pointer list-none">
              <span className="panel-title">Nuovo capo</span>
              <span className="mt-1 block text-sm text-nero/65">Aggiungi un capo al catalogo; potrai inserirlo nelle campagne e aggiungere le varianti.</span>
            </summary>
            <form action={saveGarmentAction} className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="f-name-3" className="label">Nome *</label>
                <input id="f-name-3" name="name" required className="input" placeholder="Es. Maglia estiva" />
              </div>
              <div>
                <label htmlFor="f-category" className="label">Categoria</label>
                <input id="f-category" name="category" className="input" placeholder="Es. Maglie, Pantaloncini" />
              </div>
              <div>
                <label htmlFor="f-base-price" className="label">Prezzo base €</label>
                <input id="f-base-price" name="base_price" className="input" placeholder="0,00" />
              </div>
              <div>
                <label htmlFor="f-image" className="label">Immagine</label>
                <input id="f-image" name="image" type="file" accept="image/*" className="input py-2" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="f-description-3" className="label">Descrizione</label>
                <textarea id="f-description-3" name="description" className="textarea" />
              </div>
              <div className="sm:col-span-2 flex items-center gap-4">
                <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="active" defaultChecked className="checkbox" /> Attivo</label>
                <SubmitButton variant="primary">Crea capo <Icon name="arrow" /></SubmitButton>
              </div>
            </form>
          </details>
        </section>
      </div>

      <section className="card mt-8">
        <h2 className="panel-title">Chi manca {focusCampaign ? `· ${focusCampaign.name}` : ""}</h2>
        <p className="mt-2 text-sm text-nero/65">{missingMembers.length} soci attivi senza ordine inviato in questa campagna{draftMemberIds.size ? ` (${draftMemberIds.size} con sola bozza)` : ""}{missingMembers.length ? `: ${missingMembers.slice(0, 40).map((m) => fullName(m)).join(", ")}${missingMembers.length > 40 ? "…" : ""}` : "."}</p>
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-bold uppercase tracking-[0.08em]">Inserisci o correggi ordine per un socio (anche non attivo)</summary>
          <p className="mt-2 text-sm text-nero/65">Usa questo form per un nuovo ordine. Se il socio ha già un ordine, correggilo da “Gestisci → Correggi righe ordine”: lì quantità, taglie, variazioni e note sono precompilate e vedi le differenze prima di salvare. Il salvataggio vuoto/azzeramento senza motivo e conferma è bloccato.</p>
          <form id="staff-order-form" action={adminCreateOrderAction} className="mt-4 grid gap-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="label" htmlFor="ao-member">Socio</label>
                <select id="ao-member" name="member_id" required className="select"><option value="">Scegli socio…</option>{members.map((m) => <option key={m.id} value={m.id}>{fullName(m)}{m.status !== "attivo" ? ` (${m.status})` : ""}{m.wizardCompletedAt ? "" : " (non attivo online)"}</option>)}</select></div>
              <div><label className="label" htmlFor="ao-campaign">Campagna</label>
                <select id="ao-campaign" name="campaign_id" required defaultValue={focusCampaign?.id || ""} className="select">{campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            </div>
            <div className="grid gap-3">
              {items.filter((ci) => !focusCampaign || ci.campaignId === focusCampaign.id).map((ci) => (
                <div key={ci.id} className="rounded-2xl border border-nero/10 p-3">
                  <p className="font-semibold">{garmentsById[ci.garmentId]?.name || `Articolo ${ci.garmentId}`} · {euro(ci.priceCents || garmentsById[ci.garmentId]?.basePriceCents)}</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {(variantsByGarment[ci.garmentId] || []).map((v: any) => {
                      const price = Number(v.priceCents || 0) > 0 ? Number(v.priceCents) : Number(ci.priceCents || 0) > 0 ? Number(ci.priceCents) : Number(garmentsById[ci.garmentId]?.basePriceCents || 0);
                      return (
                        <div key={v.id} className="grid grid-cols-[1fr_76px] items-end gap-2 rounded-xl bg-paper/60 p-2">
                          <label className="text-sm">{v.label || v.size}
                            <input name={`variation_${ci.id}_${v.id}`} placeholder="Variazione" className="input mt-1 w-full" /></label>
                          <label className="text-xs font-bold uppercase">Qtà
                            <input name={`qty_${ci.id}_${v.id}`} type="number" min={0} max={99} defaultValue={0} data-order-qty="1" data-price-cents={price} data-variation-name={`variation_${ci.id}_${v.id}`} className="input mt-1 w-full text-center" /></label>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="label" htmlFor="ao-notes">Note ordine</label><textarea id="ao-notes" name="notes" className="textarea" /></div>
              <div><label className="label" htmlFor="ao-reason">Motivo correzione staff</label><textarea id="ao-reason" name="reason" className="textarea" placeholder="Es. taglia comunicata via WhatsApp" /></div>
            </div>
            <OrderLiveTotal formId="staff-order-form" variationFeeCents={focusCampaign ? variationFeeCents(focusCampaign) : 0} />
            <div className="flex flex-wrap gap-2">
              <button type="submit" name="mode" value="bozza" className="btn-outline">Salva bozza</button>
              <button type="submit" name="mode" value="inviato" className="btn-primary">Salva e conferma al socio</button>
            </div>
          </form>
        </details>
      </section>

      {focusCampaign ? (
        <section className="card mt-8">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="panel-title">Documenti campagna · {focusCampaign.name}</h2>
              <p className="mt-2 text-sm text-nero/65">Autoaggiornanti dai dati correnti: {focusTotals.orders} ordini validi, {focusTotals.members} soci, {focusTotals.pieces} pezzi, totale {euro(focusTotals.totalCents)}. Bozze e annullati esclusi dai documenti distributore.</p>
            </div>
            <form action={createOrderSnapshotAction}>
              <input type="hidden" name="campaign_id" value={focusCampaign.id} />
              <input type="hidden" name="reason" value="snapshot manuale" />
              <SubmitButton variant="dark" className="btn-sm">Crea snapshot versionato</SubmitButton>
            </form>
          </div>
          <div className="mt-4 rounded-2xl border border-nero/10 p-4">
            <p className="font-semibold">Documento completo autoaggiornante</p>
            <p className="mt-1 text-sm text-nero/65">Excel professionale multi-foglio e PDF completo con riepilogo, matrice ordini soci, distributore articolo/tipo/taglia, variazioni e chi manca. CSV disponibile solo come download dal gestionale.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={exportUrl("campagna-vestiario", "xlsx", { campagna: focusCampaign.id })} className="btn-primary btn-sm"><Icon name="download" /> Excel completo</a>
              <a href={exportUrl("campagna-vestiario", "pdf", { campagna: focusCampaign.id })} className="btn-outline btn-sm"><Icon name="download" /> PDF completo</a>
              <a href={exportUrl("campagna-vestiario", "csv", { campagna: focusCampaign.id })} className="btn-outline btn-sm"><Icon name="download" /> CSV download</a>
            </div>
          </div>

          <details className="mt-5 rounded-2xl border border-nero/10 p-4">
            <summary className="cursor-pointer font-bold">Invia documenti via email con allegati</summary>
            <form action={emailOrderDocumentsAction} className="mt-4 grid gap-4">
              <input type="hidden" name="campaign_id" value={focusCampaign.id} />
              <div className="grid gap-3 sm:grid-cols-2">
                <div><label className="label" htmlFor="doc-recipient">Email destinatario/distributore</label><input id="doc-recipient" name="recipient_email" type="email" required className="input" /></div>
                <div><label className="label" htmlFor="doc-recipient-name">Nome destinatario</label><input id="doc-recipient-name" name="recipient_name" className="input" /></div>
              </div>
              <div><label className="label" htmlFor="doc-subject">Oggetto</label><input id="doc-subject" name="subject" defaultValue={`Ordini vestiario · ${focusCampaign.name}`} className="input" /></div>
              <div><label className="label" htmlFor="doc-body">Messaggio / anteprima</label><textarea id="doc-body" name="body" defaultValue={`In allegato i documenti aggiornati della campagna ${focusCampaign.name}: ${focusTotals.orders} ordini, ${focusTotals.pieces} pezzi, totale ${euro(focusTotals.totalCents)}.`} className="textarea" /></div>
              <div className="rounded-xl border border-cyano/25 bg-cyano/[0.06] p-3 text-sm">
                <strong>Allegati: solo 2 file completi</strong> — Excel completo (.xlsx) e PDF completo (.pdf). Il CSV non viene allegato e resta scaricabile dal gestionale.
                <input type="hidden" name="document_kinds" value="completo" />
                <input type="hidden" name="document_formats" value="xlsx" />
                <input type="hidden" name="document_formats" value="pdf" />
              </div>
              <label className="flex items-start gap-2 rounded-xl bg-cream p-3 text-sm font-semibold">
                <input type="checkbox" name="confirm_send" required className="checkbox mt-0.5" />
                Confermo destinatario e messaggio: invia una sola email con Excel e PDF completi e salva snapshot/audit.
              </label>
              <SubmitButton variant="primary">Invia email con Excel e PDF</SubmitButton>
            </form>
          </details>

          <div className="mt-5">
            <h3 className="font-bold">Snapshot privati versionati</h3>
            {focusSnapshots.length ? (
              <ul className="mt-2 space-y-2 text-sm">
                {focusSnapshots.slice(0, 12).map((snapshot: any) => (
                  <li key={snapshot.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-nero/10 p-3">
                    <span>{formatDateTime(snapshot.generatedAt)} · {snapshot.reason} · {snapshot.totals?.orders || 0} ordini · {snapshot.totals?.pieces || 0} pezzi · {euro(snapshot.totals?.totalCents || 0)} · {snapshot.status}{snapshot.emailedTo ? ` · inviato a ${snapshot.emailedTo}` : ""}</span>
                    <span className="flex flex-wrap gap-1">
                      <a href={`/api/vestiario/snapshot/${snapshot.id}?tipo=completo&formato=xlsx`} className="btn-outline btn-sm">Excel completo</a>
                      <a href={`/api/vestiario/snapshot/${snapshot.id}?tipo=completo&formato=pdf`} className="btn-outline btn-sm">PDF completo</a>
                      <a href={`/api/vestiario/snapshot/${snapshot.id}?tipo=completo&formato=csv`} className="btn-outline btn-sm">CSV download</a>
                    </span>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-nero/65">Nessuno snapshot ancora: viene creato a ogni ordine inviato/corretto, annullamento, chiusura e invio email.</p>}
          </div>
        </section>
      ) : null}

      <div className="mt-8"><ListToolbar action="/gestione/vestiario" q={q} placeholder="Socio, campagna, ordine…" total={orders.length} shown={filteredOrders.length} sort={sort} dir={dir} sortOptions={[{value:"data",label:"Data ordine"},{value:"totale",label:"Totale"},{value:"nome",label:"Nome socio"},{value:"stato",label:"Stato"}]} fields={[{name:"campagna",label:"Campagna",value:filters.campaign,options:campaigns.map((c:any)=>({value:c.id,label:c.name||"Campagna"}))},{name:"stato",label:"Stato ordine",value:filters.status,options:ORDER_STATUS_OPTIONS},{name:"pagamento",label:"Pagamento",value:pagamento,options:[{value:"da_pagare",label:"Da pagare"},{value:"pagato",label:"Pagato"},{value:"parziale",label:"Parziale"}]}]} /></div>

      <section className="card mt-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Ordini dei soci</h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60">{filteredOrders.length} risultati</span>
            <a href={exportUrl("campagna-vestiario", "xlsx", exportFilters)} className="btn-primary btn-sm"><Icon name="download" /> Excel completo</a>
            <a href={exportUrl("campagna-vestiario", "pdf", exportFilters)} className="btn-outline btn-sm"><Icon name="download" /> PDF completo</a>
            <a href={exportUrl("campagna-vestiario", "csv", exportFilters)} className="btn-outline btn-sm"><Icon name="download" /> CSV download</a>
          </div>
        </div>
        {filteredOrders.length ? (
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
                {filteredOrders.slice(0, 200).map((o) => (
                  <tr key={o.id}>
                    <td className="font-mono text-xs font-bold">{o.orderNumber}</td>
                    <td className="font-semibold">
                      {membersById[o.memberId] ? (
                        <Link href={`/gestione/vestiario/ritiri/${o.memberId}`} className="underline decoration-cyano decoration-2 underline-offset-2 hover:text-cyano-dark">{fullName(membersById[o.memberId])}</Link>
                      ) : "—"}
                    </td>
                    <td>{campaignsById[o.campaignId]?.name || "—"}</td>
                    <td className="whitespace-nowrap text-nero/60">{formatDate(o.submittedAt)}</td>
                    <td className="font-semibold">{euro(o.totalCents)}</td>
                    <td><Badge tone={orderStatusTone(o.status)}>{orderStatusLabel(o.status)}</Badge></td>
                    <td><Badge tone={o.paymentStatus === "pagato" || o.paymentStatus === "esente" ? "ok" : "warn"}>{paymentStatusLabel(o.paymentStatus)}</Badge></td>
                    <td>
                      <details>
                        <summary className="btn-outline btn-sm cursor-pointer list-none">Gestisci</summary>
                        <div className="mt-2 w-[min(280px,calc(100vw-2.5rem))] rounded-2xl border border-nero/10 bg-cream p-4 shadow-lg">
                          <form action={updateOrderStatusAction} className="grid gap-3">
                            <input type="hidden" name="order_id" value={o.id} />
                            <input type="hidden" name="back" value="/gestione/vestiario" />
                            {orderStage(o.status) === "consegnato" ? <input type="hidden" name="status" value="consegnato" /> : null}
                            <div>
                              <label htmlFor="f-status-3" className="label">Stato ordine</label>
                              {orderStage(o.status) === "consegnato" ? (
                                <div className="rounded-xl border border-nero/10 bg-bianco px-3.5 py-2.5 text-sm font-semibold">Consegnato</div>
                              ) : (
                                <select id="f-status-3" name="status" defaultValue={orderStage(o.status)} className="select">
                                  <option value="bozza">Bozza</option>
                                  <option value="ordinato">Ordinato</option>
                                  <option value="pronto_ritiro">Pronto per il ritiro</option>
                                  <option value="annullato">Annullato</option>
                                </select>
                              )}
                            </div>
                            <div>
                              <label htmlFor="f-payment-status" className="label">Pagamento</label>
                              <select id="f-payment-status" name="payment_status" defaultValue={o.paymentStatus || "da_pagare"} className="select">
                                <option value="da_pagare">Da pagare</option>
                                <option value="parziale">Parziale</option>
                                <option value="pagato">Pagato</option>
                                <option value="esente">Esente</option>
                              </select>
                            </div>
                            <div>
                              <label htmlFor={`f-notes-${o.id}`} className="label">Note</label>
                              <textarea id={`f-notes-${o.id}`} name="notes" defaultValue={o.notes || ""} className="textarea min-h-[70px]" />
                            </div>
                            <div>
                              <label htmlFor={`f-reason-${o.id}`} className="label">Motivo (obbligatorio se annulli)</label>
                              <input id={`f-reason-${o.id}`} name="reason" className="input" />
                            </div>
                            <SubmitButton variant="primary" className="btn-sm">Aggiorna stato</SubmitButton>
                          </form>
                          <div className="mt-4 border-t border-nero/10 pt-3 text-sm">
                            <p className="label">Anteprima ordine · versione {Number(o.version || 1)}</p>
                            {(displayItemsByOrder[o.id] || []).length ? (displayItemsByOrder[o.id] || []).map((it: any) => (
                              <p key={it.id} className="flex justify-between gap-2 py-1"><span>{it.quantity} × {it.nameSnapshot} · {it.variantLabel || it.size}{it.variation ? ` · variazione: ${it.variation}${Number(it.variationFeeCents || 0) ? ` (+${euro(it.variationFeeCents)}/pz)` : " (supplemento non applicato)"}` : ""}</span><strong>{euro(it.lineTotalCents)}</strong></p>
                            )) : <p className="text-nero/60">Nessuna riga.</p>}
                            <p className="mt-2 flex justify-between border-t border-nero/10 pt-2"><span>Totale</span><strong>{euro(o.totalCents)}</strong></p>
                            {o.notificationStatus ? (
                              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-nero/65">
                                <span>Notifica socio: <strong>{o.notificationStatus.status}</strong>{o.notificationStatus.channels?.length ? ` (${o.notificationStatus.channels.join(", ")})` : ""}</span>
                                {["fallita", "parziale"].includes(o.notificationStatus.status) ? (
                                  <form action={retryOrderNotificationAction}>
                                    <input type="hidden" name="order_id" value={o.id} />
                                    <input type="hidden" name="back" value="/gestione/vestiario" />
                                    <SubmitButton variant="outline" className="btn-sm">Riprova notifica</SubmitButton>
                                  </form>
                                ) : null}
                              </div>
                            ) : null}

                            {!orderIsDraft(o) && orderStage(o.status) !== "annullato" && orderPieces(displayItemsByOrder[o.id] || []) > 0 ? (() => {
                              const recipient = membersById[o.memberId];
                              const channels = confirmationChannelsFor(recipient);
                              return (
                                <details className="mt-4 rounded-xl border border-cyano/25 bg-cyano/[0.06] p-3">
                                  <summary className="cursor-pointer font-bold">Invia conferma ordine al socio</summary>
                                  <div className="mt-3 grid gap-3 text-sm">
                                    <p>
                                      Destinatario: <strong>{recipient ? fullName(recipient) : "Socio non trovato"}</strong>
                                      {recipient?.email ? ` · ${recipient.email}` : " · email mancante"}
                                    </p>
                                    <ul className="grid gap-1 text-xs text-nero/70">
                                      {channels.map((channel) => (
                                        <li key={channel.key}>
                                          <strong>{channel.label}:</strong> {channel.available ? "disponibile" : "non disponibile"} · {channel.detail}
                                        </li>
                                      ))}
                                    </ul>
                                    <p className="text-xs text-nero/65">
                                      Anteprima: ordine {o.orderNumber || o.id}, {orderPieces(displayItemsByOrder[o.id] || [])} pezzi, totale {euro(o.totalCents)}, stato {orderStatusLabel(o.status)}. L&apos;invio non modifica righe, totale, stato o versione.
                                    </p>
                                    <form action={sendOrderConfirmationAction} className="grid gap-3">
                                      <input type="hidden" name="order_id" value={o.id} />
                                      <input type="hidden" name="back" value="/gestione/vestiario" />
                                      <label className="flex items-start gap-2 font-semibold">
                                        <input type="checkbox" name="confirm_send" required className="checkbox mt-0.5" />
                                        Confermo destinatario e canali disponibili qui sopra.
                                      </label>
                                      <SubmitButton variant="primary" className="btn-sm">Invia conferma al socio</SubmitButton>
                                    </form>
                                    {o.notificationStatus && ["fallita", "parziale"].includes(o.notificationStatus.status) ? (
                                      <p className="text-xs text-nero/65">Ultimo invio {o.notificationStatus.status}: puoi usare “Riprova notifica” qui sopra oppure inviare una nuova conferma.</p>
                                    ) : null}
                                  </div>
                                </details>
                              );
                            })() : null}
                            {(versionsByOrder[o.id] || []).length ? (
                              <details className="mt-3">
                                <summary className="cursor-pointer font-bold">Storico versioni ({(versionsByOrder[o.id] || []).length})</summary>
                                <ul className="mt-2 space-y-1 text-xs text-nero/65">
                                  {(versionsByOrder[o.id] || []).map((version: any) => <li key={version.id}>v{version.version} · {formatDateTime(version.createdAt)} · {version.actorName || version.actorKind} · {version.summary}{version.reason ? ` · motivo: ${version.reason}` : ""}</li>)}
                                </ul>
                              </details>
                            ) : null}
                          </div>
                          {!["consegnato", "annullato"].includes(orderStage(o.status)) ? (
                            <details className="mt-4 border-t border-nero/10 pt-3">
                              <summary className="cursor-pointer font-bold">Correggi righe ordine</summary>
                              <form id={`staff-edit-${o.id}`} action={adminCreateOrderAction} className="mt-3 grid gap-3">
                                <input type="hidden" name="member_id" value={o.memberId || ""} />
                                <input type="hidden" name="campaign_id" value={o.campaignId || ""} />
                                <input type="hidden" name="order_id" value={o.id} />
                                <input type="hidden" name="expected_version" value={Number(o.version || 1)} />
                                {items.filter((ci) => ci.campaignId === o.campaignId).map((ci) => (
                                  <div key={ci.id} className="rounded-xl border border-nero/10 p-2">
                                    <p className="text-sm font-semibold">{garmentsById[ci.garmentId]?.name || `Articolo ${ci.garmentId}`}</p>
                                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                      {(variantsByGarment[ci.garmentId] || []).map((v: any) => {
                                        const line = editLinesByOrder[o.id]?.get(orderLineKey(ci.id, v.id));
                                        const price = Number(v.priceCents || 0) > 0 ? Number(v.priceCents) : Number(ci.priceCents || 0) > 0 ? Number(ci.priceCents) : Number(garmentsById[ci.garmentId]?.basePriceCents || 0);
                                        return (
                                          <div key={v.id} className="grid grid-cols-[1fr_72px] items-end gap-2 rounded-lg bg-paper/60 p-2">
                                            <label className="text-xs">{v.label || v.size}<input name={`variation_${ci.id}_${v.id}`} defaultValue={line?.variation || ""} placeholder="Variazione" className="input mt-1 w-full" /></label>
                                            <label className="text-xs font-bold uppercase">Qtà<input name={`qty_${ci.id}_${v.id}`} type="number" min={0} max={99} defaultValue={Number(line?.quantity || 0)} data-order-qty="1" data-price-cents={price} data-variation-name={`variation_${ci.id}_${v.id}`} data-initial-qty={Number(line?.quantity || 0)} data-initial-variation={line?.variation || ""} data-label={`${garmentsById[ci.garmentId]?.name || `Articolo ${ci.garmentId}`} · ${v.label || v.size}`} className="input mt-1 w-full text-center" /></label>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                ))}
                                {(unmatchedByOrder[o.id] || []).length ? (
                                  <p className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-bold text-red-800">
                                    {(unmatchedByOrder[o.id] || []).length} righe esistenti non agganciabili al catalogo corrente: salvataggio bloccato per non perderle.
                                  </p>
                                ) : null}
                                <div className="grid gap-3 sm:grid-cols-2">
                                  <label className="text-sm">Note<textarea name="notes" defaultValue={o.notes || ""} data-initial-value={o.notes || ""} className="textarea mt-1" /></label>
                                  <label className="text-sm">Motivo correzione<textarea name="reason" className="textarea mt-1" placeholder="Obbligatorio per azzerare tutte le righe" /></label>
                                </div>
                                <OrderLiveTotal
                                  formId={`staff-edit-${o.id}`}
                                  variationFeeCents={campaignsById[o.campaignId] ? variationFeeCents(campaignsById[o.campaignId]) : 0}
                                  initialPieces={orderPieces(displayItemsByOrder[o.id] || [])}
                                  initialTotalCents={Number(o.totalCents || 0)}
                                  requireDiffConfirmation
                                />
                                <div className="flex flex-wrap gap-2">
                                  <button type="submit" name="mode" value="bozza" className="btn-outline btn-sm">Salva bozza</button>
                                  <button type="submit" name="mode" value="inviato" className="btn-primary btn-sm">Salva correzione e conferma</button>
                                </div>
                              </form>
                              <form action={adminCancelOrderAction} className="mt-4 grid gap-2 rounded-xl border border-red-200 bg-red-50 p-3">
                                <input type="hidden" name="order_id" value={o.id} />
                                <label className="text-sm font-bold" htmlFor={`cancel-reason-${o.id}`}>Annulla ordine con motivo</label>
                                <input id={`cancel-reason-${o.id}`} name="reason" required className="input" />
                                <SubmitButton variant="dark" className="btn-sm">Annulla e notifica socio</SubmitButton>
                              </form>
                            </details>
                          ) : null}
                          {canPay && !["pagato", "esente"].includes(o.paymentStatus) && Number(o.totalCents || 0) > 0 ? (
                            <form action={adminRecordPaymentAction} className="mt-4 grid gap-3 border-t border-nero/10 pt-4">
                              <input type="hidden" name="member_id" value={o.memberId || ""} />
                              <input type="hidden" name="target_type" value="clothing_order" />
                              <input type="hidden" name="target_id" value={o.id} />
                              <input type="hidden" name="back" value="/gestione/vestiario" />
                              <input type="hidden" name="payment_request_id" value={randomToken(8)} />
                              <div>
                                <label htmlFor="f-amount" className="label">Importo €</label>
                                <input
                                  id="f-amount"
                                  name="amount"
                                  defaultValue={(
                                    (remainingCentsForTarget({ targetType: "clothing_order", target: o, payments }) ||
                                      Number(o.totalCents || 0)) /
                                    100
                                  ).toFixed(2).replace(".", ",")}
                                  className="input"
                                />
                              </div>
                              <div>
                                <label htmlFor="f-method" className="label">Metodo</label>
                                <select id="f-method" name="method" className="select">
                                  <option value="bonifico">Bonifico</option>
                                  <option value="contanti">Contanti</option>
                                  <option value="pos">POS</option>
                                  <option value="altro">Altro</option>
                                </select>
                              </div>
                              <div>
                                <label htmlFor="f-paid-on" className="label">Data</label>
                                <input id="f-paid-on" name="paid_on" type="date" defaultValue={todayInRome()} className="input" />
                              </div>
                              <div>
                                <label htmlFor="f-receipt-no" className="label">Ricevuta</label>
                                <input id="f-receipt-no" name="receipt_no" className="input" />
                              </div>
                              <SubmitButton variant="primary" className="btn-sm">Registra incasso</SubmitButton>
                            </form>
                          ) : null}
                          <div className="mt-4 border-t border-nero/10 pt-3 text-xs text-nero/65">
                            {orderStage(o.status) === "consegnato" ? (
                              <p>Consegnato{o.deliveredAt ? ` il ${formatDateTime(o.deliveredAt)}` : ""}{o.pickedUpBy ? ` · ritirato da ${o.pickedUpBy}` : ""}.</p>
                            ) : orderStage(o.status) === "pronto_ritiro" ? (
                              <p>Pronto per il ritiro: registra la consegna dal riepilogo ritiri.</p>
                            ) : orderStage(o.status) === "annullato" ? (
                              <p>Ordine annullato.</p>
                            ) : (
                              <p>Da preparare: segna «Pronto per il ritiro» quando i capi sono pronti.</p>
                            )}
                            <Link href={`/gestione/vestiario/ritiri/${o.memberId}`} className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em] text-nero underline decoration-cyano decoration-2 underline-offset-4 hover:text-cyano-dark">
                              Riepilogo ritiri <Icon name="arrow" />
                            </Link>
                          </div>
                        </div>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-nero/65">{hasFilters ? "Nessun ordine corrisponde ai filtri." : "Nessun ordine ricevuto."}</p>}
      </section>
    </div>
  );
}


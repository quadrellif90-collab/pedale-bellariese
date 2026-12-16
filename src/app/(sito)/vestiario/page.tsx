import Link from "next/link";
import { Icon, SectionHead } from "@/components/ui";
import { CoverFrame } from "@/components/site/Cards";
import { getCampaignItems, getOpenCampaigns, getGarment, getVariantsForGarment } from "@/lib/content";
import { campaignEffectiveStatus, campaignStatusLabel } from "@/lib/domain";
import { euro, formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Vestiario" };

export default async function ClothingPublicPage() {
  const campaigns = await getOpenCampaigns();
  const detailed = await Promise.all(
    campaigns
      .filter((c) => campaignEffectiveStatus(c) === "open")
      .map(async (c) => {
        const items = await getCampaignItems(c.$id);
        const expanded = await Promise.all(
          items.map(async (ci) => {
            const garment = await getGarment(ci.garment_id);
            const variants = garment ? await getVariantsForGarment(garment.$id) : [];
            return { ci, garment, variants };
          }),
        );
        return { campaign: c, items: expanded };
      }),
  );

  return (
    <>
      <section className="bg-nero text-paper">
        <div className="container-pb relative overflow-hidden py-16 sm:py-20">
          <div className="hero-grid opacity-25" />
          <div className="relative max-w-3xl">
            <div className="kicker mb-3">Vestiario ufficiale</div>
            <h1 className="display text-5xl sm:text-7xl">La maglia del Pedale.</h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-paper/65">
              Capi tecnici e linee club. Gli ordini si effettuano dall&apos;area soci nelle finestre indicate: scegli variante e quantitÃ , invia l&apos;ordine e segui lo stato fino al ritiro.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/area/vestiario" className="btn-primary">Ordina dall&apos;area soci <Icon name="arrow" /></Link>
              <Link href="/contatti" className="btn-outline border-paper/30 text-paper hover:bg-paper hover:text-nero">Info taglie e ritiro</Link>
            </div>
          </div>
        </div>
      </section>

      <section className="container-pb py-16">
        <SectionHead kicker="Collezione" title="Campagne ordini aperte." intro="Ogni campagna ha una finestra di apertura e chiusura, prezzi definiti dal club e un limite di pezzi per socio quando previsto." />
        {detailed.length ? (
          <div className="space-y-14">
            {detailed.map(({ campaign, items }) => (
              <div key={campaign.$id} className="overflow-hidden rounded-3xl border border-nero/10 bg-cream">
                <div className="grid gap-6 border-b border-nero/10 p-6 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-end">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="badge tone-ok">{campaignStatusLabel(campaignEffectiveStatus(campaign))}</span>
                      {campaign.season ? <span className="badge tone-neutral">{campaign.season}</span> : null}
                    </div>
                    <h2 className="display mt-3 text-4xl sm:text-5xl">{campaign.name}</h2>
                    {campaign.description ? <p className="mt-3 max-w-2xl text-sm leading-relaxed text-nero/60">{campaign.description}</p> : null}
                  </div>
                  <div className="rounded-2xl border border-nero/10 bg-paper px-5 py-4 text-sm">
                    <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-nero/45">Ordini fino al</div>
                    <div className="mt-1 font-display text-2xl font-bold uppercase">{formatDate(campaign.closes_at)}</div>
                    {campaign.opens_at ? <div className="mt-1 text-xs text-nero/50">Aperti dal {formatDate(campaign.opens_at)}</div> : null}
                  </div>
                </div>
                {items.length ? (
                  <div className="grid gap-6 p-6 sm:grid-cols-2 sm:p-8 lg:grid-cols-3">
                    {items.map(({ ci, garment, variants }) =>
                      garment ? (
                        <div key={ci.$id} className="flex flex-col overflow-hidden rounded-2xl border border-nero/10 bg-paper">
                          <CoverFrame fileId={garment.image_file_id} label={garment.category || "Vestiario"} className="h-44 w-full" />
                          <div className="flex flex-1 flex-col p-5">
                            <div className="eyebrow">{garment.category || "Abbigliamento"}</div>
                            <h3 className="mt-1 font-display text-2xl font-bold uppercase leading-none tracking-tight">{garment.name}</h3>
                            {garment.description ? <p className="mt-2 line-clamp-2 text-sm text-nero/60">{garment.description}</p> : null}
                            <div className="mt-4 flex flex-wrap gap-1.5">
                              {variants.length ? (
                                variants.slice(0, 8).map((v) => (
                                  <span key={v.$id} className="rounded-full border border-nero/15 px-2.5 py-1 text-[11px] font-semibold text-nero/65">
                                    {v.label || [v.size, v.color].filter(Boolean).join(" Â· ")}
                                  </span>
                                ))
                              ) : (
                                <span className="text-xs text-nero/45">Varianti in definizione</span>
                              )}
                            </div>
                            <div className="mt-5 flex items-center justify-between border-t border-nero/10 pt-4">
                              <span className="font-display text-2xl font-bold">{euro(Number(ci.price_cents || 0) > 0 ? ci.price_cents : garment.base_price_cents)}</span>
                              {ci.max_per_member ? <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-nero/45">Max {ci.max_per_member} pz</span> : null}
                            </div>
                          </div>
                        </div>
                      ) : null,
                    )}
                  </div>
                ) : (
                  <div className="p-8 text-sm text-nero/55">I capi di questa campagna saranno pubblicati a breve.</div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-nero/10 bg-paper/60 px-6 py-5 sm:px-8">
                  <div className="text-sm text-nero/60">
                    {campaign.pickup_info ? campaign.pickup_info : "Ritiro e consegne comunicati dalla segreteria."}
                  </div>
                  <Link href="/area/vestiario" className="btn-dark btn-sm">Ordina ora <Icon name="arrow" /></Link>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-3xl border border-dashed border-nero/20 bg-cream/60 px-6 py-12 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-nero/[0.06] text-nero/50">
              <Icon name="shirt" className="h-5 w-5" />
            </div>
            <div className="font-display text-3xl font-bold uppercase tracking-tight">Nessuna campagna aperta in questo momento.</div>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-nero/55">
              Le finestre di ordine vengono aperte piÃ¹ volte l&apos;anno. I soci attivi ricevono un avviso via email, Telegram e notifica push all&apos;apertura.
            </p>
            <div className="mt-5">
              <Link href="/login?next=/area/vestiario" className="btn-outline btn-sm">Vai all&apos;area soci</Link>
            </div>
          </div>
        )}
      </section>

      <section className="border-t border-nero/10 bg-cream">
        <div className="container-pb grid gap-6 py-14 sm:grid-cols-3">
          {[
            ["01", "Scegli con calma", "Dall'area soci vedi varianti, taglie e limiti per socio prima di inviare l'ordine."],
            ["02", "Paga come indicato", "Bonifico, contanti o POS: la segreteria registra il pagamento e lo vedi nell'area soci."],
            ["03", "Ritira in sede", "Quando il materiale arriva, il club comunica giorno e luogo di ritiro."],
          ].map(([n, title, text]) => (
            <div key={n} className="flex gap-4">
              <div className="font-display text-4xl font-extrabold leading-none text-cyano/35">{n}</div>
              <div>
                <div className="font-display text-xl font-bold uppercase tracking-tight">{title}</div>
                <p className="mt-1 text-sm leading-relaxed text-nero/60">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}


import { Icon, Notice, PageHeader } from "@/components/ui";
import { SocialEmbedCard } from "@/components/client/SocialEmbedCard";
import { SponsorCarousel } from "@/components/client/SponsorCarousel";
import { requireMemberPage } from "@/lib/auth";
import { getSiteSettings, getSponsors } from "@/lib/content";
import { getMemberSocialGallery } from "@/lib/social-feed";
import { toSponsorCarouselItems } from "@/lib/sponsors";

export const dynamic = "force-dynamic";
export const metadata = { title: "Social e foto" };

export default async function AreaSocialPage() {
  await requireMemberPage();
  const [settings, sponsors, gallery] = await Promise.all([
    getSiteSettings(),
    getSponsors(),
    getMemberSocialGallery(24),
  ]);

  return (
    <div>
      <PageHeader
        kicker="Solo per soci"
        title="Social e foto."
        intro="Contenuti ufficiali Instagram e Facebook approvati dal club. Sono visibili solo dopo accesso e Meta viene contattata solo quando scegli di caricare un contenuto."
        actions={
          <>
            {settings.instagram ? <a href={settings.instagram} target="_blank" rel="noopener noreferrer" className="btn-primary btn-sm">Segui su Instagram</a> : null}
            {settings.facebook ? <a href={settings.facebook} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm">Gruppo Facebook</a> : null}
          </>
        }
      />

      {!gallery.apiConfigured ? (
        <Notice tone="info" className="mb-6">
          Gallery curata attiva. Il feed automatico Meta si accenderà quando account professionale/Pagina, Meta app e token server saranno configurati da Filippo.
        </Notice>
      ) : null}

      {gallery.items.length ? (
        <section className="grid gap-6 md:grid-cols-2 xl:grid-cols-3" aria-label="Gallery social del club">
          {gallery.items.map((item) => <SocialEmbedCard key={`${item.source}-${item.id}-${item.url}`} item={item} />)}
        </section>
      ) : (
        <section className="card text-center">
          <Icon name="bookmark" className="mx-auto text-cyano-dark" />
          <h2 className="panel-title mt-3">Prime foto in arrivo.</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-nero/65">
            Lo staff sta selezionando contenuti ufficiali e approvati. Intanto segui il club su Instagram e Facebook.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {settings.instagram ? <a href={settings.instagram} target="_blank" rel="noopener noreferrer" className="btn-primary btn-sm">Instagram</a> : null}
            {settings.facebook ? <a href={settings.facebook} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm">Facebook</a> : null}
          </div>
        </section>
      )}

      {sponsors.length ? (
        <section className="mt-10 rounded-3xl border border-nero/10 bg-cream p-5 sm:p-7" aria-label="Sponsor">
          <div className="eyebrow mb-5 text-center">Con il sostegno di</div>
          <SponsorCarousel sponsors={toSponsorCarouselItems(sponsors)} />
        </section>
      ) : null}
    </div>
  );
}

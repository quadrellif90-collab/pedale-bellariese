import Link from "next/link";
import { BrandMark, Icon } from "@/components/ui";
import { MobileMenu } from "@/components/client/MobileMenu";
import { NavLink } from "@/components/client/NavLink";
import { SiteHeaderActions } from "@/components/client/SiteSession";
import type { SiteSettings } from "@/lib/defaults";
import { SponsorCarousel } from "@/components/client/SponsorCarousel";
import type { SponsorCarouselItem } from "@/lib/sponsors";
import { normalizePublicBalanceSettings } from "@/lib/public-balance";
import { subscribeMailingAction } from "@/app/actions";
import { SocialFollowButtons, SocialFollowIconLinks } from "@/components/site/SocialFollowButtons";

const NAV = [
  { href: "/club", label: "Il club" },
  { href: "/news", label: "News" },
  { href: "/eventi", label: "Eventi" },
  { href: "/vestiario", label: "Vestiario" },
  { href: "/diventa-socio", label: "Diventa socio" },
  { href: "/contatti", label: "Contatti" },
  { href: "/mappa", label: "Mappa" },
];

export function SiteHeader({ settings }: { settings: SiteSettings }) {
  return (
    <header className="pt-safe sticky top-0 z-40 border-b border-white/10 bg-nero/95 text-paper shadow-[0_10px_30px_-24px_rgba(0,0,0,0.85)] backdrop-blur-xl backdrop-saturate-150">
      <div className="container-pb flex h-[70px] items-center justify-between gap-4">
        <Link href="/" aria-label={`${settings.club_name} — home`} className="shrink-0">
          <BrandMark onDark />
        </Link>

        <nav className="hidden items-center gap-6 lg:flex" aria-label="Navigazione principale">
          {NAV.map((item) => (
            <NavLink key={item.href} href={item.href} className="nav-link">
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <SocialFollowIconLinks facebook={settings.facebook} instagram={settings.instagram} />
          <SiteHeaderActions />
        </div>

        <MobileMenu nav={NAV} facebook={settings.facebook} instagram={settings.instagram} />
      </div>
    </header>
  );
}

export function SiteFooter({ settings, sponsors = [] }: { settings: SiteSettings; sponsors?: SponsorCarouselItem[] }) {
  const publicBalanceEnabled = normalizePublicBalanceSettings(settings).enabled;
  const socials = [
    { href: settings.strava, label: "Strava" },
    { href: settings.youtube, label: "YouTube" },
  ].filter((s) => Boolean(s.href));

  return (
    <footer className="surface-dark mt-16 text-paper sm:mt-24">
      <div className="route-rule" />
      {sponsors.length ? (
        <div className="container-pb pt-10">
          <div className="eyebrow mb-4 text-center text-paper/80">Con il sostegno di</div>
          <SponsorCarousel sponsors={sponsors} compact dark label="Sponsor nel footer" />
        </div>
      ) : null}
      <div className="container-pb grid gap-12 py-14 lg:grid-cols-[1.2fr_0.8fr_1fr]">
        <div>
          <BrandMark onDark />
          <p className="mt-5 max-w-sm text-sm leading-relaxed text-paper/90">{settings.about_short}</p>
          <div className="mt-5 space-y-1.5 text-sm text-paper/90">
            <div>{settings.address}</div>
            {settings.email ? (
              <div>
                <a href={`mailto:${settings.email}`} className="underline decoration-cyano/60 underline-offset-4 hover:text-paper">
                  {settings.email}
                </a>
              </div>
            ) : null}
            {settings.phone ? <div>{settings.phone}</div> : null}
          </div>
          <div className="mt-5">
            <div className="eyebrow mb-2 text-paper/90">Seguici</div>
            <SocialFollowButtons facebook={settings.facebook} instagram={settings.instagram} variant="light" compact />
            {socials.length ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {socials.map((s) => (
                  <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer" className="rounded-full border border-paper/20 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-paper/90 hover:border-paper/60 hover:text-paper">
                    {s.label}
                  </a>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <div>
          <div className="eyebrow text-paper/90">Esplora</div>
          <ul className="mt-4 space-y-2.5 text-sm">
            {NAV.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="text-paper/90 transition-colors hover:text-paper">
                  {item.label}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/guida" className="text-paper/90 transition-colors hover:text-paper">
                Guida
              </Link>
            </li>
            {publicBalanceEnabled ? (
              <li>
                <Link href="/trasparenza" className="text-paper/90 transition-colors hover:text-paper">
                  Rendiconto annuale
                </Link>
              </li>
            ) : null}
            <li>
              <Link href="/privacy" className="text-paper/90 transition-colors hover:text-paper">
                Privacy e consensi
              </Link>
            </li>
            <li>
              <Link href="/login" className="text-paper/90 transition-colors hover:text-paper">
                Area soci
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <div className="eyebrow text-paper/90">Resta in gruppo</div>
          <p className="mt-4 text-sm leading-relaxed text-paper/90">{settings.newsletter_text}</p>
          <form action={subscribeMailingAction} className="mt-4 space-y-2.5">
            <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
            <input type="hidden" name="source" value="footer" />
            <input type="hidden" name="redirect_to" value="/contatti" />
            <label className="sr-only" htmlFor="footer-email">
              Email per la newsletter
            </label>
            <input id="footer-email" name="email" type="email" required placeholder="Email per le news del club" className="input border-paper/20 bg-white/95 text-nero" />
            <label className="sr-only" htmlFor="footer-name">
              Nome (facoltativo)
            </label>
            <input id="footer-name" name="first_name" type="text" placeholder="Nome (facoltativo)" className="input border-paper/20 bg-white/95 text-nero" />
            <label className="flex items-start gap-2 text-[13px] leading-relaxed text-paper/95">
              <input type="checkbox" name="consent" required className="checkbox mt-0.5" />
              <span>
                Acconsento a ricevere la newsletter e ho letto la{" "}
                <Link href="/privacy" className="underline underline-offset-2 hover:text-paper">
                  privacy policy
                </Link>
                .
              </span>
            </label>
            <button type="submit" className="btn-primary w-full">
              Iscrivimi alla mailing list <Icon name="arrow" />
            </button>
          </form>
        </div>
      </div>
      <div className="border-t border-paper/10">
        <div className="container-pb pb-safe-footer flex flex-col gap-2 pt-5 text-[11px] uppercase tracking-[0.12em] text-paper/85 sm:flex-row sm:items-center sm:justify-between">
          <span>© {new Date().getFullYear()} ASD Pedale Bellariese · {settings.city}</span>
          <span>Costruito su strada, con cura.</span>
        </div>
      </div>
    </footer>
  );
}


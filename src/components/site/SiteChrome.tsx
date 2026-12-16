import Link from "next/link";
import { BrandMark, Icon } from "@/components/ui";
import type { SiteSettings } from "@/lib/defaults";
import { subscribeMailingAction } from "@/app/actions";

const NAV = [
  { href: "/club", label: "Il club" },
  { href: "/news", label: "News" },
  { href: "/eventi", label: "Eventi" },
  { href: "/vestiario", label: "Vestiario" },
  { href: "/diventa-socio", label: "Diventa socio" },
  { href: "/contatti", label: "Contatti" },
];

export function SiteHeader({
  settings,
  loggedIn,
  isStaff,
}: {
  settings: SiteSettings;
  loggedIn: boolean;
  isStaff: boolean;
}) {
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-nero/95 text-paper backdrop-blur">
      <div className="container-pb flex h-[70px] items-center justify-between gap-4">
        <Link href="/" aria-label={`${settings.club_name} — home`} className="shrink-0">
          <BrandMark light={false} />
        </Link>

        <nav className="hidden items-center gap-6 lg:flex" aria-label="Navigazione principale">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="nav-link">
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          {loggedIn ? (
            <>
              {isStaff ? (
                <Link href="/gestione" className="btn-outline btn-sm border-paper/25 text-paper hover:border-paper hover:bg-paper hover:text-nero">
                  Gestione
                </Link>
              ) : null}
              <Link href="/area" className="btn-primary btn-sm">
                Area soci
              </Link>
            </>
          ) : (
            <Link href="/login" className="btn-primary btn-sm">
              Area soci
            </Link>
          )}
        </div>

        <details className="group relative lg:hidden">
          <summary className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-full border border-paper/25 text-paper [&::-webkit-details-marker]:hidden" aria-label="Apri menu">
            <Icon name="menu" className="h-5 w-5" />
          </summary>
          <div className="absolute right-0 top-12 w-[280px] rounded-2xl border border-nero/10 bg-cream p-3 text-nero shadow-2xl">
            <nav className="flex flex-col" aria-label="Navigazione mobile">
              {NAV.map((item) => (
                <Link key={item.href} href={item.href} className="rounded-xl px-3 py-2.5 text-sm font-bold uppercase tracking-wide text-nero/75 hover:bg-nero/[0.06] hover:text-nero">
                  {item.label}
                </Link>
              ))}
            </nav>
            <div className="mt-2 grid gap-2 border-t border-nero/10 pt-3">
              {loggedIn ? (
                <>
                  <Link href="/area" className="btn-primary btn-sm w-full">
                    Area soci
                  </Link>
                  {isStaff ? (
                    <Link href="/gestione" className="btn-outline btn-sm w-full">
                      Gestione
                    </Link>
                  ) : null}
                </>
              ) : (
                <Link href="/login" className="btn-primary btn-sm w-full">
                  Accedi all'area soci
                </Link>
              )}
              {!loggedIn ? (
                <Link href="/registrati" className="btn-outline btn-sm w-full">
                  Registrati
                </Link>
              ) : null}
            </div>
          </div>
        </details>
      </div>
    </header>
  );
}

export function SiteFooter({ settings }: { settings: SiteSettings }) {
  const socials = [
    { href: settings.instagram, label: "Instagram" },
    { href: settings.facebook, label: "Facebook" },
    { href: settings.strava, label: "Strava" },
    { href: settings.youtube, label: "YouTube" },
  ].filter((s) => Boolean(s.href));

  return (
    <footer className="mt-24 bg-nero text-paper">
      <div className="route-rule" />
      <div className="container-pb grid gap-12 py-14 lg:grid-cols-[1.2fr_0.8fr_1fr]">
        <div>
          <BrandMark light={false} />
          <p className="mt-5 max-w-sm text-sm leading-relaxed text-paper/60">{settings.about_short}</p>
          <div className="mt-5 space-y-1.5 text-sm text-paper/70">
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
          {socials.length ? (
            <div className="mt-5 flex flex-wrap gap-2">
              {socials.map((s) => (
                <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer" className="rounded-full border border-paper/20 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-paper/70 hover:border-paper/60 hover:text-paper">
                  {s.label}
                </a>
              ))}
            </div>
          ) : null}
        </div>

        <div>
          <div className="eyebrow text-paper/45">Esplora</div>
          <ul className="mt-4 space-y-2.5 text-sm">
            {NAV.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="text-paper/70 transition-colors hover:text-paper">
                  {item.label}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/privacy" className="text-paper/70 transition-colors hover:text-paper">
                Privacy e consensi
              </Link>
            </li>
            <li>
              <Link href="/login" className="text-paper/70 transition-colors hover:text-paper">
                Area soci
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <div className="eyebrow text-paper/45">Resta in gruppo</div>
          <p className="mt-4 text-sm leading-relaxed text-paper/60">{settings.newsletter_text}</p>
          <form action={subscribeMailingAction} className="mt-4 space-y-2.5">
            <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
            <input type="hidden" name="source" value="footer" />
            <input type="hidden" name="redirect_to" value="/contatti" />
            <label className="sr-only" htmlFor="footer-email">
              Email per la newsletter
            </label>
            <input id="footer-email" name="email" type="email" required placeholder="la-tua@email.it" className="input border-paper/20 bg-white/95 text-nero" />
            <label className="sr-only" htmlFor="footer-name">
              Nome (facoltativo)
            </label>
            <input id="footer-name" name="first_name" type="text" placeholder="Nome (facoltativo)" className="input border-paper/20 bg-white/95 text-nero" />
            <label className="flex items-start gap-2 text-[11px] leading-relaxed text-paper/60">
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
        <div className="container-pb flex flex-col gap-2 py-5 text-[11px] uppercase tracking-[0.12em] text-paper/40 sm:flex-row sm:items-center sm:justify-between">
          <span>© {new Date().getFullYear()} ASD Pedale Bellariese · {settings.city}</span>
          <span>Costruito su strada, con cura.</span>
        </div>
      </div>
    </footer>
  );
}


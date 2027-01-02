import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandMark, Icon, SubmitButton } from "@/components/ui";
import { getSessionUser, hasPermission, isStaff } from "@/lib/auth";
import { logoutAction } from "@/app/actions";
import { NavLink } from "@/components/client/NavLink";
import { AdminMobileMenu } from "@/components/client/AdminMobileMenu";
import { PERMISSIONS_UNAVAILABLE_ERROR } from "@/lib/role-permissions";

export const dynamic = "force-dynamic";

const NAV: Array<{ href: string; label: string; icon: string; perm?: string }> = [
  { href: "/gestione", label: "Dashboard", icon: "chart" },
  { href: "/gestione/onboarding", label: "Onboarding guidato", icon: "check" },
  { href: "/gestione/soci", label: "Soci", icon: "users", perm: "members.read" },
  { href: "/gestione/iscrizioni", label: "Iscrizioni", icon: "edit", perm: "members.write" },
  { href: "/gestione/certificati", label: "Certificati", icon: "file", perm: "certificates.verify" },
  { href: "/gestione/tesseramenti", label: "Tesseramenti", icon: "shield", perm: "memberships.manage" },
  { href: "/gestione/myacsi", label: "MyACSI", icon: "shield", perm: "myacsi.manage" },
  { href: "/gestione/stagioni", label: "Stagioni", icon: "calendar", perm: "settings.manage" },
  { href: "/gestione/pagamenti", label: "Pagamenti", icon: "chart", perm: "payments.manage" },
  { href: "/gestione/vestiario", label: "Vestiario", icon: "shirt", perm: "clothing.manage" },
  { href: "/gestione/eventi", label: "Eventi", icon: "flag", perm: "events.manage" },
  { href: "/gestione/verbali", label: "Verbali", icon: "file", perm: "members.read" },
  { href: "/gestione/comunicazioni", label: "Comunicazioni", icon: "send", perm: "communications.send" },
  { href: "/gestione/mailing", label: "Mailing list", icon: "mail", perm: "mailing.manage" },
  { href: "/gestione/contenuti", label: "Contenuti", icon: "edit", perm: "content.manage" },
  { href: "/gestione/sponsor", label: "Sponsor", icon: "shield", perm: "content.manage" },
  { href: "/gestione/messaggi", label: "Messaggi sito", icon: "bookmark", perm: "content.manage" },
  { href: "/gestione/importa", label: "Importa dati", icon: "upload", perm: "import.manage" },
  { href: "/gestione/utenti", label: "Utenti e ruoli", icon: "user", perm: "users.manage" },
  { href: "/gestione/impostazioni", label: "Impostazioni", icon: "settings", perm: "settings.manage" },
  { href: "/gestione/messa-in-esercizio", label: "Messa in esercizio", icon: "check", perm: "settings.manage" },
  { href: "/gestione/sicurezza", label: "Sicurezza MFA", icon: "shield" },
  { href: "/gestione/audit", label: "Registro attività", icon: "bookmark", perm: "audit.read" },
];

function GlobalSearchForm({
  id,
  className,
  inputClassName,
  buttonClassName,
}: {
  id: string;
  className: string;
  inputClassName: string;
  buttonClassName: string;
}) {
  return (
    <form action="/gestione/cerca" method="get" role="search" className={className}>
      <label htmlFor={id} className="sr-only">Cerca nel gestionale</label>
      <input
        id={id}
        name="q"
        type="search"
        placeholder="Cerca nel gestionale…"
        maxLength={120}
        className={inputClassName}
      />
      <button type="submit" aria-label="Cerca nel gestionale" className={buttonClassName}>
        <Icon name="search" className="h-4 w-4" />
      </button>
    </form>
  );
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSessionUser();
  if (!session) redirect("/login?next=/gestione");
  if (session.permissionsError) {
    return (
      <div className="surface-light min-h-dvh flex items-center justify-center px-5 pt-safe pb-safe">
        <div className="card max-w-lg text-center">
          <BrandMark />
          <h1 className="display mt-6 text-3xl text-nero">Permessi non verificabili.</h1>
          <p className="mt-3 text-sm leading-relaxed text-nero/65">{PERMISSIONS_UNAVAILABLE_ERROR}</p>
          <div className="mt-5 flex justify-center gap-3">
            <Link href="/gestione" className="btn-primary btn-sm">Riprova</Link>
            <form action={logoutAction}>
              <SubmitButton variant="outline" className="btn-sm">Esci</SubmitButton>
            </form>
          </div>
        </div>
      </div>
    );
  }
  if (!isStaff(session)) redirect("/area");
  const items = NAV.filter((n) => !n.perm || hasPermission(session, n.perm));

  return (
    <div className="surface-light min-h-dvh lg:grid lg:grid-cols-[252px_1fr] print:block">
      <a href="#contenuto" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-cyano focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-nero">Salta al contenuto</a>
      <aside className="surface-dark pt-safe pb-safe hidden flex-col text-paper lg:sticky lg:top-0 lg:flex lg:h-dvh lg:border-r lg:border-white/10 print:hidden">
        <div className="border-b border-paper/10 px-5 py-5">
          <Link href="/gestione" aria-label="Dashboard gestione"><BrandMark onDark /></Link>
          <div className="mt-3 text-[11px] font-bold uppercase tracking-[0.18em] text-paper/60">Suite gestione club</div>
          <GlobalSearchForm
            id="admin-global-search-desktop"
            className="mt-4 flex items-center gap-2"
            inputClassName="min-w-0 flex-1 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-sm text-paper placeholder:text-paper/45 focus:border-cyano focus:outline-none"
            buttonClassName="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-paper transition hover:border-cyano hover:text-cyano focus:outline-none focus-visible:ring-2 focus-visible:ring-cyano"
          />
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Menu gestione">
          {items.map((item) => (
            <NavLink key={item.href} href={item.href} exact={item.href === "/gestione"} className="aside-link">
              <Icon name={item.icon} className="h-[17px] w-[17px]" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-paper/10 p-4">
          <div className="rounded-xl border border-white/10 bg-white/[0.07] px-3.5 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
            <div className="truncate text-sm font-semibold text-paper">{session.displayName || session.email}</div>
            <div className="truncate text-[11px] text-paper/65">{session.email}</div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <Link href="/" className="text-[11px] font-bold uppercase tracking-[0.1em] text-paper/70 hover:text-paper">Vai al sito</Link>
              <Link href="/guida" className="text-[11px] font-bold uppercase tracking-[0.1em] text-paper/70 hover:text-paper">Guida</Link>
            </div>
            <form action={logoutAction}>
              <button type="submit" className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-paper/70 hover:text-paper">
                <Icon name="logout" /> Esci
              </button>
            </form>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="pt-safe sticky top-0 z-30 border-b border-nero/10 bg-paper/95 backdrop-blur-xl backdrop-saturate-150 lg:hidden print:hidden">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-5">
            <Link href="/gestione"><BrandMark /></Link>
            <AdminMobileMenu
              items={items.map((item) => ({
                href: item.href,
                label: item.label,
                icon: <Icon name={item.icon} />,
              }))}
              footer={
                <div className="flex flex-col gap-1">
                  <Link href="/" className="menu-item">Vai al sito</Link>
                  <Link href="/guida" className="menu-item"><Icon name="file" /> Guida</Link>
                  <form action={logoutAction}>
                    <button type="submit" className="menu-item w-full"><Icon name="logout" /> Esci</button>
                  </form>
                </div>
              }
            />
          </div>
          <div className="px-4 pb-3 sm:px-5">
            <GlobalSearchForm
              id="admin-global-search-mobile"
              className="flex items-center gap-2"
              inputClassName="min-w-0 flex-1 rounded-xl border border-nero/15 bg-white/70 px-3 py-2 text-sm text-nero placeholder:text-nero/45 focus:border-cyano focus:outline-none"
              buttonClassName="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-nero/15 bg-white/70 text-nero transition hover:border-cyano hover:text-cyano-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-cyano"
            />
          </div>
        </header>
        <main id="contenuto" className="px-5 pt-7 pb-safe sm:px-8 sm:pt-9 xl:px-12">{children}</main>
      </div>
    </div>
  );
}


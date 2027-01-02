import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandMark, Badge, Icon, Notice, SubmitButton } from "@/components/ui";
import { getSessionUser, isStaff } from "@/lib/auth";
import { logoutAction, resendVerificationAction } from "@/app/actions";
import { NavLink } from "@/components/client/NavLink";
import { ActionsMenu } from "@/components/client/ActionsMenu";

export const dynamic = "force-dynamic";

const TABS = [
  { href: "/area", label: "Panoramica" },
  { href: "/area/tessera", label: "Tessera" },
  { href: "/area/profilo", label: "Profilo" },
  { href: "/area/certificati", label: "Certificati e documenti" },
  { href: "/area/tesseramento", label: "Tesseramento" },
  { href: "/area/vestiario", label: "Vestiario" },
  { href: "/area/eventi", label: "Eventi" },
  { href: "/area/comunicazioni", label: "Comunicazioni" },
  { href: "/area/social", label: "Social e foto" },
  { href: "/area/onboarding", label: "Onboarding guidato" },
  { href: "/area/preferenze", label: "Preferenze" },
];

export default async function AreaLayout({ children }: { children: React.ReactNode }) {
  const session = await getSessionUser();
  if (!session) redirect("/login?next=/area");
  if (!session.member) {
    if (isStaff(session)) redirect("/gestione");
    redirect("/registrati?errore=scheda-non-collegata");
  }
  const member = session.member;
  const verified = Boolean(session.emailVerified);
  return (
    <div className="surface-light min-h-dvh">
      <a href="#contenuto" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-cyano focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-nero">Salta al contenuto</a>
      <header className="surface-dark pt-safe text-paper print:hidden">
        <div className="container-pb flex h-[64px] items-center justify-between gap-4">
          <Link href="/" aria-label="Torna al sito"><BrandMark onDark /></Link>
          <nav className="flex items-center gap-2 sm:gap-4" aria-label="Navigazione area soci">
            <Link href="/" className="hidden text-[12px] font-bold uppercase tracking-[0.1em] text-paper/75 hover:text-paper sm:inline">Sito</Link>
            {isStaff(session) ? (
              <Link href="/gestione" className="hidden text-[12px] font-bold uppercase tracking-[0.1em] text-paper/75 hover:text-paper sm:inline">Gestione</Link>
            ) : null}
            <form action={logoutAction}>
              <SubmitButton variant="outline" className="btn-sm border-paper/25 text-paper hover:bg-paper hover:text-nero">
                <Icon name="logout" /> Esci
              </SubmitButton>
            </form>
          </nav>
        </div>
      </header>

      <div className="border-b border-nero/10 bg-white/60 backdrop-blur-xl backdrop-saturate-150 print:hidden">
        <div className="container-pb hidden items-center gap-3 overflow-x-auto py-3 lg:flex">
          {TABS.map((t) => (
            <NavLink key={t.href} href={t.href} exact={t.href === "/area"} className="tab-link shrink-0">
              {t.label}
            </NavLink>
          ))}
        </div>
        <div className="container-pb flex items-center justify-between gap-3 py-3 lg:hidden">
          <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-nero/60">Area soci</span>
          <ActionsMenu label="Sezioni">
            {TABS.map((t) => (
              <NavLink key={t.href} href={t.href} exact={t.href === "/area"} className="actions-menu-item">
                {t.label}
              </NavLink>
            ))}
          </ActionsMenu>
        </div>
      </div>

      <main id="contenuto" className="container-pb pt-8 pb-safe-lg sm:pt-10">
        {!verified ? (
          <Notice tone="info" className="no-print mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>Il tuo indirizzo email non è ancora verificato (facoltativo): puoi usare l'area soci lo stesso.</span>
            <form action={resendVerificationAction}>
              <input type="hidden" name="back" value="/area" />
              <SubmitButton variant="outline" className="btn-sm shrink-0">Invia verifica</SubmitButton>
            </form>
          </Notice>
        ) : null}
        {member.status !== "attivo" ? (
          <Notice tone="warn" className="no-print mb-6">
            <div className="flex flex-wrap items-center gap-2">
              <Icon name="clock" />
              <span>
                La tua scheda socio è <strong>{member.status === "in_attesa" ? "in attesa di approvazione" : member.status}</strong>. Puoi già completare profilo e certificato; ordini, eventi e tesseramento si attivano dopo l'approvazione della segreteria.
              </span>
              <Badge tone="warn">Stato: {member.status}</Badge>
            </div>
          </Notice>
        ) : null}
        {children}
      </main>
    </div>
  );
}


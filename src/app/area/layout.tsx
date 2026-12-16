import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandMark, Badge, Icon, Notice } from "@/components/ui";
import { getSessionUser, isStaff } from "@/lib/auth";
import { logoutAction, resendVerificationAction } from "@/app/actions";

export const dynamic = "force-dynamic";

const TABS = [
  { href: "/area", label: "Panoramica" },
  { href: "/area/profilo", label: "Profilo" },
  { href: "/area/certificati", label: "Certificati e documenti" },
  { href: "/area/tesseramento", label: "Tesseramento" },
  { href: "/area/vestiario", label: "Vestiario" },
  { href: "/area/eventi", label: "Eventi" },
  { href: "/area/comunicazioni", label: "Comunicazioni" },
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
  const verified = Boolean(session.user?.emailVerification);
  return (
    <div className="min-h-screen bg-paper">
      <header className="bg-nero text-paper">
        <div className="container-pb flex h-[64px] items-center justify-between gap-4">
          <Link href="/" aria-label="Torna al sito"><BrandMark light /></Link>
          <nav className="flex items-center gap-2 sm:gap-4" aria-label="Navigazione area soci">
            <Link href="/" className="hidden text-[12px] font-bold uppercase tracking-[0.1em] text-paper/65 hover:text-paper sm:inline">Sito</Link>
            {isStaff(session) ? (
              <Link href="/gestione" className="hidden text-[12px] font-bold uppercase tracking-[0.1em] text-paper/65 hover:text-paper sm:inline">Gestione</Link>
            ) : null}
            <form action={logoutAction}>
              <button type="submit" className="btn-outline btn-sm border-paper/25 text-paper hover:bg-paper hover:text-nero">
                <Icon name="logout" /> Esci
              </button>
            </form>
          </nav>
        </div>
      </header>

      <div className="border-b border-nero/10 bg-cream">
        <div className="container-pb flex items-center gap-3 overflow-x-auto py-3">
          {TABS.map((t) => (
            <Link key={t.href} href={t.href} className="tab-link shrink-0">
              {t.label}
            </Link>
          ))}
        </div>
      </div>

      <main className="container-pb py-8 sm:py-10">
        {!verified ? (
          <Notice tone="warn" className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>Il tuo indirizzo email non Ã¨ ancora verificato. Controlla la casella o richiedi un nuovo link.</span>
            <form action={resendVerificationAction}>
              <input type="hidden" name="back" value="/area" />
              <button type="submit" className="btn-outline btn-sm shrink-0">Invia verifica</button>
            </form>
          </Notice>
        ) : null}
        {member.status !== "attivo" ? (
          <Notice tone="warn" className="mb-6">
            <div className="flex flex-wrap items-center gap-2">
              <Icon name="clock" />
              <span>
                La tua scheda socio Ã¨ <strong>{member.status === "in_attesa" ? "in attesa di approvazione" : member.status}</strong>. Puoi giÃ  completare profilo e certificato; ordini, eventi e tesseramento si attivano dopo l&apos;approvazione della segreteria.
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


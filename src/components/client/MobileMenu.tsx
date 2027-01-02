"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { NavLink } from "@/components/client/NavLink";
import { useSiteSession } from "@/components/client/SiteSession";

// Icona inline: @/components/ui importa @/lib/utils (node:crypto),
// che non può entrare nel bundle client.
function MenuIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-5 w-5"
    >
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

/**
 * Menu mobile del sito: si chiude al cambio di pagina, con Esc
 * e con un tocco fuori dal pannello; il pulsante dichiara
 * aria-expanded e aria-controls.
 */
export function MobileMenu({
  nav,
  facebook,
  instagram,
}: {
  nav: Array<{ href: string; label: string }>;
  facebook?: string;
  instagram?: string;
}) {
  const [open, setOpen] = useState(false);
  const session = useSiteSession();
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    function onPointer(event: MouseEvent | TouchEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative flex h-full items-center lg:hidden">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? "Chiudi menu" : "Apri menu"}
        className="flex h-11 w-11 items-center justify-center rounded-full border border-paper/30 bg-white/10 text-paper backdrop-blur transition-colors hover:bg-white/20"
      >
        <MenuIcon />
      </button>
      {open ? (
        <div
          id={panelId}
          className="absolute right-0 top-full z-50 mt-2 max-h-[min(70dvh,calc(100dvh-6rem))] w-[min(20rem,calc(100vw-2.5rem))] overflow-y-auto overscroll-contain rounded-2xl border border-white/15 bg-nero/95 p-3 text-paper shadow-2xl backdrop-blur-xl"
        >
          <nav className="flex flex-col" aria-label="Navigazione mobile">
            {nav.map((item) => (
              <NavLink
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="flex min-h-[44px] items-center rounded-xl px-3 py-3 text-sm font-bold uppercase tracking-wide text-paper/80 transition-colors hover:bg-white/10 hover:text-paper aria-[current=page]:bg-white/10 aria-[current=page]:text-paper"
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="mt-2 grid grid-cols-2 gap-2 border-t border-white/10 pt-3" aria-label="Segui Pedale Bellariese sui social">
            <a href={facebook || "https://www.facebook.com/groups/245362227733681"} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm border-paper/30 text-paper hover:bg-paper hover:text-nero">Segui Facebook</a>
            <a href={instagram || "https://www.instagram.com/pedalebellariese/"} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm border-paper/30 text-paper hover:bg-paper hover:text-nero">Segui Instagram</a>
          </div>
          <div className="mt-2 grid gap-2 border-t border-white/10 pt-3">
            {session.loggedIn ? (
              <>
                <Link href="/area" onClick={() => setOpen(false)} className="btn-primary btn-sm w-full">
                  Area soci
                </Link>
                {session.isStaff ? (
                  <Link href="/gestione" onClick={() => setOpen(false)} className="btn-outline btn-sm w-full border-paper/30 text-paper hover:bg-paper hover:text-nero">
                    Gestione
                  </Link>
                ) : null}
              </>
            ) : (
              <Link href="/login" onClick={() => setOpen(false)} className="btn-primary btn-sm w-full">
                Accedi all&apos;area soci
              </Link>
            )}
            {!session.loggedIn ? (
              <Link href="/registrati" onClick={() => setOpen(false)} className="btn-outline btn-sm w-full border-paper/30 text-paper hover:bg-paper hover:text-nero">
                Registrati
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

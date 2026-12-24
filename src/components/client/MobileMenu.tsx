"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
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
}: {
  nav: Array<{ href: string; label: string }>;
}) {
  const [open, setOpen] = useState(false);
  const session = useSiteSession();
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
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
    <div ref={rootRef} className="relative lg:hidden">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="menu-mobile"
        aria-label={open ? "Chiudi menu" : "Apri menu"}
        className="flex h-11 w-11 items-center justify-center rounded-full border border-paper/25 bg-white/10 text-paper backdrop-blur"
      >
        <MenuIcon />
      </button>
      {open ? (
        <div
          id="menu-mobile"
          className="glass absolute right-0 top-[52px] w-[280px] rounded-2xl p-3 text-nero"
        >
          <nav className="flex flex-col" aria-label="Navigazione mobile">
            {nav.map((item) => (
              <NavLink
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-3 py-3 text-sm font-bold uppercase tracking-wide text-nero/75 hover:bg-nero/[0.06] hover:text-nero aria-[current=page]:bg-nero/[0.06] aria-[current=page]:text-nero"
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="mt-2 grid gap-2 border-t border-nero/10 pt-3">
            {session.loggedIn ? (
              <>
                <Link href="/area" onClick={() => setOpen(false)} className="btn-primary btn-sm w-full">
                  Area soci
                </Link>
                {session.isStaff ? (
                  <Link href="/gestione" onClick={() => setOpen(false)} className="btn-outline btn-sm w-full">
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
              <Link href="/registrati" onClick={() => setOpen(false)} className="btn-outline btn-sm w-full">
                Registrati
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

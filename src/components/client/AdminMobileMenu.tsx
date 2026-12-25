"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { NavLink } from "@/components/client/NavLink";

function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-5 w-5"
    >
      {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
    </svg>
  );
}

/**
 * Menu del gestionale sui telefoni: un pulsante apre l'elenco delle sezioni in
 * un pannello a tendina, al posto della fila di schede che scorreva in
 * orizzontale sotto l'intestazione. Si chiude con Esc, con un tocco fuori dal
 * pannello, quando si cambia pagina o quando si sceglie una voce.
 * Le icone arrivano già disegnate dal layout server.
 */
export function AdminMobileMenu({
  items,
  footer,
}: {
  items: Array<{ href: string; label: string; icon: ReactNode }>;
  footer?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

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
    <div ref={rootRef} className="relative lg:hidden print:hidden">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? "Chiudi il menu del gestionale" : "Apri il menu del gestionale"}
        className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-nero/20 bg-white/60 text-nero backdrop-blur"
      >
        <MenuIcon open={open} />
      </button>
      {open ? (
        <div id={panelId} className="glass absolute right-0 top-[52px] z-40 max-h-[70vh] w-[260px] overflow-y-auto rounded-2xl p-2">
          <nav aria-label="Sezioni del gestionale" onClick={() => setOpen(false)} className="flex flex-col">
            {items.map((item) => (
              <NavLink
                key={item.href}
                href={item.href}
                exact={item.href === "/gestione"}
                className="menu-item"
              >
                {item.icon}
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
          {footer ? <div className="mt-1 border-t border-nero/10 pt-2">{footer}</div> : null}
        </div>
      ) : null}
    </div>
  );
}

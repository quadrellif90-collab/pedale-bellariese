"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";

function Chevron() {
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
      className="h-4 w-4"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/**
 * Menu a tendina delle azioni di una pagina: al posto di una fila di pulsanti
 * che scorre in orizzontale, un solo pulsante apre l'elenco.
 * Si chiude con Esc, con un tocco fuori dal menu e quando si sceglie una voce;
 * il pulsante dichiara aria-expanded e aria-controls.
 * Le voci arrivano già renderizzate dal server (collegamenti o moduli);
 * qui non si importa @/components/ui, che porta node:crypto nel bundle client.
 */
export function ActionsMenu({
  label = "Altre azioni",
  hint,
  children,
}: {
  label?: string;
  hint?: string;
  children: ReactNode;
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
    <div ref={rootRef} className="actions-menu">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-haspopup="menu"
        className="btn-outline btn-sm"
      >
        {label}
        <Chevron />
      </button>
      {open ? (
        <div id={panelId} role="menu" aria-label={label} className="actions-menu-panel" onClick={() => setOpen(false)}>
          {hint ? <div className="actions-menu-hint">{hint}</div> : null}
          {children}
        </div>
      ) : null}
    </div>
  );
}

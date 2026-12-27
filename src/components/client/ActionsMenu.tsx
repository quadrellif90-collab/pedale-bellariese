"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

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
  const [panelStyle, setPanelStyle] = useState<CSSProperties | undefined>(undefined);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const MARGIN = 12;
    const GAP = 8;
    const MAX_HEIGHT = 340;

    function place() {
      const button = buttonRef.current;
      if (!button) return;
      const rect = button.getBoundingClientRect();
      const viewport = window.visualViewport;
      const vw = viewport?.width ?? window.innerWidth;
      const vh = viewport?.height ?? window.innerHeight;
      const width = Math.min(240, Math.max(160, vw - MARGIN * 2));
      const left = Math.max(MARGIN, Math.min(rect.right - width, vw - width - MARGIN));
      const spaceBelow = vh - rect.bottom - GAP - MARGIN;
      const spaceAbove = rect.top - GAP - MARGIN;
      const natural = panelRef.current?.scrollHeight ?? 240;
      const openUp = spaceBelow < Math.min(natural, MAX_HEIGHT) && spaceAbove > spaceBelow;
      const available = Math.max(120, openUp ? spaceAbove : spaceBelow);
      const height = Math.min(natural, available, MAX_HEIGHT);
      const top = openUp ? Math.max(MARGIN, rect.top - GAP - height) : rect.bottom + GAP;
      setPanelStyle({
        position: "fixed",
        top,
        left,
        width,
        maxHeight: Math.min(available, MAX_HEIGHT),
      });
    }

    place();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(place) : null;
    if (panelRef.current && observer) observer.observe(panelRef.current);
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
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    window.visualViewport?.addEventListener("resize", place);
    window.visualViewport?.addEventListener("scroll", place);
    return () => {
      observer?.disconnect();
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      window.visualViewport?.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("scroll", place);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="actions-menu">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          setPanelStyle(undefined);
          setOpen((value) => !value);
        }}
        aria-expanded={open}
        aria-controls={panelId}
        aria-haspopup="menu"
        className="btn-outline btn-sm"
      >
        {label}
        <Chevron />
      </button>
      {open ? (
        <div
          ref={panelRef}
          id={panelId}
          role="menu"
          aria-label={label}
          className="actions-menu-panel"
          style={panelStyle ?? { visibility: "hidden" }}
          onClick={() => setOpen(false)}
        >
          {hint ? <div className="actions-menu-hint">{hint}</div> : null}
          {children}
        </div>
      ) : null}
    </div>
  );
}

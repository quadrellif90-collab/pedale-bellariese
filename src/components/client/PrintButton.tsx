"use client";

import type { ReactNode } from "react";

/** Pulsante di stampa del browser (la finestra di stampa permette anche il salvataggio in PDF). */
export function PrintButton({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={className}>
      {children}
    </button>
  );
}

"use client";

import { useEffect, useState } from "react";

/**
 * Avviso verde a tutta larghezza dopo una conferma: sparisce dopo tre secondi e
 * riporta il cursore nella ricerca (svuotandola), così si scansiona il socio successivo.
 */
export function CheckinNotice({ message, focusSearch = false }: { message: string; focusSearch?: boolean }) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    setVisible(true);
    if (focusSearch) {
      const input = document.getElementById("checkin-q") as HTMLInputElement | null;
      if (input) {
        input.value = "";
        input.focus();
      }
    }
    const timer = window.setTimeout(() => setVisible(false), 3000);
    return () => window.clearTimeout(timer);
  }, [message, focusSearch]);

  if (!message || !visible) return null;
  return (
    <div role="status" className="mb-5 rounded-2xl border border-verde/60 bg-verde/25 px-4 py-3 text-base font-bold text-nero">
      {message}
    </div>
  );
}

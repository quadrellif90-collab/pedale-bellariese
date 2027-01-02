"use client";

import { useEffect, useState } from "react";

function euro(cents: number): string {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(cents / 100);
}

/** Totale live del form ordine: quantità × prezzo + supplemento variazione se configurato. */
export default function OrderLiveTotal({ formId, variationFeeCents = 0 }: { formId: string; variationFeeCents?: number }) {
  const [total, setTotal] = useState(0);
  const [pieces, setPieces] = useState(0);

  useEffect(() => {
    const form = document.getElementById(formId);
    if (!form) return;
    const update = () => {
      let nextTotal = 0;
      let nextPieces = 0;
      form.querySelectorAll<HTMLInputElement>("input[data-order-qty]").forEach((input) => {
        const qty = Math.max(0, Math.min(99, Number.parseInt(input.value || "0", 10) || 0));
        const price = Number(input.dataset.priceCents || 0);
        const variation = form.querySelector<HTMLInputElement>(`input[name="${input.dataset.variationName || ""}"]`);
        const fee = variation?.value.trim() ? variationFeeCents : 0;
        nextPieces += qty;
        nextTotal += qty * (price + fee);
      });
      setPieces(nextPieces);
      setTotal(nextTotal);
    };
    update();
    form.addEventListener("input", update);
    return () => form.removeEventListener("input", update);
  }, [formId, variationFeeCents]);

  return (
    <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-nero/10 bg-bianco/95 px-4 py-3 shadow-lg backdrop-blur" aria-live="polite">
      <span className="text-sm font-semibold text-nero/70">{pieces} pezzi selezionati</span>
      <span className="font-display text-3xl font-bold">Totale {euro(total)}</span>
      <span className="w-full text-xs text-nero/60">
        {variationFeeCents > 0
          ? `Supplemento variazione incluso: ${euro(variationFeeCents)} per pezzo con variazione.`
          : "Variazioni annotate senza supplemento: nessun +€5 applicato finché la campagna non lo configura."}
      </span>
    </div>
  );
}

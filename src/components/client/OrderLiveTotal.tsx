"use client";

import { useEffect, useState } from "react";

function euro(cents: number): string {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(cents / 100);
}

type DiffLine = { label: string; before: string; after: string };

/**
 * Totale live + differenze rispetto all'ordine esistente.
 * In correzione staff richiede conferma esplicita del diff e, se il nuovo
 * ordine è vuoto, una seconda conferma di azzeramento (il server ricontrolla).
 */
export default function OrderLiveTotal({
  formId,
  variationFeeCents = 0,
  initialPieces = 0,
  initialTotalCents = 0,
  requireDiffConfirmation = false,
}: {
  formId: string;
  variationFeeCents?: number;
  initialPieces?: number;
  initialTotalCents?: number;
  requireDiffConfirmation?: boolean;
}) {
  const [total, setTotal] = useState(initialTotalCents);
  const [pieces, setPieces] = useState(initialPieces);
  const [diff, setDiff] = useState<DiffLine[]>([]);
  const [notesChanged, setNotesChanged] = useState(false);

  useEffect(() => {
    const form = document.getElementById(formId);
    if (!form) return;
    const update = () => {
      let nextTotal = 0;
      let nextPieces = 0;
      const nextDiff: DiffLine[] = [];
      form.querySelectorAll<HTMLInputElement>("input[data-order-qty]").forEach((input) => {
        const qty = Math.max(0, Math.min(99, Number.parseInt(input.value || "0", 10) || 0));
        const initialQty = Math.max(0, Number.parseInt(input.dataset.initialQty || "0", 10) || 0);
        const price = Number(input.dataset.priceCents || 0);
        const variation = form.querySelector<HTMLInputElement>(`input[name="${input.dataset.variationName || ""}"]`);
        const variationValue = variation?.value.trim() || "";
        const initialVariation = input.dataset.initialVariation || "";
        const fee = variationValue ? variationFeeCents : 0;
        nextPieces += qty;
        nextTotal += qty * (price + fee);
        if (requireDiffConfirmation && (qty !== initialQty || variationValue !== initialVariation)) {
          nextDiff.push({
            label: input.dataset.label || "Articolo",
            before: `${initialQty} pz${initialVariation ? ` · ${initialVariation}` : ""}`,
            after: `${qty} pz${variationValue ? ` · ${variationValue}` : ""}`,
          });
        }
      });
      const notes = form.querySelector<HTMLTextAreaElement>("textarea[name='notes']");
      setNotesChanged(Boolean(notes && notes.value !== (notes.dataset.initialValue || "")));
      setDiff(nextDiff);
      setPieces(nextPieces);
      setTotal(nextTotal);
    };
    update();
    form.addEventListener("input", update);
    return () => form.removeEventListener("input", update);
  }, [formId, variationFeeCents, requireDiffConfirmation]);

  const zeroing = requireDiffConfirmation && initialPieces > 0 && pieces === 0;
  const changed = diff.length > 0 || notesChanged || pieces !== initialPieces || total !== initialTotalCents;

  return (
    <div className="sticky bottom-3 z-10 rounded-2xl border border-nero/10 bg-bianco/95 px-4 py-3 shadow-lg backdrop-blur" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm font-semibold text-nero/70">{pieces} pezzi selezionati</span>
        <span className="font-display text-3xl font-bold">Totale {euro(total)}</span>
      </div>
      {requireDiffConfirmation ? (
        <div className="mt-3 rounded-xl bg-cream p-3 text-sm">
          <p className="font-bold">
            Ordine esistente: {initialPieces} pezzi · {euro(initialTotalCents)} → nuovo: {pieces} pezzi · {euro(total)}
          </p>
          {changed ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-nero/75">
              {diff.slice(0, 20).map((line, index) => (
                <li key={`${line.label}-${index}`}><strong>{line.label}:</strong> {line.before} → {line.after}</li>
              ))}
              {diff.length > 20 ? <li>…e altre {diff.length - 20} righe modificate</li> : null}
              {notesChanged ? <li>Note ordine modificate</li> : null}
              {!diff.length && !notesChanged ? <li>Totale/pezzi aggiornati</li> : null}
            </ul>
          ) : (
            <p className="mt-1 text-nero/70">Nessuna differenza rispetto all&apos;ordine esistente.</p>
          )}
          <label className="mt-3 flex items-start gap-2 font-semibold">
            <input type="checkbox" name="confirm_diff" required className="checkbox mt-0.5" />
            Ho controllato le differenze qui sopra e confermo il salvataggio.
          </label>
          {zeroing ? (
            <label className="mt-3 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-3 font-bold text-red-800">
              <input type="checkbox" name="confirm_zero" required className="checkbox mt-0.5" />
              Confermo esplicitamente l&apos;azzeramento di tutte le righe. Il motivo è obbligatorio.
            </label>
          ) : null}
        </div>
      ) : null}
      <span className="mt-2 block text-xs text-nero/60">
        {variationFeeCents > 0
          ? `Supplemento variazione incluso: ${euro(variationFeeCents)} per pezzo con variazione.`
          : "Variazioni annotate senza supplemento: nessun +€5 applicato finché la campagna non lo configura."}
      </span>
    </div>
  );
}

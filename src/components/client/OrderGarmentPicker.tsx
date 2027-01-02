"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import GarmentPopup from "@/components/GarmentPopup";
import {
  clampOrderQuantity,
  filterOrderPickerItems,
  moveOrderPickerLine,
  orderPickerKey,
  orderPickerTotals,
  setOrderPickerLine,
  type OrderPickerItem,
  type OrderPickerLines,
} from "@/lib/order-picker";

function euro(cents: number): string {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(cents / 100);
}

type Draft = { variantId: string; quantity: number; variation: string };

function initialDraft(item: OrderPickerItem, lines: OrderPickerLines): Draft {
  const selected = item.variants.find(
    (variant) => (lines[orderPickerKey(item.campaignItemId, variant.id)]?.quantity || 0) > 0,
  );
  const variant = selected || item.variants[0];
  const line = variant ? lines[orderPickerKey(item.campaignItemId, variant.id)] : undefined;
  return {
    variantId: variant?.id || "",
    quantity: line?.quantity || 1,
    variation: line?.variation || "",
  };
}

export default function OrderGarmentPicker({
  items,
  initialLines = {},
  variationFeeCents = 0,
  compact = false,
  stickySummary = true,
  idPrefix,
}: {
  items: OrderPickerItem[];
  initialLines?: OrderPickerLines;
  variationFeeCents?: number;
  compact?: boolean;
  stickySummary?: boolean;
  idPrefix: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<OrderPickerLines>(() => ({ ...initialLines }));
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [selectedOnly, setSelectedOnly] = useState(false);
  const firstSelected = items.find((item) =>
    item.variants.some((variant) => (initialLines[orderPickerKey(item.campaignItemId, variant.id)]?.quantity || 0) > 0),
  );
  const [openId, setOpenId] = useState<string | null>(firstSelected?.campaignItemId || null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(items.map((item) => [item.campaignItemId, initialDraft(item, initialLines)])),
  );

  const categories = useMemo(
    () => Array.from(new Set(items.map((item) => item.category).filter(Boolean) as string[])).sort((a, b) => a.localeCompare(b, "it")),
    [items],
  );
  const visibleItems = useMemo(
    () => filterOrderPickerItems(items, query, category, selectedOnly, lines),
    [items, query, category, selectedOnly, lines],
  );
  const totals = useMemo(() => orderPickerTotals(items, lines, variationFeeCents), [items, lines, variationFeeCents]);

  useEffect(() => {
    const form = rootRef.current?.closest("form");
    form?.dispatchEvent(new Event("input", { bubbles: true }));
  }, [lines]);

  function draftFor(item: OrderPickerItem): Draft {
    return drafts[item.campaignItemId] || initialDraft(item, lines);
  }

  function updateDraft(item: OrderPickerItem, patch: Partial<Draft>) {
    setDrafts((current) => ({
      ...current,
      [item.campaignItemId]: { ...draftFor(item), ...patch },
    }));
  }

  function chooseDraftVariant(item: OrderPickerItem, variantId: string) {
    const line = lines[orderPickerKey(item.campaignItemId, variantId)];
    updateDraft(item, {
      variantId,
      quantity: line?.quantity || 1,
      variation: line?.variation || "",
    });
  }

  function saveDraft(item: OrderPickerItem) {
    const draft = draftFor(item);
    if (!draft.variantId) return;
    const otherPieces = item.variants.reduce((sum, variant) => {
      if (variant.id === draft.variantId) return sum;
      return sum + (lines[orderPickerKey(item.campaignItemId, variant.id)]?.quantity || 0);
    }, 0);
    const maxForLine = item.maxPerMember ? Math.max(0, item.maxPerMember - otherPieces) : 99;
    setLines((current) =>
      setOrderPickerLine(current, item.campaignItemId, draft.variantId, {
        quantity: clampOrderQuantity(draft.quantity, maxForLine),
        variation: draft.variation,
      }),
    );
  }

  function updateLine(item: OrderPickerItem, variantId: string, patch: Partial<{ quantity: number; variation: string }>) {
    const key = orderPickerKey(item.campaignItemId, variantId);
    const currentLine = lines[key] || { quantity: 0, variation: "" };
    const otherPieces = item.variants.reduce((sum, variant) => {
      if (variant.id === variantId) return sum;
      return sum + (lines[orderPickerKey(item.campaignItemId, variant.id)]?.quantity || 0);
    }, 0);
    const maxForLine = item.maxPerMember ? Math.max(0, item.maxPerMember - otherPieces) : 99;
    setLines((current) =>
      setOrderPickerLine(current, item.campaignItemId, variantId, {
        quantity: clampOrderQuantity(patch.quantity ?? currentLine.quantity, maxForLine),
        variation: patch.variation ?? currentLine.variation,
      }),
    );
  }

  return (
    <div ref={rootRef} className="space-y-4">
      {/* Campi reali del form: restano sempre presenti anche se ricerca/filtri nascondono una scheda. */}
      <div hidden aria-hidden="true">
        {items.flatMap((item) =>
          item.variants.map((variant) => {
            const key = orderPickerKey(item.campaignItemId, variant.id);
            const line = lines[key];
            const initial = initialLines[key];
            return (
              <span key={key}>
                <input
                  type="hidden"
                  name={`qty_${item.campaignItemId}_${variant.id}`}
                  value={line?.quantity || 0}
                  data-order-qty="1"
                  data-price-cents={variant.priceCents}
                  data-variation-name={`variation_${item.campaignItemId}_${variant.id}`}
                  data-initial-qty={initial?.quantity || 0}
                  data-initial-variation={initial?.variation || ""}
                  data-label={`${item.name} · ${variant.label}`}
                  readOnly
                />
                <input
                  type="hidden"
                  name={`variation_${item.campaignItemId}_${variant.id}`}
                  value={line?.variation || ""}
                  readOnly
                />
              </span>
            );
          }),
        )}
      </div>

      <div className={`${stickySummary ? "sticky top-3 z-20" : ""} rounded-2xl border border-nero/10 bg-bianco/95 p-3 shadow-sm backdrop-blur`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold">
            {totals.pieces} pezzi · {totals.selectedGarments} capi · {euro(totals.totalCents)}
          </p>
          <p className="text-xs font-semibold text-nero/60">
            {visibleItems.length} di {items.length} capi · apri un capo alla volta
          </p>
        </div>
        <div className={`mt-3 grid gap-2 ${compact ? "" : "sm:grid-cols-[1fr_190px_auto]"}`}>
          <label className="sr-only" htmlFor={`${idPrefix}-search`}>Cerca capo o taglia</label>
          <input
            id={`${idPrefix}-search`}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cerca capo, categoria o taglia…"
            className="input w-full"
          />
          <label className="sr-only" htmlFor={`${idPrefix}-category`}>Categoria</label>
          <select
            id={`${idPrefix}-category`}
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className="select w-full"
          >
            <option value="">Tutte le categorie</option>
            {categories.map((entry) => <option key={entry} value={entry}>{entry}</option>)}
          </select>
          <label className="flex min-h-11 items-center gap-2 rounded-xl border border-nero/10 px-3 text-sm font-semibold">
            <input
              type="checkbox"
              checked={selectedOnly}
              onChange={(event) => setSelectedOnly(event.target.checked)}
              className="checkbox"
            />
            Solo selezionati
          </label>
        </div>
      </div>

      {visibleItems.length ? (
        <div className={`grid items-start gap-3 ${compact ? "grid-cols-1" : "sm:grid-cols-2 xl:grid-cols-3"}`}>
          {visibleItems.map((item) => {
            const selected = item.variants
              .map((variant) => ({ variant, line: lines[orderPickerKey(item.campaignItemId, variant.id)] }))
              .filter((entry) => (entry.line?.quantity || 0) > 0);
            const selectedPieces = selected.reduce((sum, entry) => sum + (entry.line?.quantity || 0), 0);
            const open = openId === item.campaignItemId;
            const draft = draftFor(item);
            const draftVariant = item.variants.find((variant) => variant.id === draft.variantId);
            const draftExisting = draft.variantId ? lines[orderPickerKey(item.campaignItemId, draft.variantId)] : undefined;
            const panelId = `${idPrefix}-panel-${item.campaignItemId}`;
            return (
              <article
                key={item.campaignItemId}
                className={`overflow-hidden rounded-2xl border bg-bianco shadow-sm ${selectedPieces ? "border-cyano/60 ring-1 ring-cyano/30" : "border-nero/10"}`}
              >
                <GarmentPopup
                  name={item.name}
                  category={item.category}
                  description={item.description}
                  imageUrl={item.imageUrl}
                  priceLabel={euro(item.priceCents)}
                  variants={item.variants.map((variant) => ({
                    id: variant.id,
                    label: variant.label,
                    priceLabel: euro(variant.priceCents),
                  }))}
                  triggerClassName={compact ? "h-36 w-full" : "h-44 w-full"}
                  maxPerMember={item.maxPerMember}
                />
                <div className="p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-nero/55">{item.category || "Abbigliamento"}</p>
                      <h3 className="mt-0.5 font-display text-xl font-bold uppercase leading-tight">{item.name}</h3>
                    </div>
                    <p className="shrink-0 font-display text-xl font-bold">{euro(item.priceCents)}</p>
                  </div>

                  {selected.length ? (
                    <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={`Selezioni ${item.name}`}>
                      {selected.map(({ variant, line }) => (
                        <li key={variant.id} className="rounded-full bg-cyano/10 px-2.5 py-1 text-xs font-bold text-nero">
                          {line?.quantity} × {variant.label}{line?.variation ? ` · ${line.variation}` : ""}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-nero/55">
                      {item.variants.length ? `${item.variants.length} taglie/varianti disponibili` : "Varianti in definizione"}
                      {item.maxPerMember ? ` · massimo ${item.maxPerMember} pz` : ""}
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={!item.variants.length}
                    aria-expanded={open}
                    aria-controls={panelId}
                    onClick={() => setOpenId(open ? null : item.campaignItemId)}
                    className={`${selectedPieces ? "btn-outline" : "btn-primary"} btn-sm mt-3 w-full disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    {open ? "Chiudi selezione" : selectedPieces ? `Modifica selezione (${selectedPieces} pz)` : "Scegli taglia e quantità"}
                    <span aria-hidden="true">{open ? "↑" : "↓"}</span>
                  </button>

                  {open ? (
                    <div id={panelId} className="mt-3 space-y-3 border-t border-nero/10 pt-3">
                      <div>
                        <label className="label" htmlFor={`${idPrefix}-variant-${item.campaignItemId}`}>Taglia / variante</label>
                        <select
                          id={`${idPrefix}-variant-${item.campaignItemId}`}
                          value={draft.variantId}
                          onChange={(event) => chooseDraftVariant(item, event.target.value)}
                          className="select w-full"
                        >
                          {item.variants.map((variant) => (
                            <option key={variant.id} value={variant.id}>
                              {variant.label} · {euro(variant.priceCents)}{variant.sku ? ` · ${variant.sku}` : ""}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
                        <div>
                          <label className="label" htmlFor={`${idPrefix}-qty-${item.campaignItemId}`}>Quantità</label>
                          <div className="flex overflow-hidden rounded-xl border border-nero/15">
                            <button
                              type="button"
                              aria-label={`Diminuisci quantità ${item.name}`}
                              onClick={() => updateDraft(item, { quantity: clampOrderQuantity(draft.quantity - 1) })}
                              className="min-h-11 w-11 bg-paper text-xl font-bold"
                            >−</button>
                            <input
                              id={`${idPrefix}-qty-${item.campaignItemId}`}
                              type="number"
                              min={0}
                              max={item.maxPerMember || 99}
                              value={draft.quantity}
                              onChange={(event) => updateDraft(item, { quantity: clampOrderQuantity(event.target.value, item.maxPerMember || 99) })}
                              className="min-h-11 w-full min-w-0 border-x border-nero/10 text-center font-bold outline-none"
                            />
                            <button
                              type="button"
                              aria-label={`Aumenta quantità ${item.name}`}
                              onClick={() => updateDraft(item, { quantity: clampOrderQuantity(draft.quantity + 1, item.maxPerMember || 99) })}
                              className="min-h-11 w-11 bg-paper text-xl font-bold"
                            >+</button>
                          </div>
                        </div>
                        <p className="pb-2 text-right text-sm font-bold">
                          {euro((draftVariant?.priceCents || 0) * draft.quantity + (draft.variation.trim() ? variationFeeCents * draft.quantity : 0))}
                        </p>
                      </div>

                      <div>
                        <label className="label" htmlFor={`${idPrefix}-variation-${item.campaignItemId}`}>
                          Variazione{variationFeeCents ? ` (+${euro(variationFeeCents)}/pz)` : ""}
                        </label>
                        <input
                          id={`${idPrefix}-variation-${item.campaignItemId}`}
                          value={draft.variation}
                          onChange={(event) => updateDraft(item, { variation: event.target.value })}
                          placeholder="Es. +2 cm manica"
                          className="input w-full"
                        />
                      </div>

                      <button type="button" onClick={() => saveDraft(item)} className="btn-primary btn-sm w-full">
                        {draftExisting ? "Aggiorna riga" : "Aggiungi all'ordine"}
                      </button>

                      {selected.length ? (
                        <div className="space-y-2 rounded-xl bg-paper/70 p-2">
                          <p className="px-1 text-xs font-bold uppercase tracking-[0.08em] text-nero/60">Righe selezionate</p>
                          {selected.map(({ variant, line }) => (
                            <div key={variant.id} className="grid gap-2 rounded-xl border border-nero/10 bg-bianco p-2">
                              <div className="grid grid-cols-[1fr_76px_auto] items-end gap-2">
                                <label className="text-xs font-bold uppercase tracking-[0.06em] text-nero/60">
                                  Taglia
                                  <select
                                    aria-label={`Cambia taglia ${item.name} ${variant.label}`}
                                    value={variant.id}
                                    onChange={(event) =>
                                      setLines((current) => moveOrderPickerLine(current, item.campaignItemId, variant.id, event.target.value))
                                    }
                                    className="select mt-1 w-full"
                                  >
                                    {item.variants.map((option) => (
                                      <option key={option.id} value={option.id}>{option.label}</option>
                                    ))}
                                  </select>
                                </label>
                                <label className="text-xs font-bold uppercase tracking-[0.06em] text-nero/60">
                                  Qtà
                                  <input
                                    aria-label={`Quantità ${item.name} ${variant.label}`}
                                    type="number"
                                    min={0}
                                    max={item.maxPerMember || 99}
                                    value={line?.quantity || 0}
                                    onChange={(event) => updateLine(item, variant.id, { quantity: clampOrderQuantity(event.target.value, item.maxPerMember || 99) })}
                                    className="input mt-1 w-full text-center"
                                  />
                                </label>
                                <button
                                  type="button"
                                  aria-label={`Rimuovi ${item.name} ${variant.label}`}
                                  onClick={() => updateLine(item, variant.id, { quantity: 0 })}
                                  className="btn-outline btn-sm min-h-11 px-2"
                                >
                                  Rimuovi
                                </button>
                              </div>
                              <label className="text-xs font-bold uppercase tracking-[0.06em] text-nero/60">
                                Variazione
                                <input
                                  aria-label={`Variazione ${item.name} ${variant.label}`}
                                  value={line?.variation || ""}
                                  onChange={(event) => updateLine(item, variant.id, { variation: event.target.value })}
                                  placeholder="Nessuna variazione"
                                  className="input mt-1 w-full"
                                />
                              </label>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-nero/20 p-5 text-center text-sm text-nero/65">
          Nessun capo corrisponde a ricerca e filtri. Le selezioni già fatte restano salvate nel riepilogo.
        </p>
      )}
    </div>
  );
}

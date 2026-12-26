"use client";

import { useState } from "react";
import {
  EVENT_FIELD_LABEL_MAX,
  EVENT_FIELD_TYPES,
  EVENT_FIELD_TYPE_LABELS,
  fieldIdFromLabel,
  type EventCustomField,
  type EventFieldType,
} from "@/lib/event-custom-fields";

type EditorRow = {
  id: string;
  label: string;
  type: EventFieldType;
  required: boolean;
  order: number;
  optionsText: string;
};

function toRows(fields: EventCustomField[]): EditorRow[] {
  return (fields || []).map((f) => ({
    id: f.id,
    label: f.label,
    type: f.type,
    required: f.required,
    order: f.order,
    optionsText: f.options.join(", "),
  }));
}

/**
 * Editor dei campi personalizzati dell'iscrizione evento (Gestione → scheda evento):
 * etichetta, tipo (testo breve, testo lungo, sì/no, scelta singola), obbligatorietà,
 * ordine e opzioni. Lo schema viaggia al salvataggio nel campo nascosto JSON.
 */
export function EventCustomFieldsEditor({
  initial,
  title = "Campi personalizzati dell'iscrizione",
  hint = "Testo breve, testo lungo, sì/no o scelta singola: chi si iscrive dall'area soci li compila e le risposte compaiono nell'elenco iscritti e nell'export.",
  emptyText = "Nessun campo personalizzato: l'iscrizione chiede solo la conferma.",
}: {
  initial: EventCustomField[];
  title?: string;
  hint?: string;
  emptyText?: string;
}) {
  const [rows, setRows] = useState<EditorRow[]>(() => toRows(initial));

  function update(index: number, patch: Partial<EditorRow>) {
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function addRow() {
    setRows((prev) => {
      const id = fieldIdFromLabel("campo", prev.map((r) => r.id));
      const maxOrder = prev.reduce((max, r) => Math.max(max, Number(r.order) || 0), 0);
      return [...prev, { id, label: "", type: "text", required: false, order: maxOrder + 1, optionsText: "" }];
    });
  }

  function removeRow(index: number) {
    setRows((prev) => prev.filter((_, i) => i !== index));
  }

  const payload = rows.map((row) => ({
    id: row.id,
    label: row.label,
    type: row.type,
    required: row.required,
    order: Number(row.order) || 0,
    options: row.type === "select" ? row.optionsText : "",
  }));

  return (
    <div className="rounded-xl border border-nero/10 bg-paper/60 p-4 sm:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="label mb-0">{title}</div>
          <p className="hint mt-1">{hint}</p>
        </div>
        <button type="button" onClick={addRow} className="btn-outline btn-sm">
          Aggiungi campo
        </button>
      </div>

      {rows.length ? (
        <div className="mt-4 space-y-3">
          {rows.map((row, index) => (
            <div key={row.id} className="rounded-lg border border-nero/10 bg-bianco/70 p-3">
              <div className="grid gap-3 sm:grid-cols-[1fr_150px_90px_auto] sm:items-end">
                <div>
                  <label htmlFor={`cf-label-${index}`} className="label">Etichetta</label>
                  <input
                    id={`cf-label-${index}`}
                    className="input"
                    value={row.label}
                    maxLength={EVENT_FIELD_LABEL_MAX}
                    placeholder="Es. Taglia maglia"
                    onChange={(e) => update(index, { label: e.target.value })}
                  />
                </div>
                <div>
                  <label htmlFor={`cf-type-${index}`} className="label">Tipo</label>
                  <select
                    id={`cf-type-${index}`}
                    className="select"
                    value={row.type}
                    onChange={(e) => update(index, { type: e.target.value as EventFieldType })}
                  >
                    {EVENT_FIELD_TYPES.map((type) => (
                      <option key={type} value={type}>{EVENT_FIELD_TYPE_LABELS[type]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor={`cf-order-${index}`} className="label">Ordine</label>
                  <input
                    id={`cf-order-${index}`}
                    className="input"
                    type="number"
                    value={row.order}
                    onChange={(e) => update(index, { order: Number(e.target.value) || 0 })}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:pb-1">
                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <input
                      type="checkbox"
                      className="checkbox"
                      checked={row.required}
                      onChange={(e) => update(index, { required: e.target.checked })}
                    />{" "}
                    Obbligatorio
                  </label>
                  <button type="button" onClick={() => removeRow(index)} className="btn-ghost btn-sm text-cyano-dark">
                    Rimuovi
                  </button>
                </div>
              </div>
              {row.type === "select" ? (
                <div className="mt-3">
                  <label htmlFor={`cf-options-${index}`} className="label">Opzioni (separate da virgola)</label>
                  <input
                    id={`cf-options-${index}`}
                    className="input"
                    value={row.optionsText}
                    placeholder="Es. S, M, L, XL"
                    onChange={(e) => update(index, { optionsText: e.target.value })}
                  />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-xs text-nero/65">{emptyText}</p>
      )}

      <input type="hidden" name="custom_fields_json" value={JSON.stringify(payload)} />
    </div>
  );
}

"use client";

import { useRef, useState } from "react";
import {
  GUARDIANS_MAX,
  GUARDIAN_EMAIL_MAX,
  GUARDIAN_FISCAL_CODE_MAX,
  GUARDIAN_NAME_MAX,
  GUARDIAN_PHONE_MAX,
  GUARDIAN_RELATION_MAX,
  normalizeGuardians,
  type Guardian,
} from "@/lib/guardians";

type EditorRow = Guardian & { rowKey: string };

function initialRows(initial: unknown, minRows: number): EditorRow[] {
  const rows: EditorRow[] = normalizeGuardians(initial).map((guardian, index) => ({
    ...guardian,
    rowKey: `init-${index}`,
  }));
  const minimum = Math.max(0, Math.min(GUARDIANS_MAX, Math.trunc(Number(minRows) || 0)));
  while (rows.length < minimum) {
    rows.push({
      rowKey: `init-${rows.length}`,
      id: "",
      name: "",
      relation: "",
      phone: "",
      email: "",
      fiscalCode: "",
      primary: rows.length === 0,
    });
  }
  return rows;
}

/**
 * Elenco dei tutori di un socio minorenne (nome, relazione, contatti e tutore
 * principale): aggiunta, modifica e rimozione lato client; i valori vengono
 * serializzati nel campo nascosto `guardians_json` e validati dal server.
 */
export function GuardiansEditor({
  initial,
  disabled = false,
  required = false,
  minRows = 0,
  name = "guardians_json",
  idPrefix,
}: {
  initial?: unknown;
  disabled?: boolean;
  required?: boolean;
  minRows?: number;
  name?: string;
  idPrefix: string;
}) {
  const counterRef = useRef(0);
  const [rows, setRows] = useState<EditorRow[]>(() => initialRows(initial, minRows));
  const minimum = Math.max(0, Math.min(GUARDIANS_MAX, Math.trunc(Number(minRows) || 0)));
  const payload = JSON.stringify(
    rows.map((row) => ({
      id: row.id,
      name: row.name,
      relation: row.relation,
      phone: row.phone,
      email: row.email,
      fiscalCode: row.fiscalCode,
      primary: row.primary,
    })),
  );

  function updateRow(index: number, field: "name" | "relation" | "phone" | "email" | "fiscalCode", value: string) {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== index) return row;
        if (field === "name") return { ...row, name: value };
        if (field === "relation") return { ...row, relation: value };
        if (field === "phone") return { ...row, phone: value };
        if (field === "email") return { ...row, email: value };
        return { ...row, fiscalCode: value };
      }),
    );
  }

  function makePrimary(index: number) {
    setRows((prev) => prev.map((row, i) => ({ ...row, primary: i === index })));
  }

  function addRow() {
    if (rows.length >= GUARDIANS_MAX) return;
    const rowKey = `new-${++counterRef.current}`;
    setRows((prev) => [
      ...prev,
      {
        rowKey,
        id: "",
        name: "",
        relation: "",
        phone: "",
        email: "",
        fiscalCode: "",
        primary: prev.length === 0,
      },
    ]);
  }

  function removeRow(index: number) {
    setRows((prev) => {
      const next = prev.filter((_, i) => i !== index);
      if (!next.length) return next;
      if (next.some((row) => row.primary)) return next;
      return next.map((row, i) => ({ ...row, primary: i === 0 }));
    });
  }

  return (
    <div className="space-y-3">
      <input type="hidden" name={name} value={payload} />
      {rows.length === 0 ? <p className="text-sm text-nero/65">Nessun tutore registrato.</p> : null}
      {rows.map((row, index) => {
        const fieldId = (field: string) => `${idPrefix}-${index}-${field}`;
        const primaryEmailRequired = required && row.primary;
        return (
          <div key={row.rowKey} className="rounded-xl border border-nero/10 bg-white/60 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.08em] text-nero/70">
                <input
                  type="radio"
                  name={`${idPrefix}-primary`}
                  checked={row.primary}
                  disabled={disabled}
                  onChange={() => makePrimary(index)}
                />
                Tutore principale
              </label>
              {!disabled && rows.length > minimum ? (
                <button
                  type="button"
                  onClick={() => removeRow(index)}
                  className="btn-ghost btn-sm"
                  aria-label={`Rimuovi tutore ${index + 1}`}
                >
                  Rimuovi
                </button>
              ) : null}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor={fieldId("name")}>
                  Nome e cognome{required ? " *" : ""}
                </label>
                <input
                  id={fieldId("name")}
                  value={row.name}
                  onChange={(event) => updateRow(index, "name", event.target.value)}
                  disabled={disabled}
                  required={required}
                  maxLength={GUARDIAN_NAME_MAX}
                  autoComplete="off"
                  className="input"
                />
              </div>
              <div>
                <label className="label" htmlFor={fieldId("relation")}>
                  Relazione
                </label>
                <input
                  id={fieldId("relation")}
                  value={row.relation}
                  onChange={(event) => updateRow(index, "relation", event.target.value)}
                  disabled={disabled}
                  maxLength={GUARDIAN_RELATION_MAX}
                  placeholder="Es. Madre, padre, tutore legale"
                  className="input"
                />
              </div>
              <div>
                <label className="label" htmlFor={fieldId("email")}>
                  Email{primaryEmailRequired ? " *" : ""}
                </label>
                <input
                  id={fieldId("email")}
                  type="email"
                  value={row.email}
                  onChange={(event) => updateRow(index, "email", event.target.value)}
                  disabled={disabled}
                  required={primaryEmailRequired}
                  maxLength={GUARDIAN_EMAIL_MAX}
                  autoComplete="off"
                  className="input"
                />
              </div>
              <div>
                <label className="label" htmlFor={fieldId("phone")}>
                  Telefono
                </label>
                <input
                  id={fieldId("phone")}
                  type="tel"
                  value={row.phone}
                  onChange={(event) => updateRow(index, "phone", event.target.value)}
                  disabled={disabled}
                  maxLength={GUARDIAN_PHONE_MAX}
                  autoComplete="off"
                  className="input"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="label" htmlFor={fieldId("fiscalCode")}>
                  Codice fiscale
                </label>
                <input
                  id={fieldId("fiscalCode")}
                  value={row.fiscalCode}
                  onChange={(event) => updateRow(index, "fiscalCode", event.target.value.toUpperCase())}
                  disabled={disabled}
                  maxLength={GUARDIAN_FISCAL_CODE_MAX}
                  autoComplete="off"
                  className="input uppercase"
                />
              </div>
            </div>
          </div>
        );
      })}
      {!disabled ? (
        <div className="flex flex-wrap items-center gap-3">
          {rows.length < GUARDIANS_MAX ? (
            <button type="button" onClick={addRow} className="btn-outline btn-sm">
              Aggiungi tutore
            </button>
          ) : (
            <span className="text-xs text-nero/60">Numero massimo di {GUARDIANS_MAX} tutori raggiunto.</span>
          )}
          <span className="text-xs text-nero/60">
            Ogni tutore richiede nome e almeno un contatto tra email e telefono; per i minorenni serve l&apos;email del
            tutore principale.
          </span>
        </div>
      ) : null}
    </div>
  );
}

"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { importExpensesAction, previewExpenseImportAction } from "@/app/actions";
import { expenseCategoryLabel } from "@/lib/expenses";
import type { ExpenseImportPreview } from "@/lib/expense-import";

function formatEuro(cents: number): string {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format((Number(cents) || 0) / 100);
}

function formatDay(value: string): string {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : String(value || "—");
}

function issueLabel(issue: { row: number; message: string }): string {
  return issue.row > 1 ? `Riga ${issue.row}: ${issue.message}` : issue.message;
}

/**
 * Importazione spese da CSV/XLSX: invia il file all'anteprima lato server,
 * mostra righe valide, avvisi, scarti e possibili duplicati, poi conferma la
 * creazione delle spese.
 */
export function ExpenseImportForm() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ExpenseImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    setFile(event.target.files?.[0] || null);
    setPreview(null);
    setError("");
  }

  async function onPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setError("Scegli un file CSV o XLSX da importare.");
      return;
    }
    setBusy(true);
    setError("");
    setPreview(null);
    try {
      const fd = new FormData();
      fd.set("file", file, file.name);
      const result = await previewExpenseImportAction(fd);
      if (!result || result.ok !== true) throw new Error(result?.error || "Anteprima non riuscita.");
      setPreview(result);
    } catch (e: any) {
      setError(e?.message || "Anteprima non riuscita.");
    } finally {
      setBusy(false);
    }
  }

  const rowsJson = preview
    ? JSON.stringify(
        preview.rows.map((row) => ({
          date: row.date,
          category: row.category,
          description: row.description,
          supplier: row.supplier,
          amountCents: row.amountCents,
          method: row.method,
          documentNumber: row.documentNumber,
        })),
      )
    : "";

  return (
    <div>
      <form onSubmit={onPreview} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <label htmlFor="exp-import-file" className="label">File spese (CSV o XLSX)</label>
          <input
            id="exp-import-file"
            name="file"
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="input py-2"
            onChange={onFileChange}
            disabled={busy}
          />
          <p className="hint">
            Colonne riconosciute: Data, Categoria, Descrizione, Fornitore, Importo, Metodo, Documento (anche con
            intestazioni simili come Causale o Metodo pagamento). Massimo 1000 righe e 15 MB.
          </p>
        </div>
        <div className="flex items-end">
          <button type="submit" className="btn-primary" disabled={busy || !file}>
            {busy ? "Analisi in corso…" : "Anteprima importazione"}
          </button>
        </div>
      </form>

      {error ? (
        <div role="alert" className="notice notice-error mt-4 text-sm">
          {error}
        </div>
      ) : null}

      {preview && preview.ok ? (
        <div className="mt-5 space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-nero/10 bg-paper/60 px-3 py-2.5">
              <div className="font-display text-2xl font-bold leading-none">{preview.validRows}</div>
              <div className="mt-1 text-[11px] font-bold uppercase tracking-[0.1em] text-nero/65">Righe valide</div>
            </div>
            <div className="rounded-xl border border-nero/10 bg-paper/60 px-3 py-2.5">
              <div className="font-display text-2xl font-bold leading-none">{preview.warnings.length}</div>
              <div className="mt-1 text-[11px] font-bold uppercase tracking-[0.1em] text-nero/65">
                Avvisi{preview.duplicateRows ? ` · ${preview.duplicateRows} duplicati` : ""}
              </div>
            </div>
            <div className="rounded-xl border border-nero/10 bg-paper/60 px-3 py-2.5">
              <div className="font-display text-2xl font-bold leading-none">{preview.discardedRows}</div>
              <div className="mt-1 text-[11px] font-bold uppercase tracking-[0.1em] text-nero/65">Scarti</div>
            </div>
          </div>

          {preview.warnings.length ? (
            <details className="rounded-xl border border-amber-600/25 bg-amber-500/10 px-4 py-3" open={preview.duplicateRows > 0}>
              <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-amber-900">
                Avvisi ({preview.warnings.length})
              </summary>
              <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-xs text-amber-900">
                {preview.warnings.slice(0, 100).map((issue, index) => (
                  <li key={`${issue.row}-${index}`}>{issueLabel(issue)}</li>
                ))}
              </ul>
              {preview.warnings.length > 100 ? (
                <p className="mt-2 text-xs text-amber-900">Mostrati i primi 100 avvisi su {preview.warnings.length}.</p>
              ) : null}
            </details>
          ) : null}

          {preview.discarded.length ? (
            <div className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3">
              <div className="text-xs font-bold uppercase tracking-[0.08em] text-danger">
                Scartate ({preview.discarded.length})
              </div>
              <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-xs text-danger">
                {preview.discarded.slice(0, 100).map((issue, index) => (
                  <li key={`${issue.row}-${index}`}>{issueLabel(issue)}</li>
                ))}
              </ul>
              {preview.discarded.length > 100 ? (
                <p className="mt-2 text-xs text-danger">Mostrate le prime 100 righe scartate su {preview.discarded.length}.</p>
              ) : null}
            </div>
          ) : null}

          {preview.rows.length ? (
            <div>
              <div className="eyebrow mb-2">Righe da importare</div>
              <div className="table-wrap">
                <table className="table-pb min-w-[780px]">
                  <thead>
                    <tr>
                      <th>Riga</th>
                      <th>Data</th>
                      <th>Categoria</th>
                      <th>Descrizione</th>
                      <th>Fornitore</th>
                      <th>Metodo</th>
                      <th>Documento</th>
                      <th>Importo</th>
                      <th>Esito</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.slice(0, 50).map((row) => (
                      <tr key={`${row.row}-${row.date}-${row.amountCents}`}>
                        <td className="text-xs text-nero/65">{row.row}</td>
                        <td className="whitespace-nowrap text-xs">{formatDay(row.date)}</td>
                        <td>
                          <span className="badge tone-neutral">{expenseCategoryLabel(row.category)}</span>
                        </td>
                        <td className="min-w-[160px] font-semibold">{row.description}</td>
                        <td className="text-xs">{row.supplier || "—"}</td>
                        <td className="text-xs capitalize">{row.method}</td>
                        <td className="text-xs">{row.documentNumber || "—"}</td>
                        <td className="whitespace-nowrap text-xs font-semibold">{formatEuro(row.amountCents)}</td>
                        <td>
                          {row.duplicate ? (
                            <span className="badge tone-warn">Possibile duplicato</span>
                          ) : row.warnings.length ? (
                            <span className="badge tone-warn">Avviso</span>
                          ) : (
                            <span className="badge tone-ok">OK</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.rows.length > 50 ? (
                <p className="mt-2 text-xs text-nero/65">
                  Mostrate le prime 50 righe su {preview.rows.length}: la conferma importa tutte le righe valide.
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-nero/65">Nessuna riga valida da importare.</p>
          )}

          <form action={importExpensesAction} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="rows_json" value={rowsJson} />
            <input type="hidden" name="file_name" value={preview.fileName} />
            <button type="submit" className="btn-primary" disabled={!preview.validRows}>
              Conferma importazione ({preview.validRows})
            </button>
            <span className="text-xs text-nero/65">
              Crea {preview.validRows} {preview.validRows === 1 ? "spesa" : "spese"} in elenco
              {preview.duplicateRows ? `, di cui ${preview.duplicateRows} possibili duplicati` : ""}.
            </span>
          </form>
        </div>
      ) : null}
    </div>
  );
}

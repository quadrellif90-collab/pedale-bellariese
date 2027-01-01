"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { importSuppliersAction, previewSupplierImportAction } from "@/app/actions";
import type { SupplierImportPreview } from "@/lib/supplier-import";

function issueLabel(issue: { row: number; message: string }): string {
  return issue.row > 1 ? `Riga ${issue.row}: ${issue.message}` : issue.message;
}

/**
 * Importazione anagrafica fornitori da CSV/XLSX: invia il file all'anteprima
 * lato server, mostra righe valide, avvisi, scarti e possibili duplicati, poi
 * conferma la creazione dei fornitori.
 */
export function SupplierImportForm() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<SupplierImportPreview | null>(null);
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
      const result = await previewSupplierImportAction(fd);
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
          name: row.name,
          contactName: row.contactName,
          email: row.email,
          phone: row.phone,
          taxId: row.taxId,
          iban: row.iban,
          notes: row.notes,
          active: row.active,
        })),
      )
    : "";

  return (
    <div>
      <form onSubmit={onPreview} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <label htmlFor="sup-import-file" className="label">File fornitori (CSV o XLSX)</label>
          <input
            id="sup-import-file"
            name="file"
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="input py-2"
            onChange={onFileChange}
            disabled={busy}
          />
          <p className="hint">
            Colonne riconosciute: Ragione sociale, Referente, Email, Telefono, P.IVA/CF, IBAN, Note, Attivo (anche con
            intestazioni simili come Partita IVA o Nome fornitore). Massimo 1000 righe e 15 MB.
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
              <div className="eyebrow mb-2">Fornitori da importare</div>
              <div className="table-wrap">
                <table className="table-pb min-w-[980px]">
                  <thead>
                    <tr>
                      <th>Riga</th>
                      <th>Ragione sociale</th>
                      <th>Referente</th>
                      <th>Email</th>
                      <th>Telefono</th>
                      <th>P.IVA/CF</th>
                      <th>IBAN</th>
                      <th>Note</th>
                      <th>Attivo</th>
                      <th>Esito</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.slice(0, 50).map((row) => (
                      <tr key={`${row.row}-${row.name}`}>
                        <td className="text-xs text-nero/65">{row.row}</td>
                        <td className="min-w-[150px] font-semibold">{row.name}</td>
                        <td className="text-xs">{row.contactName || "—"}</td>
                        <td className="text-xs break-all">{row.email || "—"}</td>
                        <td className="text-xs">{row.phone || "—"}</td>
                        <td className="text-xs">{row.taxId || "—"}</td>
                        <td className="text-xs break-all">{row.iban || "—"}</td>
                        <td className="text-xs">{row.notes || "—"}</td>
                        <td>
                          <span className={`badge ${row.active ? "tone-ok" : "tone-neutral"}`}>
                            {row.active ? "Attivo" : "Non attivo"}
                          </span>
                        </td>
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

          <form action={importSuppliersAction} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="rows_json" value={rowsJson} />
            <input type="hidden" name="file_name" value={preview.fileName} />
            <button type="submit" className="btn-primary" disabled={!preview.validRows}>
              Conferma importazione ({preview.validRows})
            </button>
            <span className="text-xs text-nero/65">
              Crea {preview.validRows} {preview.validRows === 1 ? "fornitore" : "fornitori"} in anagrafica
              {preview.duplicateRows ? `, di cui ${preview.duplicateRows} possibili duplicati` : ""}.
            </span>
          </form>
        </div>
      ) : null}
    </div>
  );
}

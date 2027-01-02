"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  BACKUP_MAX_RESTORE_BYTES,
  parseBackupNdjson,
  unzipBackupZip,
  validateBackupManifest,
  type BackupManifest,
  type ParsedBackupNdjson,
} from "@/lib/backup";

type PreviewState = {
  manifest: BackupManifest;
  parsed: ParsedBackupNdjson | null;
  fileEntries: number;
  tables: Array<{ table: string; count: number }>;
};

type RestoreResponse = {
  ok?: boolean;
  error?: string;
  data?: { documents: number; collections: number; skippedTables: string[]; skippedRows: number; deletedDocuments?: number } | null;
  files?: { uploaded: number; skipped: number; failed: number } | null;
  warnings?: string[];
};

function formatBytes(bytes: number): string {
  const value = Number(bytes || 0);
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  if (value >= 1024) return `${Math.round(value / 1024)} kB`;
  return `${value} B`;
}

function formatDate(value: string): string {
  const date = new Date(String(value || ""));
  if (Number.isNaN(date.getTime())) return String(value || "—");
  return date.toLocaleString("it-IT", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/**
 * Procedura guidata di ripristino da un backup ZIP: legge il file nel browser
 * (manifest e conteggi, senza caricarlo), mostra cosa contiene e cosa non è
 * incluso, poi invia i dati a /api/backup/ripristino solo dopo la conferma.
 */
export function BackupRestoreWizard() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [reading, setReading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [restoreData, setRestoreData] = useState(true);
  const [restoreFiles, setRestoreFiles] = useState(true);
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<RestoreResponse | null>(null);

  async function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] || null;
    setError("");
    setMessage("");
    setResult(null);
    setPreview(null);
    setFile(null);
    setConfirm("");
    if (!selected) return;
    if (selected.size > BACKUP_MAX_RESTORE_BYTES) {
      setError("Backup troppo grande (massimo 120 MB).");
      event.target.value = "";
      return;
    }
    setReading(true);
    try {
      const bytes = new Uint8Array(await selected.arrayBuffer());
      const entries = unzipBackupZip(bytes);
      const manifestBytes = entries["manifest.json"];
      if (!manifestBytes) throw new Error("manifest.json mancante: non è un backup di questo gestionale.");
      const decoder = new TextDecoder();
      const manifest = validateBackupManifest(decoder.decode(manifestBytes));
      if (!manifest) throw new Error("manifest.json non valido o versione del backup non supportata.");
      const dataBytes = entries[manifest.data.file || "data.ndjson"];
      const parsed = dataBytes ? parseBackupNdjson(decoder.decode(dataBytes)) : null;
      const fileEntries = Object.keys(entries).filter((path) => path.startsWith("files/")).length;
      const tables = parsed
        ? Object.entries(parsed.counts)
            .map(([table, count]) => ({ table, count }))
            .sort((a, b) => b.count - a.count || a.table.localeCompare(b.table))
        : Object.entries(manifest.data.counts || {})
            .map(([table, count]) => ({ table, count: Number(count || 0) }))
            .sort((a, b) => b.count - a.count || a.table.localeCompare(b.table));
      setFile(selected);
      setPreview({ manifest, parsed, fileEntries, tables });
      setRestoreData(Boolean(parsed && parsed.totalRows > 0));
      setRestoreFiles(fileEntries > 0);
    } catch (e: any) {
      setError(e?.message || "Il file scelto non è un backup leggibile.");
      event.target.value = "";
    } finally {
      setReading(false);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    if (confirm.trim() !== "RIPRISTINA") {
      setError("Scrivi RIPRISTINA per confermare.");
      return;
    }
    if (!restoreData && !restoreFiles) {
      setError("Scegli almeno cosa ripristinare: dati o file.");
      return;
    }
    setSubmitting(true);
    setError("");
    setMessage("");
    setResult(null);
    try {
      const fd = new FormData();
      fd.set("file", file, file.name);
      if (restoreData) fd.set("restore_data", "on");
      if (restoreFiles) fd.set("restore_files", "on");
      fd.set("confirm", confirm.trim());
      const res = await fetch("/api/backup/ripristino", {
        method: "POST",
        body: fd,
        credentials: "include",
      });
      const data: RestoreResponse | null = await res.json().catch(() => null);
      if (!data?.ok && !data?.data && !data?.files) {
        throw new Error(data?.error || `Ripristino non riuscito (HTTP ${res.status}).`);
      }
      // Ripristino parziale (ok:false con conteggi): mostra cosa è stato
      // scritto e cosa è fallito, senza dichiararlo completato.
      setResult(data);
      setMessage(data.ok ? "Ripristino completato." : data.error || "Ripristino parziale.");
      setConfirm("");
      router.refresh();
    } catch (e: any) {
      setError(e?.message || "Ripristino non riuscito.");
    } finally {
      setSubmitting(false);
    }
  }

  const totalDocuments = preview?.parsed ? preview.parsed.totalRows : preview?.manifest.data.documents || 0;
  const filesInZip = preview?.fileEntries || 0;
  const canRestoreData = totalDocuments > 0;
  const canRestoreFiles = filesInZip > 0;
  const restoredData = result?.data || null;
  const restoredFiles = result?.files || null;
  const resultWarnings = result?.warnings || [];

  return (
    <div className="mt-6 rounded-lg border border-nero/10 bg-cream/60 p-4">
      <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-nero/65">Ripristino guidato da backup</div>
      <p className="mb-3 text-xs leading-relaxed text-nero/70">
        Scegli un file ZIP scaricato da questa sezione: l&apos;anteprima si legge nel browser e non carica nulla sul server.
        La conferma invia il file e ripristina ciò che scegli. I documenti con lo stesso id vengono sovrascritti; quelli non
        presenti nel backup restano. I segreti attuali di sistema restano quelli del server.
      </p>
      <div>
        <label htmlFor="backup-file" className="label">File di backup (.zip)</label>
        <input
          id="backup-file"
          name="backup-file"
          type="file"
          accept=".zip,application/zip"
          className="input"
          onChange={onFileChange}
          disabled={reading || submitting}
        />
        {reading ? <p className="hint">Lettura dell&apos;archivio in corso…</p> : null}
      </div>

      {error ? <div className="mt-3 rounded-lg border border-nero/15 bg-white/70 px-3 py-2 text-xs text-nero">{error}</div> : null}
      {message ? (
        <div className="mt-3 rounded-lg border border-nero/15 bg-white/70 px-3 py-2 text-xs text-nero">
          <strong>{message}</strong>
          {restoredData ? (
            <div className="mt-1">
              Dati: {restoredData.documents} documenti ripristinati in {restoredData.collections} collezioni
              {restoredData.skippedRows ? `, ${restoredData.skippedRows} righe saltate` : ""}
              {restoredData.deletedDocuments ? `, ${restoredData.deletedDocuments} documenti eccedenti rimossi` : ""}.
            </div>
          ) : null}
          {restoredFiles ? (
            <div className="mt-1">
              File: {restoredFiles.uploaded} caricati{failedFiles(restoredFiles.failed)}{skippedFiles(restoredFiles.skipped)}.
            </div>
          ) : null}
          {resultWarnings.length ? (
            <ul className="mt-2 list-disc space-y-1 pl-4 text-nero/70">
              {resultWarnings.slice(0, 12).map((warning, index) => (
                <li key={`${index}-${warning}`}>{warning}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {preview ? (
        <form onSubmit={onSubmit} className="mt-4 space-y-4">
          <div className="rounded-lg border border-nero/10 bg-white/70 p-3 text-xs text-nero/75">
            <div className="grid gap-1 sm:grid-cols-2">
              <div><strong>Creato:</strong> {formatDate(preview.manifest.created_at)}</div>
              <div><strong>Progetto:</strong> <code>{preview.manifest.project_id || "—"}</code></div>
              <div><strong>Documenti:</strong> {totalDocuments}</div>
              <div><strong>File nel backup:</strong> {filesInZip} ({formatBytes(preview.manifest.files.bytes)})</div>
            </div>
            {preview.tables.length ? (
              <div className="mt-3">
                <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.1em] text-nero/55">Collezioni</div>
                <div className="grid max-h-40 grid-cols-2 gap-x-4 gap-y-1 overflow-auto sm:grid-cols-3">
                  {preview.tables
                    .filter((item) => item.count > 0)
                    .map((item) => (
                      <div key={item.table} className="flex items-center justify-between gap-2">
                        <span className="truncate">{item.table}</span>
                        <span className="font-semibold">{item.count}</span>
                      </div>
                    ))}
                </div>
              </div>
            ) : null}
            {preview.manifest.replace_collections?.length ? (
              <p className="mt-2 font-semibold text-red-700">
                Sostituzione integrale: {preview.manifest.replace_collections.join(", ")}. I documenti attuali di queste
                collezioni non presenti nel file verranno rimossi dopo l&apos;import.
              </p>
            ) : null}
            {preview.parsed?.errors.length ? (
              <p className="mt-2 text-nero/70">
                Righe NDJSON non valide segnalate nel file: {preview.parsed.errors.length}.
              </p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-nero/10 bg-white/70 p-3">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-nero/55">Cosa contiene</div>
              <ul className="list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-nero/70">
                {preview.manifest.included.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-lg border border-nero/10 bg-white/70 p-3">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-nero/55">Cosa non è incluso</div>
              <ul className="list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-nero/70">
                {preview.manifest.excluded.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="space-y-2">
            <label className="flex items-start gap-2 text-xs text-nero/75">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={restoreData}
                disabled={!canRestoreData || submitting}
                onChange={(event) => setRestoreData(event.target.checked)}
              />
              <span>
                <strong>Dati database</strong> ({totalDocuments} documenti): sovrascrivono i documenti con lo stesso id;
                <code className="mx-1">settings/system</code> conserva i segreti attuali.
              </span>
            </label>
            <label className="flex items-start gap-2 text-xs text-nero/75">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={restoreFiles}
                disabled={!canRestoreFiles || submitting}
                onChange={(event) => setRestoreFiles(event.target.checked)}
              />
              <span>
                <strong>File del bucket</strong> ({filesInZip} file in <code>media/</code> e <code>documents/</code>): vengono
                ricaricati con la stessa chiave.
              </span>
            </label>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label htmlFor="backup-confirm" className="label">Per confermare scrivi RIPRISTINA</label>
              <input
                id="backup-confirm"
                name="confirm"
                className="input"
                placeholder="RIPRISTINA"
                autoComplete="off"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                disabled={submitting}
              />
            </div>
            <button
              type="submit"
              className="btn-primary btn-sm"
              disabled={submitting || confirm.trim() !== "RIPRISTINA" || (!restoreData && !restoreFiles)}
            >
              {submitting ? "Ripristino in corso…" : "Ripristina dal backup"}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

function failedFiles(failed: number): string {
  return failed ? `, ${failed} non riusciti` : "";
}

function skippedFiles(skipped: number): string {
  return skipped ? `, ${skipped} saltati` : "";
}

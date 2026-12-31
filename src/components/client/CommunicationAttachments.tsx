"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  deleteCommunicationAttachmentAction,
  deleteOrphanCommunicationAttachmentsAction,
  uploadCommunicationAttachmentAction,
} from "@/app/actions";
import {
  COMMUNICATION_ATTACHMENT_ACCEPT,
  COMMUNICATION_ATTACHMENT_MAX_BYTES,
  COMMUNICATION_ATTACHMENT_MAX_COUNT,
  communicationAttachmentSizeLabel,
  validateCommunicationAttachmentFile,
} from "@/lib/communication-attachments";

export type ComposerAttachment = {
  id: string;
  fileId: string;
  name: string;
  sizeBytes: number;
  url: string;
  orphan: boolean;
};

/**
 * Allegati PDF del composer delle comunicazioni: caricamento nell'archivio media,
 * selezione fino a tre documenti per la comunicazione da inviare, rimozione con
 * pulizia del file e degli allegati orfani rimasti da comunicazioni eliminate.
 */
export function CommunicationAttachments({ attachments }: { attachments: ComposerAttachment[] }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [selected, setSelected] = useState<ComposerAttachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [workingId, setWorkingId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const selectedIds = new Set(selected.map((attachment) => attachment.id));
  const pendingOrphans = attachments.filter((attachment) => attachment.orphan && !selectedIds.has(attachment.id));

  function addSelected(attachment: ComposerAttachment): boolean {
    if (selectedIds.has(attachment.id)) return true;
    if (selected.length >= COMMUNICATION_ATTACHMENT_MAX_COUNT) {
      setError(`Puoi allegare al massimo ${COMMUNICATION_ATTACHMENT_MAX_COUNT} documenti PDF a una comunicazione.`);
      return false;
    }
    setSelected((current) => [...current, attachment]);
    return true;
  }

  async function handleUpload() {
    setError("");
    setMessage("");
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError("Scegli un documento PDF da caricare.");
      return;
    }
    if (selected.length >= COMMUNICATION_ATTACHMENT_MAX_COUNT) {
      setError(`Puoi allegare al massimo ${COMMUNICATION_ATTACHMENT_MAX_COUNT} documenti PDF a una comunicazione.`);
      return;
    }
    const validation = validateCommunicationAttachmentFile({ name: file.name, type: file.type, size: file.size });
    if (!validation.ok) {
      setError(validation.error);
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("attachment", file, validation.name);
      const result = await uploadCommunicationAttachmentAction(fd);
      if (!result?.ok || !result.attachment) throw new Error(result?.error || "Caricamento non riuscito.");
      const uploaded: ComposerAttachment = {
        id: result.attachment.id,
        fileId: result.attachment.fileId,
        name: result.attachment.name,
        sizeBytes: result.attachment.sizeBytes,
        url: `/api/media?fileId=${encodeURIComponent(result.attachment.fileId)}`,
        orphan: true,
      };
      setSelected((current) =>
        current.some((item) => item.id === uploaded.id) || current.length >= COMMUNICATION_ATTACHMENT_MAX_COUNT
          ? current
          : [...current, uploaded],
      );
      if (fileRef.current) fileRef.current.value = "";
      setMessage(`Documento «${uploaded.name}» caricato e allegato alla comunicazione.`);
      router.refresh();
    } catch (e: any) {
      setError(e?.message || "Caricamento non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteAttachment(attachment: ComposerAttachment, messageOk: string): Promise<boolean> {
    setError("");
    setMessage("");
    setWorkingId(attachment.id);
    try {
      const fd = new FormData();
      fd.set("attachment_id", attachment.id);
      const result = await deleteCommunicationAttachmentAction(fd);
      if (!result?.ok) throw new Error(result?.error || "Rimozione non riuscita.");
      setSelected((current) => current.filter((item) => item.id !== attachment.id));
      setMessage(messageOk);
      router.refresh();
      return true;
    } catch (e: any) {
      setError(e?.message || "Rimozione non riuscita.");
      return false;
    } finally {
      setWorkingId("");
    }
  }

  async function deleteOrphans() {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const result = await deleteOrphanCommunicationAttachmentsAction();
      if (!result?.ok) throw new Error(result?.error || "Pulizia non riuscita.");
      const deleted = Number(result.deleted || 0);
      setMessage(deleted ? `Eliminati ${deleted} allegati orfani.` : "Nessun allegato orfano da eliminare.");
      router.refresh();
    } catch (e: any) {
      setError(e?.message || "Pulizia non riuscita.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <div className="eyebrow mb-1">Allegati</div>
        <div className="label mb-0">Documenti PDF</div>
        <p className="hint">
          Allega fino a {COMMUNICATION_ATTACHMENT_MAX_COUNT} documenti PDF (massimo{" "}
          {Math.round(COMMUNICATION_ATTACHMENT_MAX_BYTES / (1024 * 1024))} MB ciascuno): finiscono nell&apos;archivio
          media con gli stessi controlli dei contenuti del sito e nell&apos;email compaiono con il nome del file e il link
          di download.
        </p>
      </div>

      <div className="grid gap-3 rounded-xl border border-nero/10 bg-paper/60 p-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <label htmlFor="msg-attachment-file" className="label">Documento PDF</label>
          <input
            ref={fileRef}
            id="msg-attachment-file"
            type="file"
            accept={COMMUNICATION_ATTACHMENT_ACCEPT}
            className="input py-2"
          />
        </div>
        <button
          type="button"
          onClick={() => void handleUpload()}
          disabled={busy || selected.length >= COMMUNICATION_ATTACHMENT_MAX_COUNT}
          className="btn-outline btn-sm"
        >
          {busy ? "Carico…" : "Carica PDF"}
        </button>
      </div>
      {error ? <p className="form-error">{error}</p> : null}
      {message ? <p className="text-sm font-semibold text-cyano-dark">{message}</p> : null}

      {selected.length ? (
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-[0.1em] text-nero/60">
            Allegati di questa comunicazione ({selected.length}/{COMMUNICATION_ATTACHMENT_MAX_COUNT})
          </div>
          {selected.map((attachment) => (
            <div key={attachment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-nero/10 bg-paper/60 px-3 py-2">
              <div className="min-w-0">
                <a
                  href={attachment.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-all text-sm font-semibold text-cyano-dark underline"
                >
                  {attachment.name}
                </a>
                <div className="text-[11px] text-nero/65">{communicationAttachmentSizeLabel(attachment.sizeBytes)}</div>
              </div>
              <button
                type="button"
                onClick={() => deleteAttachment(attachment, `Allegato «${attachment.name}» rimosso.`)}
                disabled={workingId === attachment.id}
                className="btn-ghost btn-sm text-cyano-dark"
              >
                {workingId === attachment.id ? "Rimuovo…" : "Rimuovi"}
              </button>
              <input type="hidden" name="attachment_ids" value={attachment.id} />
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-nero/65">Nessun documento allegato alla comunicazione.</p>
      )}

      {pendingOrphans.length ? (
        <div className="space-y-2 border-t border-nero/10 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase tracking-[0.1em] text-nero/60">
              Allegati orfani da riusare o eliminare
            </div>
            <button type="button" onClick={deleteOrphans} disabled={busy || Boolean(workingId)} className="btn-ghost btn-sm text-cyano-dark">
              Elimina allegati orfani
            </button>
          </div>
          {pendingOrphans.map((attachment) => (
            <div key={attachment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-nero/10 bg-paper/60 px-3 py-2">
              <div className="min-w-0">
                <a
                  href={attachment.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-all text-sm font-semibold text-cyano-dark underline"
                >
                  {attachment.name}
                </a>
                <div className="text-[11px] text-nero/65">
                  {communicationAttachmentSizeLabel(attachment.sizeBytes)} <span className="badge tone-warn ml-1">Orfano</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    if (addSelected(attachment)) setMessage(`Documento «${attachment.name}» allegato alla comunicazione.`);
                  }}
                  disabled={selected.length >= COMMUNICATION_ATTACHMENT_MAX_COUNT}
                  className="btn-dark btn-sm"
                >
                  Allega
                </button>
                <button
                  type="button"
                  onClick={() => deleteAttachment(attachment, `Allegato orfano «${attachment.name}» eliminato.`)}
                  disabled={workingId === attachment.id}
                  className="btn-ghost btn-sm text-cyano-dark"
                >
                  {workingId === attachment.id ? "Elimino…" : "Elimina"}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

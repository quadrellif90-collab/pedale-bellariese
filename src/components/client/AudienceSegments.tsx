"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { deleteAudienceSegmentAction, saveAudienceSegmentAction } from "@/app/actions";
import { applyAudienceSegment } from "@/lib/audience-segments";

export type AudienceSegmentItem = {
  id: string;
  name: string;
  summary: string;
  audienceKind: string;
  audienceStatus: string;
  audienceFilter: string;
  audienceTag: string;
  audienceEvent: string;
  audienceEventTitle: string;
  includeSubscribers: boolean;
};

function fieldValue(id: string): string {
  const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
  return el ? String(el.value || "") : "";
}

function setFieldValue(id: string, value: string): boolean {
  const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
  if (!el) return false;
  el.value = value;
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return String(el.value) === value;
}

function setChecked(id: string, checked: boolean): void {
  const el = document.getElementById(id) as HTMLInputElement | null;
  if (!el) return;
  el.checked = checked;
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

/**
 * Segmenti di pubblico riutilizzabili nel composer: salva i filtri scelti con un
 * nome, applica un segmento ai campi del pubblico con un clic ed elimina quelli
 * che non servono più (solo staff con permesso `communications.send`).
 */
export function AudienceSegments({ segments }: { segments: AudienceSegmentItem[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function save() {
    setError("");
    setMessage("");
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Dai un nome al segmento da salvare.");
      return;
    }
    const fd = new FormData();
    fd.set("segment_name", trimmed);
    fd.set("audience_kind", fieldValue("msg-kind"));
    fd.set("audience_status", fieldValue("aud-status"));
    fd.set("audience_filter", fieldValue("aud-filter"));
    fd.set("audience_tag", fieldValue("aud-tag"));
    fd.set("audience_event", fieldValue("aud-event"));
    if ((document.getElementById("aud-include-subscribers") as HTMLInputElement | null)?.checked) {
      fd.set("include_subscribers", "on");
    }
    setBusy(true);
    try {
      const result = await saveAudienceSegmentAction(fd);
      if (!result?.ok) throw new Error(result?.error || "Salvataggio non riuscito.");
      setName("");
      setMessage(`Segmento «${trimmed}» salvato.`);
      router.refresh();
    } catch (e: any) {
      setError(e?.message || "Salvataggio non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  function apply(segment: AudienceSegmentItem) {
    setError("");
    const values = applyAudienceSegment(segment);
    setFieldValue("msg-kind", values.kind);
    setFieldValue("aud-status", values.status);
    setFieldValue("aud-filter", values.filter);
    setFieldValue("aud-tag", values.tag);
    const eventApplied = setFieldValue("aud-event", values.event);
    setChecked("aud-include-subscribers", values.includeSubscribers);
    const details = document.getElementById("audience-filters") as HTMLDetailsElement | null;
    if (details) details.open = true;
    const missingEvent = values.event && !eventApplied;
    setMessage(
      missingEvent
        ? `Segmento «${segment.name}» applicato, ma l'evento scelto non è più in elenco: selezionalo a mano.`
        : `Segmento «${segment.name}» applicato ai filtri del pubblico.`,
    );
  }

  async function remove(segment: AudienceSegmentItem) {
    if (!window.confirm(`Eliminare il segmento «${segment.name}»?`)) return;
    setError("");
    setMessage("");
    setDeletingId(segment.id);
    try {
      const result = await deleteAudienceSegmentAction(segment.id);
      if (!result?.ok) throw new Error(result?.error || "Eliminazione non riuscita.");
      setMessage(`Segmento «${segment.name}» eliminato.`);
      router.refresh();
    } catch (e: any) {
      setError(e?.message || "Eliminazione non riuscita.");
    } finally {
      setDeletingId("");
    }
  }

  return (
    <div className="rounded-xl border border-nero/10 bg-paper/60 p-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[200px] flex-1">
          <label htmlFor="segment-name" className="label">Nome del segmento</label>
          <input
            id="segment-name"
            type="text"
            className="input"
            placeholder="Es. Soci con quota da incassare"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <button type="button" onClick={save} disabled={busy} className="btn-outline btn-sm">
          {busy ? "Salvo…" : "Salva segmento"}
        </button>
      </div>
      <p className="hint mt-1">Salva con un nome i filtri del pubblico scelti qui sopra, per riapplicarli con un clic alla prossima comunicazione.</p>
      {error ? <p className="form-error">{error}</p> : null}
      {message ? <p className="text-sm font-semibold text-cyano-dark" role="status">{message}</p> : null}

      {segments.length ? (
        <ul className="mt-3 space-y-2">
          {segments.map((segment) => (
            <li key={segment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-nero/10 bg-bianco/70 px-3 py-2">
              <div className="min-w-0">
                <div className="text-sm font-semibold">{segment.name}</div>
                <div className="text-xs text-nero/65">{segment.summary}</div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => apply(segment)} className="btn-dark btn-sm">Applica</button>
                <button
                  type="button"
                  onClick={() => remove(segment)}
                  disabled={deletingId === segment.id}
                  className="btn-ghost btn-sm text-cyano-dark"
                >
                  {deletingId === segment.id ? "Elimino…" : "Elimina"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-xs text-nero/65">Nessun segmento salvato: scegli i filtri qui sopra e premi «Salva segmento».</p>
      )}
    </div>
  );
}

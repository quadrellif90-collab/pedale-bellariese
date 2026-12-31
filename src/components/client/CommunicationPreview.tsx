"use client";

import { useState } from "react";

/**
 * Anteprima dell'email del composer: manda titolo, categoria e testo (Markdown)
 * alla rotta /gestione/comunicazioni/anteprima e mostra l'HTML che riceveranno i
 * destinatari, con le immagini incorporate e i link assoluti.
 */
export function CommunicationPreview() {
  const [html, setHtml] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function fieldValue(id: string): string {
    const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
    return el ? String(el.value || "") : "";
  }

  async function showPreview() {
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("title", fieldValue("msg-title") || "Comunicazione");
      fd.set("subject", fieldValue("msg-subject"));
      fd.set("category", fieldValue("msg-category"));
      fd.set("body_md", fieldValue("msg-body"));
      document.querySelectorAll<HTMLInputElement>('input[name="attachment_ids"]').forEach((input) => {
        if (input.value) fd.append("attachment_ids", input.value);
      });
      const res = await fetch("/gestione/comunicazioni/anteprima", { method: "POST", body: fd });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new Error(detail || `Anteprima non riuscita (HTTP ${res.status}).`);
      }
      setHtml(await res.text());
    } catch (e: any) {
      setError(e?.message || "Anteprima non riuscita.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 border-t border-nero/10 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="label mb-0">Anteprima email</div>
          <p className="mt-1 text-xs leading-relaxed text-nero/65">Mostra il messaggio come lo ricevono i destinatari: immagini incorporate e link assoluti.</p>
        </div>
        <button type="button" onClick={showPreview} disabled={busy} className="btn-outline btn-sm">
          {busy ? "Preparo l'anteprima…" : "Anteprima email"}
        </button>
      </div>
      {error ? <p className="form-error">{error}</p> : null}
      {html ? (
        <div className="overflow-hidden rounded-2xl border border-nero/10 bg-[#f7f7f7] p-2 sm:p-4" aria-label="Anteprima dell'email">
          <div className="mx-auto max-w-[620px] overflow-hidden rounded-xl" dangerouslySetInnerHTML={{ __html: html }} />
        </div>
      ) : null}
    </div>
  );
}

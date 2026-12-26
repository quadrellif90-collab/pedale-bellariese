"use client";

import { useState } from "react";
import type { EventCustomField } from "@/lib/event-custom-fields";
import { EventCustomFieldsEditor } from "@/components/client/EventCustomFieldsEditor";
import { saveEnrollmentFormAction } from "@/app/actions";

type ConsentRow = {
  id: string;
  text: string;
  version: string;
  required: boolean;
};

export type EnrollmentFormEditorInitial = {
  id?: string;
  title: string;
  slug: string;
  description: string;
  seasonYear: number;
  eventId: string;
  active: boolean;
  consents: ConsentRow[];
  customFields: EventCustomField[];
};

/**
 * Modulo di modifica del modulo di iscrizione pubblica (Gestione → Iscrizioni):
 * dati del modulo, evento o stagione, consensi con testo e versione, campi
 * personalizzati. I consensi viaggiano al salvataggio nel campo nascosto JSON.
 */
export function EnrollmentFormEditor({
  initial,
  eventOptions,
  defaultSeasonYear,
}: {
  initial: EnrollmentFormEditorInitial;
  eventOptions: Array<{ id: string; label: string }>;
  defaultSeasonYear: number;
}) {
  const [consents, setConsents] = useState<ConsentRow[]>(() =>
    (initial.consents || []).map((consent, index) => ({
      id: consent.id || `consenso-${index + 1}`,
      text: consent.text || "",
      version: consent.version || "1.0",
      required: Boolean(consent.required),
    })),
  );

  function updateConsent(index: number, patch: Partial<ConsentRow>) {
    setConsents((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function addConsent() {
    setConsents((prev) => [
      ...prev,
      { id: `consenso-${prev.length + 1}-${Date.now().toString(36)}`, text: "", version: "1.0", required: true },
    ]);
  }

  function removeConsent(index: number) {
    setConsents((prev) => prev.filter((_, i) => i !== index));
  }

  const consentsPayload = consents.map((row) => ({
    id: row.id,
    text: row.text,
    version: row.version,
    required: row.required,
  }));

  return (
    <form action={saveEnrollmentFormAction} className="grid gap-4 sm:grid-cols-2">
      {initial.id ? <input type="hidden" name="form_id" value={initial.id} /> : null}
      <div className="sm:col-span-2">
        <label htmlFor="ef-title" className="label">Titolo del modulo *</label>
        <input
          id="ef-title"
          name="title"
          required
          maxLength={140}
          defaultValue={initial.title}
          className="input"
          placeholder="Es. Iscrizione stagione 2026"
        />
      </div>
      <div>
        <label htmlFor="ef-slug" className="label">Indirizzo pubblico</label>
        <div className="flex items-center gap-2">
          <span className="shrink-0 text-xs font-semibold text-nero/60">/iscrizione/</span>
          <input
            id="ef-slug"
            name="slug"
            maxLength={60}
            defaultValue={initial.slug}
            className="input"
            placeholder="Generato dal titolo"
          />
        </div>
        <p className="hint">Solo lettere minuscole, numeri e trattini. Se lo lasci vuoto o già usato viene adattato.</p>
      </div>
      <div>
        <label htmlFor="ef-season" className="label">Stagione *</label>
        <input
          id="ef-season"
          name="season_year"
          type="number"
          min={2000}
          max={2100}
          required
          defaultValue={initial.seasonYear || defaultSeasonYear}
          className="input"
        />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="ef-description" className="label">Descrizione mostrata nel modulo</label>
        <textarea
          id="ef-description"
          name="description"
          rows={3}
          maxLength={2000}
          defaultValue={initial.description}
          className="textarea"
          placeholder="Istruzioni per chi si iscrive: quota, certificato medico, documenti da portare…"
        />
      </div>
      <div>
        <label htmlFor="ef-event" className="label">Evento collegato (facoltativo)</label>
        <select id="ef-event" name="event_id" defaultValue={initial.eventId || ""} className="select">
          <option value="">Nessun evento</option>
          {eventOptions.map((event) => (
            <option key={event.id} value={event.id}>{event.label}</option>
          ))}
        </select>
        <p className="hint">Puoi collegare il modulo a un evento del calendario o lasciarlo legato solo alla stagione.</p>
      </div>
      <div className="flex items-end">
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" name="active" defaultChecked={initial.active} className="checkbox" /> Modulo attivo e pubblico
        </label>
      </div>

      <div className="rounded-xl border border-nero/10 bg-paper/60 p-4 sm:col-span-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="label mb-0">Consensi</div>
            <p className="hint mt-1">
              Ogni consenso mostra testo e versione nel modulo pubblico; data, ora e IP dell&apos;accettazione finiscono nel registro consensi.
            </p>
          </div>
          <button type="button" onClick={addConsent} className="btn-outline btn-sm">
            Aggiungi consenso
          </button>
        </div>
        {consents.length ? (
          <div className="mt-4 space-y-3">
            {consents.map((row, index) => (
              <div key={row.id} className="rounded-lg border border-nero/10 bg-bianco/70 p-3">
                <div className="grid gap-3 sm:grid-cols-[1fr_110px_auto] sm:items-end">
                  <div>
                    <label htmlFor={`ec-text-${index}`} className="label">Testo del consenso</label>
                    <textarea
                      id={`ec-text-${index}`}
                      className="textarea min-h-[72px]"
                      maxLength={1000}
                      value={row.text}
                      placeholder="Es. Ho letto l'informativa privacy e acconsento al trattamento dei dati."
                      onChange={(e) => updateConsent(index, { text: e.target.value })}
                    />
                  </div>
                  <div>
                    <label htmlFor={`ec-version-${index}`} className="label">Versione</label>
                    <input
                      id={`ec-version-${index}`}
                      className="input"
                      maxLength={30}
                      value={row.version}
                      placeholder="1.0"
                      onChange={(e) => updateConsent(index, { version: e.target.value })}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:pb-1">
                    <label className="flex items-center gap-2 text-xs font-semibold">
                      <input
                        type="checkbox"
                        className="checkbox"
                        checked={row.required}
                        onChange={(e) => updateConsent(index, { required: e.target.checked })}
                      />{" "}
                      Obbligatorio
                    </label>
                    <button type="button" onClick={() => removeConsent(index)} className="btn-ghost btn-sm text-cyano-dark">
                      Rimuovi
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-xs text-nero/65">Nessun consenso: aggiungine almeno uno (per esempio il consenso privacy).</p>
        )}
        <input type="hidden" name="consents_json" value={JSON.stringify(consentsPayload)} />
      </div>

      <EventCustomFieldsEditor
        initial={initial.customFields}
        title="Campi personalizzati del modulo"
        hint="Testo breve, testo lungo, sì/no o scelta singola: chi compila il modulo pubblico li trova nella sezione Informazioni aggiuntive e le risposte finiscono nella scheda della richiesta."
        emptyText="Nessun campo personalizzato: il modulo chiede solo i dati anagrafici, i consensi e la firma."
      />

      <div className="sm:col-span-2">
        <button type="submit" className="btn-primary">
          Salva modulo
        </button>
      </div>
    </form>
  );
}

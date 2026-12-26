"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent, PointerEvent as ReactPointerEvent } from "react";
import type { EventCustomField } from "@/lib/event-custom-fields";
import { submitEnrollmentAction } from "@/app/actions";

type PublicConsent = {
  id: string;
  text: string;
  version: string;
  required: boolean;
};

function isMinorDate(birthDate: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate || "");
  if (!match) return false;
  const today = new Date();
  const adultFrom = Date.UTC(Number(match[1]) + 18, Number(match[2]) - 1, Number(match[3]));
  return Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) < adultFrom;
}

/**
 * Modulo pubblico di iscrizione (`/iscrizione/[slug]`): anagrafica, tutore per i
 * minorenni, campi personalizzati, consensi con testo e versione e firma
 * sullo schermo (canvas esportata in PNG nel campo nascosto `signature_png`).
 */
export function EnrollmentPublicForm({
  slug,
  consents,
  customFields,
}: {
  slug: string;
  consents: PublicConsent[];
  customFields: EventCustomField[];
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [birthDate, setBirthDate] = useState("");
  const [hasSignature, setHasSignature] = useState(false);
  const [signature, setSignature] = useState("");
  const [signatureError, setSignatureError] = useState("");
  const isMinor = isMinorDate(birthDate);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const prepare = () => {
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
      const width = Math.max(280, Math.round(rect.width));
      const height = 180;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#001319";
    };
    prepare();
    const onResize = () => {
      prepare();
      setHasSignature(false);
      setSignature("");
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  function pointFromEvent(event: ReactPointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function startSigning(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const canvas = event.currentTarget;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    event.preventDefault();
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Ignora se il browser non supporta la cattura del puntatore.
    }
    drawingRef.current = true;
    const point = pointFromEvent(event);
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineTo(point.x + 0.1, point.y + 0.1);
    ctx.stroke();
    setHasSignature(true);
    setSignatureError("");
  }

  function moveSigning(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const ctx = event.currentTarget.getContext("2d");
    if (!ctx) return;
    event.preventDefault();
    const point = pointFromEvent(event);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
  }

  function endSigning(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = event.currentTarget;
    try {
      canvas.releasePointerCapture(event.pointerId);
    } catch {
      // Nessuna cattura attiva.
    }
    setSignature(canvas.toDataURL("image/png"));
    setHasSignature(true);
  }

  function clearSignature() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
    drawingRef.current = false;
    setHasSignature(false);
    setSignature("");
    setSignatureError("");
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (!signature) {
      event.preventDefault();
      setSignatureError("Firma nel riquadro prima di inviare l'iscrizione.");
    }
  }

  return (
    <form action={submitEnrollmentAction} onSubmit={handleSubmit} className="space-y-6">
      <input type="hidden" name="form_slug" value={slug} />
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      <input type="hidden" name="signature_png" value={signature} />

      <section className="card-flat" aria-labelledby="ep-anagrafica">
        <div className="eyebrow mb-1">Sezione 1</div>
        <h2 id="ep-anagrafica" className="panel-title mb-5">Anagrafica</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="ep-first">Nome *</label>
            <input id="ep-first" name="first_name" required maxLength={80} autoComplete="given-name" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="ep-last">Cognome *</label>
            <input id="ep-last" name="last_name" required maxLength={80} autoComplete="family-name" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="ep-cf">Codice fiscale *</label>
            <input
              id="ep-cf"
              name="fiscal_code"
              required
              minLength={16}
              maxLength={16}
              autoComplete="off"
              className="input uppercase"
              placeholder="16 caratteri"
            />
          </div>
          <div>
            <label className="label" htmlFor="ep-birth">Data di nascita *</label>
            <input
              id="ep-birth"
              name="birth_date"
              type="date"
              required
              value={birthDate}
              onChange={(e) => setBirthDate(e.target.value)}
              className="input"
            />
            <p className="hint">Se il socio è minorenne compariranno i dati del tutore.</p>
          </div>
          <div>
            <label className="label" htmlFor="ep-email">Email *</label>
            <input id="ep-email" name="email" type="email" required autoComplete="email" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="ep-phone">Telefono</label>
            <input id="ep-phone" name="phone" type="tel" autoComplete="tel" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="ep-gender">Genere</label>
            <select id="ep-gender" name="gender" className="select" defaultValue="">
              <option value="">—</option>
              <option value="M">Uomo</option>
              <option value="F">Donna</option>
              <option value="Altro">Altro</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ep-province">Provincia</label>
            <input id="ep-province" name="province" maxLength={4} className="input uppercase" placeholder="Es. RN" />
          </div>
          <div>
            <label className="label" htmlFor="ep-address">Indirizzo</label>
            <input id="ep-address" name="address" autoComplete="street-address" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="ep-city">Città</label>
            <input id="ep-city" name="city" autoComplete="address-level2" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="ep-postal-code">CAP</label>
            <input id="ep-postal-code" name="postal_code" maxLength={10} autoComplete="postal-code" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="ep-country">Nazione</label>
            <input id="ep-country" name="country" defaultValue="Italia" autoComplete="country-name" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="ep-emergency-name">Contatto di emergenza</label>
            <input id="ep-emergency-name" name="emergency_name" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="ep-emergency-phone">Telefono emergenza</label>
            <input id="ep-emergency-phone" name="emergency_phone" type="tel" className="input" />
          </div>
        </div>
      </section>

      <section className="card-flat" aria-labelledby="ep-tutore">
        <div className="eyebrow mb-1">Sezione 2</div>
        <h2 id="ep-tutore" className="panel-title mb-2">Tutore</h2>
        <p className="mb-5 text-sm leading-relaxed text-nero/65">
          {isMinor
            ? "Il socio è minorenne: inserisci i dati di chi esercita la responsabilità genitoriale."
            : "Da compilare solo se il socio è minorenne: la sezione si attiva indicando una data di nascita di un minore di 18 anni."}
        </p>
        {isMinor ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="ep-guardian-name">Nome e cognome del tutore *</label>
              <input id="ep-guardian-name" name="guardian_name" required maxLength={120} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="ep-guardian-cf">Codice fiscale tutore</label>
              <input id="ep-guardian-cf" name="guardian_fiscal_code" maxLength={16} className="input uppercase" />
            </div>
            <div>
              <label className="label" htmlFor="ep-guardian-phone">Telefono tutore</label>
              <input id="ep-guardian-phone" name="guardian_phone" type="tel" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="ep-guardian-email">Email tutore *</label>
              <input id="ep-guardian-email" name="guardian_email" type="email" required className="input" />
            </div>
          </div>
        ) : null}
      </section>

      {customFields.length ? (
        <section className="card-flat" aria-labelledby="ep-extra">
          <div className="eyebrow mb-1">Sezione 3</div>
          <h2 id="ep-extra" className="panel-title mb-5">Informazioni aggiuntive</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {customFields.map((field) => {
              const id = `ep-cf-${field.id}`;
              const name = `cf_${field.id}`;
              if (field.type === "checkbox") {
                return (
                  <label key={field.id} className="flex items-center gap-2 text-sm font-semibold sm:col-span-2">
                    <input type="checkbox" id={id} name={name} value="on" className="checkbox" />
                    <span>
                      {field.label}
                      {field.required ? " *" : ""}
                    </span>
                  </label>
                );
              }
              if (field.type === "textarea") {
                return (
                  <div key={field.id} className="sm:col-span-2">
                    <label className="label" htmlFor={id}>
                      {field.label}
                      {field.required ? " *" : ""}
                    </label>
                    <textarea id={id} name={name} required={field.required} rows={4} maxLength={2000} className="textarea" />
                  </div>
                );
              }
              if (field.type === "select") {
                return (
                  <div key={field.id}>
                    <label className="label" htmlFor={id}>
                      {field.label}
                      {field.required ? " *" : ""}
                    </label>
                    <select id={id} name={name} required={field.required} defaultValue="" className="select">
                      <option value="">—</option>
                      {field.options.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              }
              return (
                <div key={field.id}>
                  <label className="label" htmlFor={id}>
                    {field.label}
                    {field.required ? " *" : ""}
                  </label>
                  <input id={id} name={name} required={field.required} maxLength={300} className="input" />
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="card-flat" aria-labelledby="ep-consensi">
        <div className="eyebrow mb-1">Sezione {customFields.length ? "4" : "3"}</div>
        <h2 id="ep-consensi" className="panel-title mb-5">Consensi</h2>
        <div className="space-y-4">
          {consents.map((consent) => (
            <label
              key={consent.id}
              className="flex items-start gap-3 rounded-xl border border-nero/10 bg-white/70 px-4 py-3 text-sm leading-relaxed text-nero/80"
            >
              <input
                type="checkbox"
                name={`consent_${consent.id}`}
                value="on"
                required={consent.required}
                className="checkbox mt-0.5"
              />
              <span>
                {consent.text}
                {consent.required ? " *" : ""}
                <span className="mt-1 block text-[11px] font-bold uppercase tracking-[0.08em] text-nero/50">
                  Versione {consent.version}
                </span>
              </span>
            </label>
          ))}
        </div>
      </section>

      <section className="card-flat" aria-labelledby="ep-firma">
        <div className="eyebrow mb-1">Sezione {customFields.length ? "5" : "4"}</div>
        <h2 id="ep-firma" className="panel-title mb-2">Firma</h2>
        <p className="mb-4 text-sm leading-relaxed text-nero/65">
          Firma nel riquadro con il dito o con il mouse. La firma viene salvata come immagine nello spazio privato del club.
        </p>
        <div className="enrollment-signature">
          <canvas
            ref={canvasRef}
            className="enrollment-signature-canvas"
            aria-label="Riquadro per la firma"
            onPointerDown={startSigning}
            onPointerMove={moveSigning}
            onPointerUp={endSigning}
            onPointerCancel={endSigning}
          />
          {!hasSignature ? (
            <span className="enrollment-signature-placeholder" aria-hidden="true">
              Firma qui con il dito
            </span>
          ) : null}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" onClick={clearSignature} className="btn-outline btn-sm">
            Cancella firma
          </button>
          <span className="text-xs text-nero/60">{hasSignature ? "Firma inserita." : "Firma obbligatoria."}</span>
        </div>
        {signatureError ? (
          <p role="alert" className="mt-3 text-sm font-semibold text-danger">
            {signatureError}
          </p>
        ) : null}
      </section>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-xl text-xs leading-relaxed text-nero/60">
          Inviando la richiesta i dati saranno usati dalla segreteria per gestire l&apos;iscrizione e i consensi restano registrati
          con data, ora e IP.
        </p>
        <button type="submit" className="btn-primary">
          Invia iscrizione
        </button>
      </div>
    </form>
  );
}

/**
 * Campi personalizzati delle iscrizioni evento (`events.customFields` e
 * `event_registrations.answers`). Funzioni pure, nessun accesso a Firestore:
 * definiscono lo schema dei campi, validano le risposte lato server e le
 * formattano per l'elenco iscritti e l'export.
 */

export const EVENT_FIELD_TYPES = ["text", "textarea", "checkbox", "select"] as const;
export type EventFieldType = (typeof EVENT_FIELD_TYPES)[number];

export type EventCustomField = {
  id: string;
  label: string;
  type: EventFieldType;
  required: boolean;
  order: number;
  options: string[];
};

export type EventAnswerValue = string | boolean;

export const EVENT_FIELD_LABEL_MAX = 120;
export const EVENT_FIELD_OPTION_MAX = 80;
export const EVENT_FIELD_OPTIONS_MAX = 30;
export const EVENT_FIELD_MAX = 25;
export const EVENT_ANSWER_TEXT_MAX = 300;
export const EVENT_ANSWER_TEXTAREA_MAX = 2000;

export const EVENT_FIELD_TYPE_LABELS: Record<EventFieldType, string> = {
  text: "Testo breve",
  textarea: "Testo lungo",
  checkbox: "Sì / No",
  select: "Scelta singola",
};

function isFieldType(value: unknown): value is EventFieldType {
  return (EVENT_FIELD_TYPES as readonly string[]).includes(String(value ?? ""));
}

function cleanText(value: unknown, max: number): string {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

/** Divide le opzioni scritte come testo (virgola, punto e virgola o a capo) in elenco pulito. */
export function splitFieldOptions(raw: unknown): string[] {
  const parts = Array.isArray(raw)
    ? raw.map((v) => String(v ?? ""))
    : String(raw ?? "").split(/[,;\n]/);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const value = cleanText(part, EVENT_FIELD_OPTION_MAX);
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
    if (out.length >= EVENT_FIELD_OPTIONS_MAX) break;
  }
  return out;
}

/** Identificativo stabile del campo ricavato dall'etichetta (univoco nell'elenco). */
export function fieldIdFromLabel(label: unknown, existingIds: Iterable<string> = []): string {
  const used = new Set<string>(existingIds);
  const base =
    String(label ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "campo";
  if (!used.has(base)) return base;
  for (let n = 2; n < 1000; n++) {
    const candidate = `${base}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/**
 * Legge e normalizza lo schema dei campi personalizzati da `events.customFields`
 * (stringa JSON o elenco): scarta le righe senza etichetta o senza opzioni per la
 * scelta singola, pulisce i valori e ordina per `order`.
 */
export function parseCustomFields(raw: unknown): EventCustomField[] {
  let list: unknown = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      list = [];
    }
  }
  if (!Array.isArray(list)) return [];
  const out: EventCustomField[] = [];
  const usedIds = new Set<string>();
  list.slice(0, EVENT_FIELD_MAX).forEach((item: any, index: number) => {
    if (!item || typeof item !== "object") return;
    const label = cleanText(item.label, EVENT_FIELD_LABEL_MAX);
    if (!label) return;
    const type: EventFieldType = isFieldType(item.type) ? item.type : "text";
    const options = type === "select" ? splitFieldOptions(item.options) : [];
    if (type === "select" && !options.length) return;
    const rawId = String(item.id ?? "").trim().toLowerCase();
    const id = /^[a-z0-9][a-z0-9-]{0,47}$/.test(rawId) && !usedIds.has(rawId)
      ? rawId
      : fieldIdFromLabel(label, usedIds);
    if (usedIds.has(id)) return;
    usedIds.add(id);
    const orderValue = Number(item.order);
    out.push({
      id,
      label,
      type,
      required: Boolean(item.required),
      order: Number.isFinite(orderValue) ? orderValue : index,
      options,
    });
  });
  return out.sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, "it"));
}

/** Serializza lo schema per il salvataggio su `events.customFields`. */
export function serializeCustomFields(fields: unknown): string {
  return JSON.stringify(parseCustomFields(fields));
}

/** Legge le risposte salvate (`event_registrations.answers`, stringa JSON o oggetto). */
export function parseAnswers(raw: unknown): Record<string, unknown> {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      value = {};
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

export type AnswersValidation =
  | { ok: true; answers: Record<string, EventAnswerValue> }
  | { ok: false; error: string };

/** Valida e normalizza le risposte del modulo di iscrizione secondo lo schema:
 *  obbligatorietà, opzione ammessa per la scelta singola, lunghezze massime. */
export function validateEventAnswers(fields: EventCustomField[], raw: Record<string, unknown> | null | undefined): AnswersValidation {
  const input = raw || {};
  const answers: Record<string, EventAnswerValue> = {};
  for (const field of fields || []) {
    const value = input[field.id];
    if (field.type === "checkbox") {
      const checked = value === true || ["on", "true", "1", "si", "sì"].includes(String(value ?? "").trim().toLowerCase());
      if (field.required && !checked) return { ok: false, error: `Il campo «${field.label}» è obbligatorio.` };
      answers[field.id] = checked;
      continue;
    }
    const max = field.type === "textarea" ? EVENT_ANSWER_TEXTAREA_MAX : EVENT_ANSWER_TEXT_MAX;
    const text = (Array.isArray(value) ? String(value[0] ?? "") : String(value ?? "")).trim().slice(0, max);
    if (field.type === "select") {
      if (text && !field.options.includes(text)) return { ok: false, error: `Scelta non valida per il campo «${field.label}».` };
      if (field.required && !text) return { ok: false, error: `Il campo «${field.label}» è obbligatorio.` };
      answers[field.id] = text;
      continue;
    }
    if (field.required && !text) return { ok: false, error: `Il campo «${field.label}» è obbligatorio.` };
    answers[field.id] = text;
  }
  return { ok: true, answers };
}

/** Testo leggibile di una risposta (Sì/No per le caselle, stringa per gli altri campi). */
export function formatAnswer(field: EventCustomField, value: unknown): string {
  if (field.type === "checkbox") {
    const checked = value === true || ["on", "true", "1", "si", "sì"].includes(String(value ?? "").trim().toLowerCase());
    return checked ? "Sì" : "No";
  }
  if (Array.isArray(value)) return value.map((v) => String(v ?? "").trim()).filter(Boolean).join(", ");
  return String(value ?? "").trim();
}

export type FormattedAnswer = { id: string; label: string; value: string };

/** Risposte pronte da mostrare nell'elenco iscritti o esportare: i testi e le
 *  scelte compilati e le caselle Sì/No risposte (le iscrizioni senza risposta
 *  per un campo, per esempio precedenti all'aggiunta del campo, si omettono). */
export function answersList(fields: EventCustomField[], answersRaw: unknown): FormattedAnswer[] {
  const answers = parseAnswers(answersRaw);
  const out: FormattedAnswer[] = [];
  for (const field of fields || []) {
    if (!Object.prototype.hasOwnProperty.call(answers, field.id)) continue;
    const value = formatAnswer(field, answers[field.id]);
    if (!value) continue;
    out.push({ id: field.id, label: field.label, value });
  }
  return out;
}

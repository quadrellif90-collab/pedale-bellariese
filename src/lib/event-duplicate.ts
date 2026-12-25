/**
 * Duplicazione di un evento: funzioni pure che compongono il titolo con
 * «(copia)», lo slug univoco e i dati della bozza copiata dall'evento di
 * partenza (descrizione, luogo, quota, lista d'attesa, campi personalizzati e
 * copertina), senza iscrizioni. Nessun accesso a Firestore.
 */

import { slugify } from "./utils";

export type EventDuplicateInput = {
  event?: any;
  existingSlugs?: string[];
};

export type EventDuplicate = {
  title: string;
  slug: string;
  data: Record<string, any>;
};

/** Titolo del duplicato: quello dell'evento seguito da «(copia)». */
export function duplicateEventTitle(title: any): string {
  const base = String(title ?? "").trim() || "Evento";
  return `${base} (copia)`;
}

/** Compone titolo, slug univoco e dati della bozza copiata dall'evento. */
export function buildEventDuplicate(input: EventDuplicateInput = {}): EventDuplicate {
  const event = input?.event || {};
  const title = duplicateEventTitle(event.title);
  const baseSlug = slugify(title) || "evento-copia";
  const used = new Set(
    (input?.existingSlugs || [])
      .map((slug) => String(slug ?? "").trim().toLowerCase())
      .filter(Boolean),
  );
  let slug = baseSlug;
  let index = 2;
  while (used.has(slug.toLowerCase())) {
    slug = `${baseSlug}-${index}`;
    index++;
  }
  const data: Record<string, any> = {
    slug,
    title,
    type: String(event.type || "evento"),
    description: String(event.description || ""),
    locationName: String(event.locationName || ""),
    address: String(event.address || ""),
    startAt: event.startAt || null,
    endAt: event.endAt || null,
    allDay: Boolean(event.allDay),
    regOpensAt: event.regOpensAt || null,
    regClosesAt: event.regClosesAt || null,
    maxParticipants: Number(event.maxParticipants || 0),
    waitlistEnabled: event.waitlistEnabled !== false,
    feeCents: Number(event.feeCents || 0),
    paymentNote: String(event.paymentNote || ""),
    status: "draft",
    publishedAt: null,
  };
  if (event.customFields !== undefined && event.customFields !== null) data.customFields = event.customFields;
  if (event.coverFileId) data.coverFileId = String(event.coverFileId);
  return { title, slug, data };
}

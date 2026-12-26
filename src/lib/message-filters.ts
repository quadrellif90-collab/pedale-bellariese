/**
 * Filtri dei messaggi dal sito: funzioni pure per stato (nuovo, letto,
 * archiviato) e testo libero su nome, email, oggetto e messaggio. Le righe
 * restano nell'ordine ricevuto. Nessun accesso a Firestore.
 */

export const CONTACT_MESSAGE_STATUSES = [
  { value: "nuovo", label: "Nuovo" },
  { value: "letto", label: "Letto" },
  { value: "archiviato", label: "Archiviato" },
] as const;

export type ContactMessageFilters = {
  q?: string;
  status?: string;
  testo?: string;
  stato?: string;
};

export type NormalizedContactMessageFilters = {
  q: string;
  status: string;
};

function cleanStatus(value: any): string {
  const raw = String(value ?? "").trim().toLowerCase();
  return CONTACT_MESSAGE_STATUSES.some((status) => status.value === raw) ? raw : "";
}

/** Normalizza i filtri dei messaggi dal sito: testo senza spazi esterni e stato noto. */
export function normalizeContactMessageFilters(input: Record<string, any> = {}): NormalizedContactMessageFilters {
  return {
    q: String(input.testo ?? input.q ?? "").trim(),
    status: cleanStatus(input.stato ?? input.status),
  };
}

/** Vero se almeno un filtro dei messaggi è impostato. */
export function hasContactMessageFilters(filters: ContactMessageFilters = {}): boolean {
  const normalized = normalizeContactMessageFilters(filters as Record<string, any>);
  return Boolean(normalized.q || normalized.status);
}

/** Applica i filtri dei messaggi dal sito alle righe caricate, conservandone l'ordine. */
export function filterContactMessages(messages: any[], filters: ContactMessageFilters = {}): any[] {
  const normalized = normalizeContactMessageFilters(filters as Record<string, any>);
  const needle = normalized.q.toLowerCase();
  return (messages || []).filter((message) => {
    if (!message) return false;
    if (needle) {
      const fields = [message.name, message.email, message.subject, message.message];
      if (!fields.some((field) => String(field ?? "").toLowerCase().includes(needle))) return false;
    }
    if (normalized.status) {
      const status = String(message.status || "nuovo").trim().toLowerCase() || "nuovo";
      if (status !== normalized.status) return false;
    }
    return true;
  });
}

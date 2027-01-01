/**
 * Export dei messaggi dal sito: colonne e righe del file CSV/XLSX con gli stessi
 * messaggi filtrati per stato e testo della pagina /gestione/messaggi, ordinati
 * dal più recente. Funzione pura senza accesso a Firestore.
 */

import type { ExportColumn, ExportRow } from "./exports";
import { filterContactMessages, type ContactMessageFilters } from "./message-filters";
import { formatDateTime } from "./utils";

const STATUS_LABELS: Record<string, string> = {
  nuovo: "Nuovo",
  letto: "Letto",
  archiviato: "Archiviato",
};

export const CONTACT_MESSAGE_COLUMNS: ExportColumn[] = [
  { header: "Data", key: "date", width: 18 },
  { header: "Nome", key: "name", width: 22 },
  { header: "Email", key: "email", width: 28 },
  { header: "Telefono", key: "phone", width: 16 },
  { header: "Oggetto", key: "subject", width: 30 },
  { header: "Messaggio", key: "message", width: 60 },
  { header: "Stato", key: "status", width: 14 },
];

function contactMessageStatus(value: any): string {
  const raw = String(value || "nuovo").trim().toLowerCase() || "nuovo";
  return STATUS_LABELS[raw] || raw;
}

/** Righe dell'export messaggi dal sito: stessi filtri e ordinamento della pagina Messaggi. */
export function buildContactMessagesExport(
  messages: any[] = [],
  filters: ContactMessageFilters = {},
): ExportRow[] {
  const sorted = [...(messages || [])].sort((a, b) =>
    String(b?.createdAt || "").localeCompare(String(a?.createdAt || "")),
  );
  return filterContactMessages(sorted, filters).map((message) => ({
    date: message?.createdAt ? formatDateTime(message.createdAt) : "",
    name: String(message?.name || ""),
    email: String(message?.email || ""),
    phone: String(message?.phone || ""),
    subject: String(message?.subject || ""),
    message: String(message?.message || ""),
    status: contactMessageStatus(message?.status),
  }));
}

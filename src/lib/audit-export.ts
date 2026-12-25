/**
 * Export del registro attività: colonne e righe del file CSV/XLSX con le
 * stesse voci della pagina /gestione/audit (data e ora, operatore, azione,
 * oggetto, dettaglio), ordinate dalla più recente. Funzione pura senza
 * accesso a Firestore, coperta dai test unitari.
 */

import type { ExportColumn, ExportRow } from "./exports";
import { formatDateTime } from "./utils";

export const AUDIT_COLUMNS: ExportColumn[] = [
  { header: "Data e ora", key: "when", width: 22 },
  { header: "Operatore", key: "actor", width: 24 },
  { header: "Azione", key: "action", width: 28 },
  { header: "Oggetto", key: "entity", width: 36 },
  { header: "Dettaglio", key: "detail", width: 60 },
];

/** Righe del registro ordinate dalla più recente, come nella pagina. */
export function sortAuditEntries(entries: any[]): any[] {
  return [...(entries || [])].sort((a, b) => String(b?.createdAt || "").localeCompare(String(a?.createdAt || "")));
}

/** Righe dell'export: tutte le righe caricate, non solo le prime mostrate a schermo. */
export function buildAuditExportRows(entries: any[]): ExportRow[] {
  return sortAuditEntries(entries).map((entry) => {
    const entityType = String(entry?.entityType || "").trim();
    const entityId = String(entry?.entityId || "").trim();
    const entity = [entityType || (entityId ? "—" : ""), entityId].filter(Boolean).join(" · ");
    return {
      when: formatDateTime(entry?.createdAt),
      actor: String(entry?.actorName || "").trim() || "Sistema",
      action: String(entry?.action || "").trim() || "—",
      entity: entity || "—",
      detail: String(entry?.summary || "").trim() || "—",
    };
  });
}

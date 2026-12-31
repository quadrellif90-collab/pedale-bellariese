/**
 * Export del registro rimborsi: colonne e righe del file CSV/XLSX con gli stessi
 * rimborsi filtrati per anno e stato della pagina /gestione/rimborsi, ordinati
 * dal più recente. Funzione pura senza accesso a Firestore.
 */

import type { ExportColumn, ExportRow } from "./exports";
import {
  filterReimbursementsForList,
  isReimbursementPaid,
  normalizeReimbursement,
  reimbursementStatusLabel,
  type ReimbursementFilters,
} from "./reimbursements";
import { formatDate } from "./utils";

export const REIMBURSEMENT_COLUMNS: ExportColumn[] = [
  { header: "Data", key: "date", width: 12 },
  { header: "Socio", key: "member", width: 24 },
  { header: "Causale", key: "description", width: 36 },
  { header: "Importo", key: "amount", width: 12, money: true },
  { header: "Metodo", key: "method", width: 14 },
  { header: "Note", key: "notes", width: 30 },
  { header: "Stato", key: "status", width: 16 },
];

/** Righe dell'export rimborsi: stessi filtri e ordinamento della pagina Rimborsi. */
export function buildReimbursementsExport(
  reimbursements: any[] = [],
  filters: ReimbursementFilters = {},
): ExportRow[] {
  return filterReimbursementsForList(reimbursements, filters).map((reimbursement) => {
    const row = normalizeReimbursement(reimbursement);
    const paid = isReimbursementPaid(row);
    return {
      date: row.date ? formatDate(row.date) : "",
      member: row.memberName,
      description: row.description,
      amount: Number(row.amountCents || 0) / 100,
      method: row.method,
      notes: row.notes,
      status: reimbursementStatusLabel(paid ? "rimborsato" : row.status),
    };
  });
}

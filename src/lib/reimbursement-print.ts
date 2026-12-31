/**
 * Stampa della distinta dei rimborsi filtrati: funzione pura che applica gli
 * stessi filtri per anno e stato della pagina Rimborsi e compone intestazione,
 * riepilogo, righe della tabella e totale per il foglio A4. Nessun accesso a
 * Firestore, coperta dai test unitari.
 */

import {
  filterReimbursementsForList,
  isReimbursementPaid,
  normalizeReimbursement,
  normalizeReimbursementFilters,
  reimbursementStatusLabel,
  summarizeReimbursements,
  type ReimbursementFilters,
} from "./reimbursements";
import { euro, formatDate } from "./utils";

export const REIMBURSEMENT_PRINT_NOTE = "Documento gestionale non fiscale";
const DEFAULT_CLUB_NAME = "Pedale Bellariese";

export type ReimbursementPrintRow = {
  id: string;
  date: string;
  member: string;
  description: string;
  method: string;
  status: string;
  amount: string;
};

export type ReimbursementPrint = {
  clubName: string;
  year: string;
  periodLabel: string;
  title: string;
  filterLabels: string[];
  toPay: string;
  paid: string;
  count: string;
  total: string;
  rows: ReimbursementPrintRow[];
  note: string;
};

/**
 * Compone i dati del foglio di stampa della distinta rimborsi: filtri
 * applicati, totale da rimborsare, totale rimborsato, numero rimborsi, righe
 * filtrate ordinate dal più recente e totale complessivo.
 */
export function buildReimbursementPrint(
  input: { reimbursements?: any[]; filters?: ReimbursementFilters; clubName?: string } = {},
): ReimbursementPrint {
  const filters = normalizeReimbursementFilters(input?.filters || {});
  const filtered = filterReimbursementsForList(input?.reimbursements || [], filters);
  const summary = summarizeReimbursements(filtered);
  const clubName = String(input?.clubName ?? "").trim() || DEFAULT_CLUB_NAME;
  const filterLabels: string[] = [];
  if (filters.year) filterLabels.push(`Anno ${filters.year}`);
  if (filters.status) filterLabels.push(`Stato ${reimbursementStatusLabel(filters.status)}`);

  return {
    clubName,
    year: filters.year,
    periodLabel: filters.year || "Tutti gli anni",
    title: `Distinta rimborsi – ${filters.year ? `anno ${filters.year}` : "tutti gli anni"}`,
    filterLabels,
    toPay: euro(summary.toPayCents),
    paid: euro(summary.paidCents),
    count: String(summary.count),
    total: euro(summary.toPayCents + summary.paidCents),
    rows: filtered.map((reimbursement) => {
      const row = normalizeReimbursement(reimbursement);
      const paid = isReimbursementPaid(row);
      return {
        id: String(reimbursement.id || ""),
        date: row.date ? formatDate(row.date) : "—",
        member: row.memberName || "—",
        description: row.description || "—",
        method: row.method || "—",
        status: reimbursementStatusLabel(paid ? "rimborsato" : row.status),
        amount: euro(row.amountCents),
      };
    }),
    note: REIMBURSEMENT_PRINT_NOTE,
  };
}

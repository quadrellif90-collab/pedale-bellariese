/**
 * Stampa del rendiconto annuale pubblico: funzione pura che riusa il report
 * pubblico (`buildPublicBalanceReport`) e compone titolo, riepilogo
 * Incassato/Spese/Saldo, righe delle spese per categoria e nota del club per
 * il foglio A4 in bianco e nero. Nessun accesso a Firestore.
 */

import type { PublicBalanceReport } from "./public-balance";
import { euro } from "./utils";

export const PUBLIC_BALANCE_PRINT_NOTE = "Documento non fiscale";
const DEFAULT_CLUB_NAME = "Pedale Bellariese";

export type PublicBalancePrintCategoryRow = {
  category: string;
  label: string;
  total: string;
  percent: string;
};

export type PublicBalancePrint = {
  available: boolean;
  clubName: string;
  year: string;
  title: string;
  income: string;
  expense: string;
  balance: string;
  negativeBalance: boolean;
  categories: PublicBalancePrintCategoryRow[];
  note: string;
  disclaimer: string;
};

function percentLabel(value: any): string {
  const n = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  return `${n}%`;
}

/** Compone i dati del foglio di stampa del rendiconto annuale pubblico. */
export function buildPublicBalancePrint(report: PublicBalanceReport): PublicBalancePrint {
  const available = Boolean(report?.available);
  const clubName = String(report?.clubName ?? "").trim() || DEFAULT_CLUB_NAME;
  const year = available ? String(report?.year ?? "").trim() : "";
  return {
    available,
    clubName,
    year,
    title: available && year ? `Rendiconto annuale – anno ${year}` : "Rendiconto annuale",
    income: available ? euro(report.incomeCents) : "",
    expense: available ? euro(report.expenseCents) : "",
    balance: available ? euro(report.balanceCents) : "",
    negativeBalance: available && Number(report?.balanceCents || 0) < 0,
    categories: available
      ? (report.categories || []).map((row) => ({
          category: row.category,
          label: row.label,
          total: euro(row.totalCents),
          percent: percentLabel(row.percent),
        }))
      : [],
    note: available ? String(report?.note ?? "").trim() : "",
    disclaimer: PUBLIC_BALANCE_PRINT_NOTE,
  };
}

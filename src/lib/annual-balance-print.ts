/**
 * Stampa del bilancio annuale: funzione pura che compone titolo, riepilogo
 * Incassato/Speso/Saldo, righe dei dodici mesi, spese per categoria e
 * confronto con l'anno precedente per il foglio A4 in bianco e nero. Nessun
 * accesso a Firestore, coperta dai test unitari.
 */

import type { AnnualBalance } from "./annual-balance";
import { euro } from "./utils";

export const ANNUAL_BALANCE_PRINT_NOTE = "Documento gestionale non fiscale";
const DEFAULT_CLUB_NAME = "Pedale Bellariese";

export type AnnualBalancePrintMonthRow = {
  month: string;
  income: string;
  expense: string;
  balance: string;
  negativeBalance: boolean;
};

export type AnnualBalancePrintCategoryRow = {
  category: string;
  label: string;
  count: number;
  total: string;
};

export type AnnualBalancePrintComparisonRow = {
  item: string;
  previous: string;
  current: string;
  delta: string;
  percent: string;
};

export type AnnualBalancePrint = {
  clubName: string;
  year: string;
  previousYear: string;
  title: string;
  income: string;
  expense: string;
  balance: string;
  negativeBalance: boolean;
  months: AnnualBalancePrintMonthRow[];
  categories: AnnualBalancePrintCategoryRow[];
  comparison: AnnualBalancePrintComparisonRow[];
  note: string;
};

function signedEuro(cents: number): string {
  const value = Number(cents || 0);
  return `${value > 0 ? "+" : ""}${euro(value)}`;
}

function signedPercent(value: number | null): string {
  if (value === null || value === undefined) return "—";
  return `${value > 0 ? "+" : ""}${value}%`;
}

/**
 * Compone i dati del foglio di stampa del bilancio annuale: intestazione,
 * riepilogo, dodici mesi, categorie di spesa e confronto con l'anno prima.
 */
export function buildAnnualBalancePrint(input: { balance: AnnualBalance; clubName?: string }): AnnualBalancePrint {
  const balance = input.balance;
  const clubName = String(input?.clubName ?? "").trim() || DEFAULT_CLUB_NAME;
  return {
    clubName,
    year: balance.year,
    previousYear: balance.previousYear,
    title: `Bilancio incassi e spese – anno ${balance.year}`,
    income: euro(balance.incomeCents),
    expense: euro(balance.expenseCents),
    balance: euro(balance.balanceCents),
    negativeBalance: Number(balance.balanceCents || 0) < 0,
    months: (balance.months || []).map((month) => ({
      month: month.monthLabel,
      income: euro(month.incomeCents),
      expense: euro(month.expenseCents),
      balance: euro(month.balanceCents),
      negativeBalance: Number(month.balanceCents || 0) < 0,
    })),
    categories: (balance.expenseCategories || []).map((row) => ({
      category: row.category,
      label: row.label,
      count: row.count,
      total: euro(row.totalCents),
    })),
    comparison: [
      {
        item: "Incassato",
        previous: euro(balance.previous.incomeCents),
        current: euro(balance.incomeCents),
        delta: signedEuro(balance.comparison.incomeDeltaCents),
        percent: signedPercent(balance.comparison.incomeDeltaPercent),
      },
      {
        item: "Spese",
        previous: euro(balance.previous.expenseCents),
        current: euro(balance.expenseCents),
        delta: signedEuro(balance.comparison.expenseDeltaCents),
        percent: signedPercent(balance.comparison.expenseDeltaPercent),
      },
      {
        item: "Saldo",
        previous: euro(balance.previous.balanceCents),
        current: euro(balance.balanceCents),
        delta: signedEuro(balance.comparison.balanceDeltaCents),
        percent: signedPercent(balance.comparison.balanceDeltaPercent),
      },
    ],
    note: ANNUAL_BALANCE_PRINT_NOTE,
  };
}

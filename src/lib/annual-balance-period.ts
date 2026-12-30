/**
 * Periodo dell'anno (dal mese al mese) per filtrare il bilancio: funzioni pure
 * senza accesso a Firestore. I mesi sono numeri da 1 (gennaio) a 12 (dicembre).
 */

import { PAYMENT_SUMMARY_MONTHS } from "./payment-summary";

export type BalancePeriod = {
  fromMonth: number;
  toMonth: number;
};

export const DEFAULT_BALANCE_PERIOD: BalancePeriod = { fromMonth: 1, toMonth: 12 };

function parseMonth(value: any): number | null {
  if (value === null || value === undefined || value === "") return null;
  const month = Number(value);
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  return month;
}

/**
 * Normalizza i mesi «Dal mese» e «Al mese»: predefiniti gennaio e dicembre,
 * valori mancanti o non validi sostituiti con il predefinito e intervallo
 * invertito raddrizzato dal mese più basso a quello più alto.
 */
export function normalizeBalancePeriod(fromMonth?: any, toMonth?: any): BalancePeriod {
  const from = parseMonth(fromMonth) ?? DEFAULT_BALANCE_PERIOD.fromMonth;
  const to = parseMonth(toMonth) ?? DEFAULT_BALANCE_PERIOD.toMonth;
  if (from > to) return { fromMonth: to, toMonth: from };
  return { fromMonth: from, toMonth: to };
}

/** Vero se il mese (1–12) è compreso nel periodo scelto. */
export function monthInBalancePeriod(month: any, fromMonth?: any, toMonth?: any): boolean {
  const value = parseMonth(month);
  if (value === null) return false;
  const period = normalizeBalancePeriod(fromMonth, toMonth);
  return value >= period.fromMonth && value <= period.toMonth;
}

/** Etichetta del periodo per intestazioni e stati vuoti («Gennaio – Marzo»). */
export function balancePeriodLabel(fromMonth?: any, toMonth?: any): string {
  const period = normalizeBalancePeriod(fromMonth, toMonth);
  const from = PAYMENT_SUMMARY_MONTHS[period.fromMonth - 1];
  const to = PAYMENT_SUMMARY_MONTHS[period.toMonth - 1];
  return period.fromMonth === period.toMonth ? from : `${from} – ${to}`;
}

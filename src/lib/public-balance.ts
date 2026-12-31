/**
 * Rendiconto annuale pubblico (/trasparenza): impostazioni dell'opzione
 * «Rendiconto pubblico» e composizione dei dati aggregati da pubblicare,
 * senza dati personali. Funzioni pure senza accesso a Firestore.
 */

import { availableBalanceYears, buildAnnualBalance } from "./annual-balance";
import type { ExpenseCategory } from "./expenses";

export const PUBLIC_BALANCE_TITLE = "Rendiconto annuale";
export const PUBLIC_BALANCE_UNAVAILABLE = "Rendiconto non disponibile";
const DEFAULT_CLUB_NAME = "Pedale Bellariese";

export type PublicBalanceSettings = {
  enabled: boolean;
  note: string;
};

export type PublicBalanceCategory = {
  category: ExpenseCategory;
  label: string;
  totalCents: number;
  percent: number;
};

export type PublicBalanceReport = {
  available: boolean;
  enabled: boolean;
  clubName: string;
  title: string;
  year: string;
  years: string[];
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
  negativeBalance: boolean;
  categories: PublicBalanceCategory[];
  note: string;
};

export type PublicBalanceInput = {
  enabled?: any;
  note?: any;
  year?: any;
  primaNotaRows?: any[];
  expenses?: any[];
  clubName?: any;
  today?: string;
};

function truthyFlag(value: any): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  const raw = String(value ?? "").trim().toLowerCase();
  return ["true", "on", "1", "yes", "si", "sì"].includes(raw);
}

/** Normalizza l'opzione «Rendiconto pubblico»: spenta di default, nota senza spazi esterni. */
export function normalizePublicBalanceSettings(input: any = {}): PublicBalanceSettings {
  const source = input && typeof input === "object" ? input : {};
  return {
    enabled: truthyFlag(source.public_balance_enabled ?? source.enabled ?? false),
    note: String(source.public_balance_note ?? source.note ?? "").trim(),
  };
}

function cleanYear(value: any): string {
  const raw = String(value ?? "").trim();
  if (!/^\d{4}$/.test(raw)) return "";
  const year = Number(raw);
  return year >= 2000 && year <= 2100 ? raw : "";
}

function unavailableReport(input: { enabled: boolean; clubName: string; note: string }): PublicBalanceReport {
  return {
    available: false,
    enabled: input.enabled,
    clubName: input.clubName,
    title: PUBLIC_BALANCE_TITLE,
    year: "",
    years: [],
    incomeCents: 0,
    expenseCents: 0,
    balanceCents: 0,
    negativeBalance: false,
    categories: [],
    note: input.note,
  };
}

/**
 * Compone il rendiconto pubblico dell'anno scelto: incassi dalla prima nota,
 * spese, saldo e spese per categoria con percentuale, senza righe o dati
 * personali. Resta non disponibile se l'opzione è spenta o non ci sono dati.
 */
export function buildPublicBalanceReport(input: PublicBalanceInput = {}): PublicBalanceReport {
  const settings = normalizePublicBalanceSettings({ enabled: input?.enabled, note: input?.note });
  const clubName = String(input?.clubName ?? "").trim() || DEFAULT_CLUB_NAME;
  const base = { enabled: settings.enabled, clubName, note: settings.note };
  if (!settings.enabled) return unavailableReport(base);
  const primaNotaRows = input?.primaNotaRows || [];
  const expenses = input?.expenses || [];
  const years = availableBalanceYears(primaNotaRows, expenses, "", "");
  if (!years.length) return unavailableReport(base);
  const requested = cleanYear(input?.year);
  const year = requested && years.includes(requested) ? requested : years[0];
  const balance = buildAnnualBalance({
    year,
    primaNotaRows,
    expenses,
    today: input?.today,
  });
  const categories: PublicBalanceCategory[] = (balance.expenseCategories || []).map((row) => ({
    category: row.category,
    label: row.label,
    totalCents: row.totalCents,
    percent: balance.expenseCents > 0 ? Math.round((row.totalCents / balance.expenseCents) * 100) : 0,
  }));
  return {
    available: true,
    ...base,
    title: PUBLIC_BALANCE_TITLE,
    year,
    years,
    incomeCents: balance.incomeCents,
    expenseCents: balance.expenseCents,
    balanceCents: balance.balanceCents,
    negativeBalance: balance.balanceCents < 0,
    categories,
    note: settings.note,
  };
}

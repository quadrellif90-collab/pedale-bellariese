/**
 * Bilancio annuale inviato agli amministratori: impostazioni (opzione in
 * `settings/reminders`), anno riepilogato, composizione del messaggio e
 * destinatari con permesso `settings.manage`. Funzioni pure senza accesso a
 * Firestore; riusa il calcolo del bilancio annuale e i destinatari del
 * riepilogo mensile spese.
 */

import { buildAnnualBalance, type AnnualBalance } from "./annual-balance";
import {
  resolveExpenseDigestRecipients,
  type ExpenseDigestRecipient,
  type ResolveExpenseDigestRecipientsInput,
} from "./expense-digest";
import { euro, todayInRome } from "./utils";

export const ANNUAL_BALANCE_DIGEST_RULE = "bilancio_annuale_digest";
export const ANNUAL_BALANCE_DIGEST_PERMISSION = "settings.manage";

export type AnnualBalanceDigestSettings = { enabled: boolean };

export const DEFAULT_ANNUAL_BALANCE_DIGEST_SETTINGS: AnnualBalanceDigestSettings = { enabled: false };

function truthyFlag(value: any): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  const raw = String(value ?? "").trim().toLowerCase();
  return raw === "true" || raw === "on" || raw === "1" || raw === "yes" || raw === "si" || raw === "sì";
}

/** Normalizza l'opzione «Bilancio annuale» (predefinito spento). */
export function normalizeAnnualBalanceDigestSettings(raw: any = {}): AnnualBalanceDigestSettings {
  const source = raw && typeof raw === "object" ? raw : {};
  const value = source.annual_balance_digest ?? source.enabled ?? false;
  return { enabled: truthyFlag(value) };
}

function cleanYmd(value: any): string {
  const raw = String(value ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "";
  const [y, m, d] = raw.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "";
  return raw;
}

/** Vero se il bilancio annuale è dovuto oggi: opzione attiva e primo gennaio. */
export function annualBalanceDigestDue(settings: AnnualBalanceDigestSettings, today = todayInRome()): boolean {
  if (!settings || settings.enabled !== true) return false;
  const day = cleanYmd(today);
  return Boolean(day) && day.slice(5, 10) === "01-01";
}

/** Anno riepilogato (`AAAA`) il primo gennaio: l'anno precedente a una data `YYYY-MM-DD`. */
export function previousYearKey(ymd: string): string {
  const day = cleanYmd(ymd);
  if (!day) return "";
  return String(Number(day.slice(0, 4)) - 1);
}

export type AnnualBalanceDigestInput = {
  year?: any;
  primaNotaRows?: any[];
  expenses?: any[];
  today?: string;
};

/** Costruisce il bilancio annuale da riepilogare riutilizzando `buildAnnualBalance`. */
export function buildAnnualBalanceDigest(input: AnnualBalanceDigestInput = {}): AnnualBalance {
  return buildAnnualBalance({
    year: input?.year,
    primaNotaRows: input?.primaNotaRows || [],
    expenses: input?.expenses || [],
    today: input?.today,
  });
}

/** Destinatari del bilancio annuale: utenti con permesso `settings.manage`, deduplicati per email. */
export function resolveAnnualBalanceDigestRecipients(
  input: ResolveExpenseDigestRecipientsInput = {},
): ExpenseDigestRecipient[] {
  return resolveExpenseDigestRecipients(input);
}

export type AnnualBalanceDigestMessage = {
  title: string;
  subject: string;
  bodyMd: string;
  year: string;
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
};

function signedEuro(cents: number): string {
  const value = Number(cents || 0);
  return `${value > 0 ? "+" : ""}${euro(value)}`;
}

function signedPercent(value: number | null): string {
  if (value === null) return "—";
  return `${value > 0 ? "+" : ""}${value}%`;
}

function movementsLabel(count: number): string {
  return `${count} ${count === 1 ? "movimento" : "movimenti"}`;
}

/** Compone titolo, oggetto e testo Markdown del bilancio annuale. */
export function buildAnnualBalanceDigestMessage(input: { balance: AnnualBalance }): AnnualBalanceDigestMessage {
  const balance = input.balance;
  const title = "Bilancio annuale";
  const subject = `Pedale Bellariese · bilancio annuale ${balance.year}`;
  const parts: string[] = [
    `Ecco il bilancio annuale di **${balance.year}** (incassi dalla prima nota e spese registrate).`,
    `- **Incassato:** ${euro(balance.incomeCents)}\n- **Spese:** ${euro(balance.expenseCents)}\n- **Saldo:** ${euro(balance.balanceCents)}`,
  ];
  if (balance.expenseCategories.length) {
    const lines = balance.expenseCategories.map(
      (row) => `- **${row.label}** — ${euro(row.totalCents)} (${movementsLabel(row.count)})`,
    );
    parts.push(`## Spese per categoria\n\n${lines.join("\n")}`);
  } else {
    parts.push(`## Spese per categoria\n\nNessuna spesa registrata nel ${balance.year}.`);
  }
  const comparisonLines = [
    `- **Incassato:** ${euro(balance.previous.incomeCents)} → ${euro(balance.incomeCents)} (${signedEuro(balance.comparison.incomeDeltaCents)} · ${signedPercent(balance.comparison.incomeDeltaPercent)})`,
    `- **Spese:** ${euro(balance.previous.expenseCents)} → ${euro(balance.expenseCents)} (${signedEuro(balance.comparison.expenseDeltaCents)} · ${signedPercent(balance.comparison.expenseDeltaPercent)})`,
    `- **Saldo:** ${euro(balance.previous.balanceCents)} → ${euro(balance.balanceCents)} (${signedEuro(balance.comparison.balanceDeltaCents)} · ${signedPercent(balance.comparison.balanceDeltaPercent)})`,
  ];
  parts.push(`## Confronto con il ${balance.previousYear}\n\n${comparisonLines.join("\n")}`);
  parts.push("[Apri Bilancio](/gestione/pagamenti/bilancio)");
  return {
    title,
    subject,
    bodyMd: parts.join("\n\n"),
    year: balance.year,
    incomeCents: balance.incomeCents,
    expenseCents: balance.expenseCents,
    balanceCents: balance.balanceCents,
  };
}

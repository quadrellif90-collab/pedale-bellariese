/**
 * Export dei nuclei familiari: colonne e righe del file CSV/XLSX con i nuclei
 * familiari della stagione scelta, i tutori con i rispettivi contatti, i minori
 * collegati e il riepilogo dovuto/pagato/saldo. Funzioni pure senza accesso a
 * Firestore, coperta dai test unitari.
 */

import type { ExportColumn, ExportRow } from "./exports";
import { buildFamilyHouseholds, type FamilyGuardian, type FamilyHouseholdsInput } from "./families";
import { isValidSeasonYear } from "./seasons";

export const FAMILY_COLUMNS: ExportColumn[] = [
  { header: "Stagione", key: "seasonYear", width: 10 },
  { header: "Tutore", key: "guardianName", width: 24 },
  { header: "Email tutore", key: "guardianEmail", width: 28 },
  { header: "Telefono tutore", key: "guardianPhone", width: 16 },
  { header: "Altri tutori", key: "otherGuardians", width: 36 },
  { header: "Minori collegati", key: "minors", width: 36 },
  { header: "Dovuto", key: "due", width: 12, money: true },
  { header: "Pagato", key: "paid", width: 12, money: true },
  { header: "Saldo", key: "balance", width: 12, money: true },
];

/** Tutore con i contatti disponibili, in una riga leggibile per il foglio. */
export function formatFamilyGuardian(guardian: Partial<FamilyGuardian> | null | undefined): string {
  const name = String(guardian?.name || "").trim() || "Tutore";
  const contacts = [guardian?.email, guardian?.phone]
    .map((value) => String(value ?? "").trim())
    .filter(Boolean)
    .join(", ");
  return contacts ? `${name} (${contacts})` : name;
}

/**
 * Righe dell'export famiglie: una riga per nucleo familiare della stagione
 * scelta, con il tutore principale (o il primo tutore), gli altri tutori con i
 * contatti, i minori collegati e i totali in euro di dovuto, pagato e saldo.
 */
export function buildFamiliesExport(input: FamilyHouseholdsInput = {}): ExportRow[] {
  const seasonYear = isValidSeasonYear(input?.seasonYear) ? Math.trunc(Number(input.seasonYear)) : 0;
  const households = buildFamilyHouseholds({ ...input, seasonYear });
  return households.map((household) => {
    const primaryIndex = household.guardians.findIndex((guardian) => guardian.primary);
    const mainIndex = primaryIndex >= 0 ? primaryIndex : 0;
    const main = household.guardians[mainIndex] || null;
    const otherGuardians = household.guardians
      .filter((_, index) => index !== mainIndex)
      .map(formatFamilyGuardian)
      .filter(Boolean)
      .join("; ");
    return {
      seasonYear: seasonYear ? String(seasonYear) : "",
      guardianName: main?.name || "",
      guardianEmail: main?.email || "",
      guardianPhone: main?.phone || "",
      otherGuardians,
      minors: household.members.map((member) => member.name).join("; "),
      due: household.dueCents / 100,
      paid: household.paidCents / 100,
      balance: household.balanceCents / 100,
    };
  });
}

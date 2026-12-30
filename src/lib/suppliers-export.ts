/**
 * Export dell'anagrafica fornitori: colonne e righe del file CSV/XLSX con gli
 * stessi dati e filtri (testo e stato) della pagina /gestione/fornitori
 * (anagrafica, stato attivo, totale speso e numero movimenti). Funzione pura
 * senza accesso a Firestore.
 */

import type { ExportColumn, ExportRow } from "./exports";
import { buildSupplierSummaries, filterSuppliersForList, type SupplierFilters } from "./suppliers";

export const SUPPLIER_COLUMNS: ExportColumn[] = [
  { header: "Ragione sociale", key: "name", width: 28 },
  { header: "Referente", key: "contactName", width: 22 },
  { header: "Email", key: "email", width: 28 },
  { header: "Telefono", key: "phone", width: 16 },
  { header: "P.IVA/CF", key: "taxId", width: 18 },
  { header: "IBAN", key: "iban", width: 30 },
  { header: "Note", key: "notes", width: 32 },
  { header: "Attivo", key: "active", width: 10 },
  { header: "Totale speso", key: "spent", width: 14, money: true },
  { header: "Movimenti", key: "expenseCount", width: 12 },
];

/** Righe dell'export fornitori: anagrafica registrata filtrata, con stato attivo, totale speso e movimenti. */
export function buildSuppliersExport(
  suppliers: any[] = [],
  expenses: any[] = [],
  filters: SupplierFilters = {},
): ExportRow[] {
  return filterSuppliersForList(buildSupplierSummaries(suppliers, expenses), filters).map((row) => ({
    name: row.name,
    contactName: row.contactName,
    email: row.email,
    phone: row.phone,
    taxId: row.taxId,
    iban: row.iban,
    notes: row.notes,
    active: row.active ? "Sì" : "No",
    spent: row.spentCents / 100,
    expenseCount: row.expenseCount,
  }));
}

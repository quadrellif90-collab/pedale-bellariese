/**
 * Anagrafica fornitori del club: normalizzazione dei campi, chiave di
 * confronto senza distinzione maiuscole/minuscole, riepilogo delle spese per
 * fornitore registrato e opzioni dei fornitori nei moduli. Funzioni pure senza
 * accesso a Firestore.
 */

export type NormalizedSupplier = {
  name: string;
  contactName: string;
  email: string;
  phone: string;
  taxId: string;
  iban: string;
  notes: string;
  active: boolean;
};

export type SupplierSummary = NormalizedSupplier & {
  id: string;
  key: string;
  spentCents: number;
  expenseCount: number;
};

function cleanText(...values: any[]): string {
  for (const value of values) {
    const text = String(value ?? "").trim().replace(/\s+/g, " ");
    if (text) return text;
  }
  return "";
}

function cleanMultiline(...values: any[]): string {
  for (const value of values) {
    const text = String(value ?? "").trim();
    if (text) return text;
  }
  return "";
}

function cleanActive(value: any): boolean {
  if (value === undefined || value === null || value === "") return true;
  if (typeof value === "boolean") return value;
  const raw = String(value).trim().toLowerCase();
  if (["0", "false", "no", "off"].includes(raw)) return false;
  if (["1", "true", "si", "sì", "yes", "on"].includes(raw)) return true;
  return true;
}

function expenseAmountCents(expense: any): number {
  const value = Number(expense?.amountCents ?? expense?.amount_cents ?? 0);
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

/** Chiave di confronto del nome fornitore: senza spazi esterni e senza distinzione maiuscole/minuscole. */
export function supplierKey(value: any): string {
  return String(value ?? "").trim().toLowerCase();
}

/**
 * Normalizza i dati di un fornitore accettando campi camelCase o snake_case:
 * spazi esterni rimossi, P.IVA/CF in maiuscolo senza spazi, IBAN in maiuscolo
 * senza spazi, email in minuscolo e `active` vero quando non specificato.
 */
export function normalizeSupplier(input: any = {}): NormalizedSupplier {
  const source = input && typeof input === "object" ? input : {};
  const activeRaw = source.active !== undefined ? source.active : source.attivo;
  return {
    name: cleanText(source.name, source.ragioneSociale, source.ragione_sociale),
    contactName: cleanText(source.contactName, source.contact_name, source.referente),
    email: cleanText(source.email).toLowerCase(),
    phone: cleanText(source.phone, source.telefono),
    taxId: cleanText(source.taxId, source.tax_id, source.partitaIva, source.codiceFiscale).toUpperCase().replace(/\s+/g, ""),
    iban: cleanText(source.iban).toUpperCase().replace(/\s+/g, ""),
    notes: cleanMultiline(source.notes, source.note),
    active: cleanActive(activeRaw),
  };
}

/**
 * Unisce i fornitori registrati con i totali spesi nelle spese (confronto per
 * nome senza distinzione maiuscole/minuscole), ordinati per ragione sociale.
 */
export function buildSupplierSummaries(suppliers: any[] = [], expenses: any[] = []): SupplierSummary[] {
  const totals = new Map<string, { totalCents: number; count: number }>();
  for (const expense of expenses || []) {
    if (!expense) continue;
    const key = supplierKey(expense?.supplier);
    if (!key) continue;
    const row = totals.get(key) || { totalCents: 0, count: 0 };
    row.totalCents += expenseAmountCents(expense);
    row.count += 1;
    totals.set(key, row);
  }
  const rows: SupplierSummary[] = [];
  const seen = new Set<string>();
  for (const supplier of suppliers || []) {
    if (!supplier) continue;
    const normalized = normalizeSupplier(supplier);
    const key = supplierKey(normalized.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const total = totals.get(key);
    rows.push({
      id: String(supplier.id || ""),
      key,
      ...normalized,
      spentCents: total ? total.totalCents : 0,
      expenseCount: total ? total.count : 0,
    });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name, "it"));
}

/**
 * Fornitori disponibili nei filtri delle spese: nomi dell'anagrafica, nomi
 * presenti nelle spese e fornitore selezionato, senza duplicati maiuscole o
 * minuscole e in ordine alfabetico.
 */
export function supplierFilterOptions(
  suppliers: any[] = [],
  expenses: any[] = [],
  selectedSupplier: any = "",
): string[] {
  const byKey = new Map<string, string>();
  const add = (value: any) => {
    const name = cleanText(value);
    if (!name) return;
    const key = supplierKey(name);
    if (!byKey.has(key)) byKey.set(key, name);
  };
  for (const supplier of suppliers || []) add(normalizeSupplier(supplier).name);
  for (const expense of expenses || []) add(expense?.supplier);
  add(selectedSupplier);
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, "it"));
}

/** Ragioni sociali dei fornitori attivi da proporre nel campo fornitore delle spese. */
export function activeSupplierNames(suppliers: any[] = []): string[] {
  const byKey = new Map<string, string>();
  for (const supplier of suppliers || []) {
    if (!supplier) continue;
    const normalized = normalizeSupplier(supplier);
    if (!normalized.active || !normalized.name) continue;
    const key = supplierKey(normalized.name);
    if (!byKey.has(key)) byKey.set(key, normalized.name);
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, "it"));
}

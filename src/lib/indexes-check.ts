/**
 * Confronto fra gli indici composti attesi in `supabase/migrations (indici)` e quelli
 * presenti sul progetto Supabase. Funzioni pure: nessuna rete né credenziali.
 *
 * Le voci a campo singolo non si confrontano: database le crea da solo.
 */

export type WantedIndex = { collectionGroup: string; signature: string; label: string };
export type ActiveIndex = { collectionGroup: string; signature: string; ready: boolean };
export type IndexesComparison = { expected: number; ready: number; pending: string[] };

/** Firma stabile del singolo campo: nome più ordine (o tipo di array). */
export function indexFieldSignature(field: any): string {
  const path = String(field?.fieldPath || "").trim();
  if (!path) return "";
  // database aggiunge sempre `__name__` come ultimo campo degli indici composti:
  // non fa parte della definizione nei file del repository, quindi si ignora.
  if (path === "__name__") return "";
  if (field?.order) return `${path}:${String(field.order).toUpperCase()}`;
  if (field?.arrayConfig) return `${path}:${String(field.arrayConfig).toUpperCase()}`;
  return path;
}

/** Firma stabile di un indice: ambito e campi nell'ordine dichiarato. */
export function indexSignature(index: any): string {
  const scope = String(index?.queryScope || "COLLECTION").toUpperCase();
  const fields = (Array.isArray(index?.fields) ? index.fields : [])
    .map(indexFieldSignature)
    .filter(Boolean)
    .join(",");
  return `${scope}|${fields}`;
}

function indexLabel(index: any): string {
  const fields = (Array.isArray(index?.fields) ? index.fields : [])
    .map((field: any) => String(field?.fieldPath || ""))
    .filter(Boolean)
    .join("+");
  return `${String(index?.collectionGroup || "")} (${fields || "campi"})`;
}

/** Indici composti attesi dal file del repository. */
export function parseWantedIndexes(raw: string | undefined): { wanted: WantedIndex[]; error: string } {
  if (!raw) return { wanted: [], error: "supabase/migrations (indici) non leggibile." };
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { wanted: [], error: "supabase/migrations (indici) non è un JSON valido." };
  }
  const wanted: WantedIndex[] = [];
  for (const index of Array.isArray(parsed?.indexes) ? parsed.indexes : []) {
    const collectionGroup = String(index?.collectionGroup || "").trim();
    const fields = Array.isArray(index?.fields) ? index.fields : [];
    if (!collectionGroup || fields.length < 2) continue;
    wanted.push({ collectionGroup, signature: indexSignature(index), label: indexLabel(index) });
  }
  return { wanted, error: "" };
}

/** Conta gli indici pronti (READY); gli altri risultano mancanti o in costruzione. */
export function compareIndexes(wanted: WantedIndex[], active: ActiveIndex[]): IndexesComparison {
  const ready = new Set(active.filter((index) => index.ready).map((index) => `${index.collectionGroup}|${index.signature}`));
  const pending: string[] = [];
  let done = 0;
  for (const want of wanted) {
    if (ready.has(`${want.collectionGroup}|${want.signature}`)) done += 1;
    else pending.push(want.label);
  }
  return { expected: wanted.length, ready: done, pending };
}

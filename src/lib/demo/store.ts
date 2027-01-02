import "server-only";
import { randomUUID } from "node:crypto";
import { applyFilters, normalizeValue, sortRows, type WhereFilter } from "@/lib/supabase/documents";
import { demoSeed, demoEmptySeed, type DemoDoc } from "./seed";

/**
 * Store demo in memoria: stessa interfaccia sb* dell'adapter Supabase,
 * seed fittizio, nessuna rete, nessun dato reale. Si azzera a ogni riavvio.
 * Solo sviluppo locale (guard in src/lib/backend.ts).
 */
type Store = Map<string, Map<string, DemoDoc>>;
const globalStore = globalThis as any;
function store(): Store {
  if (!globalStore.__pedaleDemoStore) {
    const s: Store = new Map();
    for (const [collection, docs] of Object.entries(process.env.DEMO_EMPTY==="1"?demoEmptySeed():demoSeed())) {
      s.set(collection, new Map(docs.map((doc) => [doc.id, structuredClone(doc)])));
    }
    globalStore.__pedaleDemoStore = s;
  }
  return globalStore.__pedaleDemoStore;
}
function col(collection: string): Map<string, DemoDoc> {
  const s = store();
  if (!s.has(collection)) s.set(collection, new Map());
  return s.get(collection)!;
}
const clone = <T,>(v: T): T => structuredClone(v);

export async function sbGetDoc<T = any>(collection: string, id: string): Promise<(T & { id: string }) | null> {
  const doc = col(collection).get(id);
  return doc ? (clone(doc) as any) : null;
}
export async function sbSetDoc(collection: string, id: string, data: any, merge = false): Promise<void> {
  const now = new Date().toISOString();
  const current = col(collection).get(id);
  const base = merge && current ? { ...current } : {};
  const { id: _drop, ...rest } = base as any;
  col(collection).set(id, { ...rest, ...normalizeValue(data, rest), id, createdAt: rest.createdAt || data?.createdAt || now, updatedAt: now });
}
export async function sbCreateDoc(collection: string, data: any, id?: string): Promise<string> {
  const docId = id || randomUUID().replace(/-/g, "").slice(0, 20);
  await sbSetDoc(collection, docId, data);
  return docId;
}
export async function sbUpdateDoc(collection: string, id: string, data: any): Promise<void> {
  if (!col(collection).has(id)) throw new Error(`Documento non trovato: ${collection}/${id}`);
  await sbSetDoc(collection, id, data, true);
}
export async function sbDeleteDoc(collection: string, id: string): Promise<void> {
  col(collection).delete(id);
}
export async function sbUpsertDoc(collection: string, id: string, data: any): Promise<void> {
  await sbSetDoc(collection, id, data, col(collection).has(id));
}
export async function sbListDocs<T = any>(collection: string, filters: WhereFilter[] = [], order: [string, "asc" | "desc"] | null = null, limitCount: number | null = null): Promise<Array<T & { id: string }>> {
  let rows = [...col(collection).values()].map(clone) as any[];
  rows = applyFilters(rows, filters);
  rows = sortRows(rows, order);
  return limitCount ? rows.slice(0, limitCount) : rows;
}
export async function sbListAllDocs<T = any>(collection: string, filters: WhereFilter[] = [], order: [string, "asc" | "desc"] | null = null, maxDocs = 5000): Promise<Array<T & { id: string }>> {
  return (await sbListDocs<T>(collection, filters, order, null)).slice(0, maxDocs);
}
export async function sbCountDocs(collection: string, filters: WhereFilter[] = []): Promise<number> {
  return (await sbListDocs(collection, filters)).length;
}
export async function sbGetSetting<T = any>(path: string, fallback: T): Promise<T> {
  const doc = await sbGetDoc("settings", path);
  return (doc as any)?.value ?? fallback;
}
export async function sbSetSetting(path: string, data: any): Promise<void> {
  await sbSetDoc("settings", path, { value: normalizeValue(data) }, true);
}
export type SbOp = { op: "set" | "create" | "update" | "delete"; collection: string; id: string; data?: any; merge?: boolean; guardUpdatedAt?: string | null };
export async function sbApplyOps(ops: SbOp[]): Promise<number> {
  // Validazione completa prima di applicare: tutto o niente anche in demo.
  for (const op of ops) {
    const current = col(op.collection).get(op.id);
    if (op.guardUpdatedAt && (!current || current.updatedAt !== op.guardUpdatedAt)) throw new Error(`conflitto di versione su ${op.collection}/${op.id}`);
    if (op.op === "create" && current) throw new Error(`documento gia esistente ${op.collection}/${op.id}`);
    if ((op.op === "update" || op.op === "delete") && !current) throw new Error(`documento non trovato ${op.collection}/${op.id}`);
  }
  for (const op of ops) {
    if (op.op === "delete") await sbDeleteDoc(op.collection, op.id);
    else if (op.op === "create") await sbCreateDoc(op.collection, op.data, op.id);
    else if (op.op === "update") await sbUpdateDoc(op.collection, op.id, op.data);
    else await sbSetDoc(op.collection, op.id, op.data, Boolean(op.merge));
  }
  return ops.length;
}
export function demoCounts(): Record<string, number> {
  return Object.fromEntries([...store().entries()].map(([k, v]) => [k, v.size]));
}

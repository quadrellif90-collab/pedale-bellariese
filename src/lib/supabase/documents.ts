import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { supabaseSecretKey, supabaseUrl } from "./config";

/**
 * Adapter documenti su Postgres/Supabase: stessa semantica generica di
 * `src/lib/firebase/firestore.ts` (collection/id/data JSONB), accesso solo
 * server con service role. Filtri/ordinamento applicati in JS dopo la lettura
 * della collezione (scala club: centinaia di documenti; Postgres non ha la
 * quota letture Firestore). Ottimizzazione futura: push-down JSONB.
 */
export type WhereFilter = [string, "<" | "<=" | "==" | ">=" | ">" | "array-contains" | "array-contains-any" | "in" | "not-in", any];
export type Doc<T = any> = T & { id: string };

let client: SupabaseClient | null = null;
export function supabaseAdmin(): SupabaseClient {
  if (client) return client;
  const key = supabaseSecretKey();
  if (!key) throw new Error("SUPABASE_SECRET_KEY (o SUPABASE_SERVICE_ROLE_KEY) non configurata sul server.");
  client = createClient(supabaseUrl(), key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}
/** Iniezione per i test unitari (mock). */
export function __setSupabaseAdminForTest(c: SupabaseClient | null) { client = c; }

const DELETE = Symbol("delete-field");

/** Normalizza valori Firestore (Timestamp, Date, FieldValue) in JSON. */
export function normalizeValue(value: any, current?: any): any {
  if (value === null || value === undefined) return value ?? null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    if (typeof value.toDate === "function") return value.toDate().toISOString();
    if (typeof value._seconds === "number") return new Date(value._seconds * 1000).toISOString();
    const method = value._methodName;
    if (method === "serverTimestamp") return new Date().toISOString();
    if (method === "delete") return DELETE;
    if (method === "increment") return (Number(current) || 0) + Number(value._operand || 0);
    if (method === "arrayUnion") {
      const base = Array.isArray(current) ? [...current] : [];
      for (const el of value._elements || []) if (!base.includes(el)) base.push(el);
      return base;
    }
    if (method === "arrayRemove") {
      const base = Array.isArray(current) ? current : [];
      return base.filter((el: any) => !(value._elements || []).includes(el));
    }
    if (Array.isArray(value)) return value.map((v) => normalizeValue(v));
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      const n = normalizeValue(v, current?.[k]);
      if (n !== DELETE) out[k] = n;
    }
    return out;
  }
  return value;
}

export function applyFilters<T extends Record<string, any>>(rows: T[], filters: WhereFilter[]): T[] {
  return rows.filter((row) => filters.every(([field, op, value]) => {
    const v = row[field];
    switch (op) {
      case "==": return v === value;
      case "<": return v < value;
      case "<=": return v <= value;
      case ">": return v > value;
      case ">=": return v >= value;
      case "array-contains": return Array.isArray(v) && v.includes(value);
      case "array-contains-any": return Array.isArray(v) && (value as any[]).some((x) => v.includes(x));
      case "in": return (value as any[]).includes(v);
      case "not-in": return !(value as any[]).includes(v);
      default: return false;
    }
  }));
}

export function sortRows<T extends Record<string, any>>(rows: T[], order: [string, "asc" | "desc"] | null): T[] {
  if (!order) return rows;
  const [field, dir] = order;
  return [...rows].sort((a, b) => {
    const x = a[field], y = b[field];
    if (x === y) return 0;
    if (x === undefined || x === null) return 1;
    if (y === undefined || y === null) return -1;
    return (x < y ? -1 : 1) * (dir === "desc" ? -1 : 1);
  });
}

function check(error: any) { if (error) throw new Error(`Supabase documenti: ${error.message || error}`); }

export async function sbGetDoc<T = any>(collection: string, id: string): Promise<Doc<T> | null> {
  const { data, error } = await supabaseAdmin().from("documents").select("id,data").eq("collection", collection).eq("id", id).maybeSingle();
  check(error);
  return data ? ({ id: data.id, ...(data.data as object) } as Doc<T>) : null;
}

async function writeRow(collection: string, id: string, data: Record<string, any>) {
  const { error } = await supabaseAdmin().from("documents").upsert({ collection, id, data }, { onConflict: "collection,id" });
  check(error);
}

export async function sbSetDoc(collection: string, id: string, data: any, merge = false): Promise<void> {
  const now = new Date().toISOString();
  if (merge) {
    const current = await sbGetDoc(collection, id);
    const { id: _drop, ...rest } = (current || {}) as any;
    await writeRow(collection, id, { ...rest, ...normalizeValue(data, rest), updatedAt: now, createdAt: rest.createdAt || now });
  } else {
    await writeRow(collection, id, { ...normalizeValue(data), createdAt: data?.createdAt ? normalizeValue(data.createdAt) : now, updatedAt: now });
  }
}

export async function sbCreateDoc(collection: string, data: any, id?: string): Promise<string> {
  const docId = id || randomUUID().replace(/-/g, "").slice(0, 20);
  const now = new Date().toISOString();
  await writeRow(collection, docId, { ...normalizeValue(data), createdAt: now, updatedAt: now });
  return docId;
}

export async function sbUpdateDoc(collection: string, id: string, data: any): Promise<void> {
  const current = await sbGetDoc(collection, id);
  if (!current) throw new Error(`Documento non trovato: ${collection}/${id}`);
  const { id: _drop, ...rest } = current as any;
  const merged = { ...rest };
  for (const [k, v] of Object.entries(data || {})) {
    const n = normalizeValue(v, rest[k]);
    if (n === DELETE) delete merged[k]; else merged[k] = n;
  }
  merged.updatedAt = new Date().toISOString();
  await writeRow(collection, id, merged);
}

export async function sbDeleteDoc(collection: string, id: string): Promise<void> {
  const { error } = await supabaseAdmin().from("documents").delete().eq("collection", collection).eq("id", id);
  check(error);
}

export async function sbUpsertDoc(collection: string, id: string, data: any): Promise<void> {
  const current = await sbGetDoc(collection, id);
  if (current) await sbUpdateDoc(collection, id, data);
  else await sbSetDoc(collection, id, data);
}

export async function sbListDocs<T = any>(collection: string, filters: WhereFilter[] = [], order: [string, "asc" | "desc"] | null = null, limitCount: number | null = null): Promise<Doc<T>[]> {
  const { data, error } = await supabaseAdmin().from("documents").select("id,data").eq("collection", collection);
  check(error);
  let rows = (data || []).map((r: any) => ({ id: r.id, ...(r.data as object) })) as Doc<T>[];
  rows = applyFilters(rows as any[], filters) as Doc<T>[];
  rows = sortRows(rows as any[], order) as Doc<T>[];
  return limitCount ? rows.slice(0, limitCount) : rows;
}

export async function sbListAllDocs<T = any>(collection: string, filters: WhereFilter[] = [], order: [string, "asc" | "desc"] | null = null, maxDocs = 5000): Promise<Doc<T>[]> {
  const rows = await sbListDocs<T>(collection, filters, order, null);
  if (rows.length > maxDocs) console.warn(`[supabase] listAllDocs troncata a ${maxDocs} documenti: ${collection}`);
  return rows.slice(0, maxDocs);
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

export type SbOp = {
  op: "set" | "create" | "update" | "delete";
  collection: string;
  id: string;
  data?: any;
  merge?: boolean;
  guardUpdatedAt?: string | null;
};

/**
 * Applica piu operazioni in UNA transazione Postgres via RPC
 * `documents_apply_ops` (migration 20270101200000): tutto o niente, con
 * guard ottimistico su data.updatedAt. I valori FieldValue (increment,
 * arrayUnion/Remove, delete) sono risolti qui leggendo lo stato corrente e
 * il guard impedisce di scrivere sopra una modifica concorrente.
 */
export async function sbApplyOps(rawOps: SbOp[]): Promise<number> {
  if (!rawOps.length) return 0;
  const now = new Date().toISOString();
  const ops: any[] = [];
  for (const raw of rawOps) {
    if (raw.op === "delete") {
      ops.push({ op: "delete", collection: raw.collection, id: raw.id, guardUpdatedAt: raw.guardUpdatedAt ?? null });
      continue;
    }
    const needsCurrent = raw.op === "update" || raw.merge || raw.guardUpdatedAt !== undefined;
    const current = needsCurrent ? await sbGetDoc(raw.collection, raw.id) : null;
    const { id: _drop, ...rest } = (current || {}) as any;
    let data: Record<string, any>;
    if (raw.op === "update") {
      if (!current) throw new Error(`Documento non trovato: ${raw.collection}/${raw.id}`);
      data = { ...rest };
      for (const [k, v] of Object.entries(raw.data || {})) {
        const n = normalizeValue(v, rest[k]);
        if (n === DELETE) delete data[k]; else data[k] = n;
      }
      // update RPC fa merge JSONB: per le delete-field serve set completo.
      ops.push({ op: "set", collection: raw.collection, id: raw.id, data: { ...data, updatedAt: now }, guardUpdatedAt: raw.guardUpdatedAt ?? rest.updatedAt ?? null });
      continue;
    }
    data = { ...normalizeValue(raw.data, rest), updatedAt: now };
    if (raw.op === "create" || !raw.merge) data.createdAt = raw.data?.createdAt ? normalizeValue(raw.data.createdAt) : now;
    else if (rest.createdAt) data.createdAt = rest.createdAt;
    ops.push({
      op: raw.op, collection: raw.collection, id: raw.id, data,
      merge: Boolean(raw.merge),
      guardUpdatedAt: raw.guardUpdatedAt ?? (raw.merge ? rest.updatedAt ?? null : null),
    });
  }
  const { data, error } = await supabaseAdmin().rpc("documents_apply_ops", { ops });
  check(error);
  return Number(data ?? ops.length);
}

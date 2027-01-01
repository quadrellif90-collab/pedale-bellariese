import "server-only";
import { getAdminDb, FieldValue, Timestamp } from "./admin";
import { COLLECTIONS } from "./indexes";
import type { Query, DocumentSnapshot, DocumentData, CollectionReference, DocumentReference, WriteBatch, Transaction } from "firebase-admin/firestore";
import { isDemoData, isSupabaseData } from "@/lib/backend";
import * as sbReal from "@/lib/supabase/documents";
import * as demo from "@/lib/demo/store";
const sb: typeof sbReal = new Proxy({} as any, { get: (_t, prop) => (isDemoData() ? (demo as any)[prop] : (sbReal as any)[prop]) });

export type FirestoreDoc<T = DocumentData> = T & { id: string; createdAt?: any; updatedAt?: any };
export type WhereFilter = [string, "<" | "<=" | "==" | ">=" | ">" | "array-contains" | "array-contains-any" | "in" | "not-in", any];

/** Accesso lazy all'istanza: il modulo può essere importato anche senza credenziali (build). */
const db = () => getAdminDb();
const useSb = () => isSupabaseData() || isDemoData();

/** Ref compatibile (subset usato dal codice) per il backend Supabase. */
export function sbDocRef(path: string, id?: string): any {
  const refId = id || Math.random().toString(36).slice(2, 22);
  return {
    id: refId, path: `${path}/${refId}`, collection: path,
    async get() { const d = await sb.sbGetDoc(path, refId); return { exists: Boolean(d), id: refId, ref: this, data: () => (d ? (({ id: _i, ...r }: any) => r)(d) : undefined) }; },
    async set(data: any, opts?: any) { await sb.sbSetDoc(path, refId, data, Boolean(opts?.merge)); },
    async update(data: any) { await sb.sbUpdateDoc(path, refId, data); },
    async delete() { await sb.sbDeleteDoc(path, refId); },
  };
}
function sbTx(queue: sbReal.SbOp[]): any {
  const tx: any = {
    async get(ref: any) { return ref.get(); },
    set(ref: any, data: any, opts?: any) { queue.push({ op: "set", collection: ref.collection, id: ref.id, data, merge: Boolean(opts?.merge) }); return tx; },
    create(ref: any, data: any) { queue.push({ op: "create", collection: ref.collection, id: ref.id, data }); return tx; },
    update(ref: any, data: any) { queue.push({ op: "update", collection: ref.collection, id: ref.id, data }); return tx; },
    delete(ref: any) { queue.push({ op: "delete", collection: ref.collection, id: ref.id }); return tx; },
    async commit() { await sb.sbApplyOps(queue); },
  };
  return tx;
}

export function col<T = DocumentData>(path: string): CollectionReference<T> {
  if (useSb()) throw new Error("col() non supportato con DATA_BACKEND=supabase: usare listDocs/getDoc.");
  return db().collection(path) as CollectionReference<T>;
}

export function docRef<T = DocumentData>(path: string, id?: string): DocumentReference<T> {
  if (useSb()) return sbDocRef(path, id) as DocumentReference<T>;
  return (id ? db().collection(path).doc(id) : db().collection(path).doc()) as unknown as DocumentReference<T>;
}

export async function getDoc<T = DocumentData>(path: string, id: string): Promise<FirestoreDoc<T> | null> {
  if (useSb()) return sb.sbGetDoc<T>(path, id) as Promise<FirestoreDoc<T> | null>;
  const snap = await db().collection(path).doc(id).get();
  if (!snap.exists) return null;
  return { id: snap.id, ...snap.data() } as FirestoreDoc<T>;
}

export async function getDocByRef<T = DocumentData>(ref: DocumentReference<T>): Promise<FirestoreDoc<T> | null> {
  const snap = await ref.get();
  if (!snap.exists) return null;
  return { id: snap.id, ...snap.data() } as FirestoreDoc<T>;
}

export async function setDoc<T = DocumentData>(path: string, id: string, data: T, merge = false): Promise<void> {
  if (useSb()) return sb.sbSetDoc(path, id, data, merge);
  const payload = { ...data, updatedAt: FieldValue.serverTimestamp() } as any;
  if (!merge) {
    (payload as any).createdAt = FieldValue.serverTimestamp();
  }
  await db().collection(path).doc(id).set(payload, { merge });
}

export async function createDoc<T = DocumentData>(path: string, data: T, id?: string): Promise<string> {
  if (useSb()) return sb.sbCreateDoc(path, data, id);
  const ref = id ? db().collection(path).doc(id) : db().collection(path).doc();
  const payload = { ...data, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() } as any;
  await ref.set(payload);
  return ref.id;
}

export async function updateDoc<T = DocumentData>(path: string, id: string, data: Partial<T>): Promise<void> {
  if (useSb()) return sb.sbUpdateDoc(path, id, data);
  const payload = { ...data, updatedAt: FieldValue.serverTimestamp() } as any;
  await db().collection(path).doc(id).update(payload);
}

export async function deleteDoc(path: string, id: string): Promise<void> {
  if (useSb()) return sb.sbDeleteDoc(path, id);
  await db().collection(path).doc(id).delete();
}

export async function upsertDoc<T = DocumentData>(path: string, id: string, data: T): Promise<void> {
  if (useSb()) return sb.sbUpsertDoc(path, id, data);
  const ref = db().collection(path).doc(id);
  const snap = await ref.get();
  const payload = { ...data, updatedAt: FieldValue.serverTimestamp() } as any;
  if (snap.exists) {
    await ref.update(payload);
  } else {
    payload.createdAt = FieldValue.serverTimestamp();
    await ref.set(payload);
  }
}

export async function listDocs<T = DocumentData>(
  path: string,
  filters: WhereFilter[] = [],
  orderBy: [string, "asc" | "desc"] | null = null,
  limitCount: number | null = null,
  startAfter: DocumentSnapshot | null = null
): Promise<FirestoreDoc<T>[]> {
  if (useSb()) return sb.sbListDocs<T>(path, filters as any, orderBy, limitCount) as Promise<FirestoreDoc<T>[]>;
  let query: Query = db().collection(path);
  for (const [field, op, value] of filters) {
    query = query.where(field, op, value);
  }
  if (orderBy) query = query.orderBy(orderBy[0], orderBy[1]);
  if (limitCount) query = query.limit(limitCount);
  if (startAfter) query = query.startAfter(startAfter);
  const snap = await query.get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as FirestoreDoc<T>));
}

export async function listAllDocs<T = DocumentData>(
  path: string,
  filters: WhereFilter[] = [],
  orderBy: [string, "asc" | "desc"] | null = null,
  maxDocs = 5000
): Promise<FirestoreDoc<T>[]> {
  if (useSb()) return sb.sbListAllDocs<T>(path, filters as any, orderBy, maxDocs) as Promise<FirestoreDoc<T>[]>;
  const out: FirestoreDoc<T>[] = [];
  let lastSnap: DocumentSnapshot | null = null;
  const pageSize = 500;
  while (out.length < maxDocs) {
    let query: Query = db().collection(path);
    for (const [field, op, value] of filters) {
      query = query.where(field, op, value);
    }
    if (orderBy) query = query.orderBy(orderBy[0], orderBy[1]);
    query = query.limit(pageSize);
    if (lastSnap) query = query.startAfter(lastSnap);
    const snap = await query.get();
    const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() } as FirestoreDoc<T>));
    out.push(...docs);
    if (docs.length < pageSize) break;
    lastSnap = snap.docs[docs.length - 1];
  }
  if (out.length >= maxDocs) {
    // Troncamento mai silenzioso: liste/export oltre il cap vanno segnalati.
    console.warn(`[firestore] listAllDocs troncata a ${maxDocs} documenti: ${path}`);
  }
  return out.slice(0, maxDocs);
}

export async function countDocs(path: string, filters: WhereFilter[] = []): Promise<number> {
  if (useSb()) return sb.sbCountDocs(path, filters as any);
  let query: Query = db().collection(path);
  for (const [field, op, value] of filters) {
    query = query.where(field, op, value);
  }
  const snap = await query.count().get();
  return snap.data().count;
}

export async function getSetting<T = any>(path: string, fallback: T): Promise<T> {
  if (useSb()) return sb.sbGetSetting<T>(path, fallback);
  const snap = await db().collection("settings").doc(path).get();
  if (!snap.exists) return fallback;
  return snap.data()?.value as T ?? fallback;
}

export async function setSetting(path: string, data: any): Promise<void> {
  if (useSb()) return sb.sbSetSetting(path, data);
  await db().collection("settings").doc(path).set({ value: data }, { merge: true });
}

export function where(field: string, op: WhereFilter[1], value: any): WhereFilter {
  return [field, op, value];
}

export function orderBy(field: string, dir: "asc" | "desc" = "asc"): [string, "asc" | "desc"] {
  return [field, dir];
}

export function getBatch(): WriteBatch {
  if (useSb()) {
    const queue: sbReal.SbOp[] = [];
    return sbTx(queue) as WriteBatch & { commit(): Promise<void> } as WriteBatch;
  }
  return db().batch();
}

export async function runTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
  if (useSb()) {
    // Atomico: le scritture in coda sono applicate da una sola RPC Postgres
    // (documents_apply_ops) con guard di versione; rollback totale su errore.
    const queue: sbReal.SbOp[] = [];
    const result = await fn(sbTx(queue) as Transaction);
    await sb.sbApplyOps(queue);
    return result;
  }
  return db().runTransaction(fn);
}

export { FieldValue, Timestamp, COLLECTIONS };

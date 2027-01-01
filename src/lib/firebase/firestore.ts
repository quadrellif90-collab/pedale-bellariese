import "server-only";
import { getAdminDb, FieldValue, Timestamp } from "./admin";
import { COLLECTIONS } from "./indexes";
import type { Query, DocumentSnapshot, DocumentData, CollectionReference, DocumentReference, WriteBatch, Transaction } from "firebase-admin/firestore";

export type FirestoreDoc<T = DocumentData> = T & { id: string; createdAt?: any; updatedAt?: any };
export type WhereFilter = [string, "<" | "<=" | "==" | ">=" | ">" | "array-contains" | "array-contains-any" | "in" | "not-in", any];

/** Accesso lazy all'istanza: il modulo può essere importato anche senza credenziali (build). */
const db = () => getAdminDb();

export function col<T = DocumentData>(path: string): CollectionReference<T> {
  return db().collection(path) as CollectionReference<T>;
}

export function docRef<T = DocumentData>(path: string, id?: string): DocumentReference<T> {
  return (id ? db().collection(path).doc(id) : db().collection(path).doc()) as unknown as DocumentReference<T>;
}

export async function getDoc<T = DocumentData>(path: string, id: string): Promise<FirestoreDoc<T> | null> {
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
  const payload = { ...data, updatedAt: FieldValue.serverTimestamp() } as any;
  if (!merge) {
    (payload as any).createdAt = FieldValue.serverTimestamp();
  }
  await db().collection(path).doc(id).set(payload, { merge });
}

export async function createDoc<T = DocumentData>(path: string, data: T, id?: string): Promise<string> {
  const ref = id ? db().collection(path).doc(id) : db().collection(path).doc();
  const payload = { ...data, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() } as any;
  await ref.set(payload);
  return ref.id;
}

export async function updateDoc<T = DocumentData>(path: string, id: string, data: Partial<T>): Promise<void> {
  const payload = { ...data, updatedAt: FieldValue.serverTimestamp() } as any;
  await db().collection(path).doc(id).update(payload);
}

export async function deleteDoc(path: string, id: string): Promise<void> {
  await db().collection(path).doc(id).delete();
}

export async function upsertDoc<T = DocumentData>(path: string, id: string, data: T): Promise<void> {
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
  let query: Query = db().collection(path);
  for (const [field, op, value] of filters) {
    query = query.where(field, op, value);
  }
  const snap = await query.count().get();
  return snap.data().count;
}

export async function getSetting<T = any>(path: string, fallback: T): Promise<T> {
  const snap = await db().collection("settings").doc(path).get();
  if (!snap.exists) return fallback;
  return snap.data()?.value as T ?? fallback;
}

export async function setSetting(path: string, data: any): Promise<void> {
  await db().collection("settings").doc(path).set({ value: data }, { merge: true });
}

export function where(field: string, op: WhereFilter[1], value: any): WhereFilter {
  return [field, op, value];
}

export function orderBy(field: string, dir: "asc" | "desc" = "asc"): [string, "asc" | "desc"] {
  return [field, dir];
}

export function getBatch(): WriteBatch {
  return db().batch();
}

export async function runTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db().runTransaction(fn);
}

export { FieldValue, Timestamp, COLLECTIONS };

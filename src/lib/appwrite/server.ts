import "server-only";
import {
  Account,
  Client,
  Functions,
  ID,
  Query,
  Storage,
  TablesDB,
  Users,
} from "node-appwrite";
import { InputFile } from "node-appwrite/file";
import { BUCKETS, DATABASE_ID, LEGACY_BUCKETS } from "./schema";

export { Query, ID, BUCKETS, DATABASE_ID };

export type AppRow = Record<string, any> & { $id: string; $createdAt?: string; $updatedAt?: string };

export function getEndpoint(): string {
  return (process.env.APPWRITE_ENDPOINT || "https://fra.cloud.appwrite.io/v1").replace(/\/+$/, "");
}

export function getProjectId(): string {
  return (process.env.APPWRITE_PROJECT_ID || "").trim();
}

export function isAppwriteConfigured(): boolean {
  return Boolean(getProjectId() && process.env.APPWRITE_API_KEY);
}

export function assertAppwriteConfigured() {
  if (!isAppwriteConfigured()) {
    throw new Error(
      "Backend Appwrite non configurato. Imposta APPWRITE_PROJECT_ID e APPWRITE_API_KEY nelle variabili d'ambiente dell'hosting.",
    );
  }
}

let cachedAdmin: Client | null = null;

export function adminClient(): Client {
  assertAppwriteConfigured();
  if (!cachedAdmin) {
    cachedAdmin = new Client()
      .setEndpoint(getEndpoint())
      .setProject(getProjectId())
      .setKey(process.env.APPWRITE_API_KEY as string);
  }
  return cachedAdmin;
}

export function sessionClient(secret: string): Client {
  return new Client().setEndpoint(getEndpoint()).setProject(getProjectId()).setSession(secret);
}

export function adminTables(): TablesDB {
  return new TablesDB(adminClient());
}
export function adminStorage(): Storage {
  return new Storage(adminClient());
}
export function adminUsers(): Users {
  return new Users(adminClient());
}
export function adminAccount(): Account {
  return new Account(adminClient());
}
export function adminFunctions(): Functions {
  return new Functions(adminClient());
}
export function sessionAccount(secret: string): Account {
  return new Account(sessionClient(secret));
}

function cleanData(data: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(data || {})) {
    if (key.startsWith("$")) continue;
    if (value === undefined) continue;
    if (value instanceof Date) {
      out[key] = value.toISOString();
    } else {
      out[key] = value;
    }
  }
  return out;
}

export async function createRow(tableId: string, data: Record<string, any>, rowId?: string): Promise<AppRow> {
  const row = await adminTables().createRow({
    databaseId: DATABASE_ID,
    tableId,
    rowId: rowId || ID.unique(),
    data: cleanData(data),
  });
  return row as unknown as AppRow;
}

export async function updateRow(tableId: string, rowId: string, data: Record<string, any>): Promise<AppRow> {
  const row = await adminTables().updateRow({
    databaseId: DATABASE_ID,
    tableId,
    rowId,
    data: cleanData(data),
  });
  return row as unknown as AppRow;
}

export async function upsertRow(tableId: string, rowId: string, data: Record<string, any>): Promise<AppRow> {
  try {
    return await updateRow(tableId, rowId, data);
  } catch (error: any) {
    if (error?.code === 404) {
      try {
        return await createRow(tableId, data, rowId);
      } catch (createError: any) {
        if (createError?.code === 409) return updateRow(tableId, rowId, data);
        throw createError;
      }
    }
    throw error;
  }
}

export async function incrementRowColumn(tableId: string, rowId: string, column: string, value = 1): Promise<AppRow> {
  const row = await adminTables().incrementRowColumn({ databaseId: DATABASE_ID, tableId, rowId, column, value });
  return row as unknown as AppRow;
}

export async function getRowSafe(tableId: string, rowId: string): Promise<AppRow | null> {
  try {
    const row = await adminTables().getRow({ databaseId: DATABASE_ID, tableId, rowId });
    return row as unknown as AppRow;
  } catch (error: any) {
    if (error?.code === 404) return null;
    throw error;
  }
}

export async function deleteRowSafe(tableId: string, rowId: string): Promise<void> {
  try {
    await adminTables().deleteRow({ databaseId: DATABASE_ID, tableId, rowId });
  } catch (error: any) {
    if (error?.code !== 404) throw error;
  }
}

export async function listRows<T = AppRow>(tableId: string, queries: string[] = [], limit = 100): Promise<T[]> {
  const res = await adminTables().listRows({
    databaseId: DATABASE_ID,
    tableId,
    queries: [...queries, Query.limit(Math.min(Math.max(limit, 1), 100))],
  });
  return (res.rows || []) as unknown as T[];
}

export async function listAllRows<T = AppRow>(tableId: string, queries: string[] = [], maxRows = 5000): Promise<T[]> {
  const out: T[] = [];
  let offset = 0;
  const pageSize = 100;
  while (out.length < maxRows) {
    const res = await adminTables().listRows({
      databaseId: DATABASE_ID,
      tableId,
      queries: [...queries, Query.limit(pageSize), Query.offset(offset)],
    });
    const rows = (res.rows || []) as unknown as T[];
    out.push(...rows);
    if (rows.length < pageSize) break;
    offset += pageSize;
  }
  return out.slice(0, maxRows);
}

export async function countRows(tableId: string, queries: string[] = []): Promise<number> {
  let total = 0;
  let offset = 0;
  const pageSize = 100;
  while (total < 5000) {
    const res = await adminTables().listRows({
      databaseId: DATABASE_ID,
      tableId,
      queries: [...queries, Query.limit(pageSize), Query.offset(offset)],
    });
    const rows = res.rows || [];
    total += rows.length;
    if (rows.length < pageSize) break;
    offset += pageSize;
  }
  return total;
}

export async function safeListRows<T = AppRow>(tableId: string, queries: string[] = [], limit = 100): Promise<T[]> {
  if (!isAppwriteConfigured()) return [];
  try {
    return await listRows<T>(tableId, queries, limit);
  } catch (error) {
    console.error(`[appwrite] listRows ${tableId}:`, error);
    return [];
  }
}

export async function getSetting<T = any>(key: string, fallback: T): Promise<T> {
  try {
    const row = await getRowSafe("settings", key);
    if (!row || row.value == null) return fallback;
    if (typeof row.value === "string") {
      try {
        return JSON.parse(row.value) as T;
      } catch {
        return row.value as unknown as T;
      }
    }
    return row.value as T;
  } catch (error) {
    return fallback;
  }
}

export async function setSetting(key: string, value: any): Promise<void> {
  await upsertRow("settings", key, {
    value: typeof value === "string" ? value : JSON.stringify(value),
    updated_at: new Date().toISOString(),
  });
}

export function mediaUrl(fileId?: string | null): string | null {
  if (!fileId || !getProjectId()) return null;
  return `${getEndpoint()}/storage/buckets/${BUCKETS.media}/files/${fileId}/view?project=${encodeURIComponent(getProjectId())}`;
}

function safeFilename(name?: string): string {
  const base = String(name || "file").split(/[\\/]/).pop() || "file";
  return base.replace(/[^\w.\- ()]+/g, "_").slice(0, 160) || "file";
}

export async function uploadFileToBucket(
  bucketId: string,
  file: { buffer: Buffer | Uint8Array; name: string },
  options: { prefix?: string; publicRead?: boolean } = {},
): Promise<{ fileId: string; name: string }> {
  const name = safeFilename(file.name);
  const fileId = ID.unique();
  const payload = InputFile.fromBuffer(new Uint8Array(file.buffer), name);
  await adminStorage().createFile({
    bucketId,
    fileId,
    file: payload,
    permissions: options.publicRead ? ['read("any")'] : [],
  });
  return { fileId, name };
}

export async function downloadFileFromBucket(bucketId: string, fileId: string): Promise<ArrayBuffer> {
  try {
    return (await adminStorage().getFileDownload({ bucketId, fileId })) as ArrayBuffer;
  } catch (error: any) {
    // Fallback per i file caricati prima dell'unificazione dei bucket (documents/media).
    if (error?.code !== 404) throw error;
    const legacy = Object.values(LEGACY_BUCKETS).find((id) => id !== bucketId);
    if (!legacy) throw error;
    return (await adminStorage().getFileDownload({ bucketId: legacy, fileId })) as ArrayBuffer;
  }
}

export async function deleteFileFromBucket(bucketId: string, fileId: string): Promise<void> {
  try {
    await adminStorage().deleteFile({ bucketId, fileId });
    return;
  } catch (error: any) {
    if (error?.code === 404) {
      const legacy = Object.values(LEGACY_BUCKETS).find((id) => id !== bucketId);
      if (legacy) {
        await adminStorage().deleteFile({ bucketId: legacy, fileId }).catch(() => undefined);
      }
      return;
    }
    throw error;
  }
}

export async function uploadMedia(buffer: Buffer | Uint8Array, name: string) {
  return uploadFileToBucket(BUCKETS.media, { buffer, name }, { publicRead: true });
}

export async function uploadPrivateDocument(buffer: Buffer | Uint8Array, name: string) {
  return uploadFileToBucket(BUCKETS.documents, { buffer, name }, { publicRead: false });
}


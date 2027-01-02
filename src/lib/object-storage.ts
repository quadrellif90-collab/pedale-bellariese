import "server-only";
import { randomUUID } from "node:crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getStorageConfiguration } from "./storage-config";
import { isBackupKey, isStoredDocumentKey, isStoredMediaKey, mediaUrlForKey, safeStoredFilename } from "./storage-keys";
import { isDemoData } from "./backend";

// Demo locale guardata: archivio volatile in memoria, mai produzione.
const demoObjects = new Map<string, { buffer: Buffer; contentType: string }>();

let client: S3Client | null = null;

function configuration() {
  const result = getStorageConfiguration();
  if (!result.config) {
    throw new Error(`Archivio file non configurato. Mancano o non sono valide: ${result.missing.join(", ")}.`);
  }
  return result.config;
}

function getClient(): S3Client {
  if (client) return client;
  const config = configuration();
  client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    // I checksum flessibili che l'SDK AWS aggiunge dal 3.729 non sono implementati
    // da tutti i provider compatibili (R2 risponde `NotImplemented`, Supabase non
    // accetta Content-MD5): senza queste due opzioni gli upload falliscono.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return client;
}

const MEDIA_TYPES: Record<string, string> = {
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".webp": "image/webp",
};

const DOCUMENT_TYPES: Record<string, string> = {
  ".csv": "text/csv",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".webp": "image/webp",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".zip": "application/zip",
};

function contentTypeFor(name: string, allowed: Record<string, string>, supplied?: string): string {
  const extension = name.slice(name.lastIndexOf(".")).toLowerCase();
  const contentType = allowed[extension];
  if (!contentType) throw new Error("Formato file non supportato.");
  const provided = String(supplied || "").split(";")[0].trim().toLowerCase();
  if (provided && provided !== "application/octet-stream" && provided !== contentType) {
    throw new Error("Il tipo di file non corrisponde al formato supportato.");
  }
  return contentType;
}

/** Verifica firma binaria: l'estensione da sola non basta. */
function assertMagicBytes(buffer: Buffer | Uint8Array, contentType: string): void {
  const b = buffer;
  const starts = (...bytes: number[]) => bytes.every((v, i) => b[i] === v);
  const ok =
    contentType === "image/png" ? starts(0x89, 0x50, 0x4e, 0x47) :
    contentType === "image/jpeg" ? starts(0xff, 0xd8, 0xff) :
    contentType === "image/gif" ? Buffer.from(b.subarray(0, 4)).toString("ascii") === "GIF8" :
    contentType === "image/webp" ? Buffer.from(b.subarray(0, 4)).toString("ascii") === "RIFF" && Buffer.from(b.subarray(8, 12)).toString("ascii") === "WEBP" :
    contentType === "application/pdf" ? Buffer.from(b.subarray(0, 4)).toString("ascii") === "%PDF" :
    contentType === "application/zip" || contentType.includes("openxmlformats") ? starts(0x50, 0x4b, 0x03, 0x04) :
    true;
  if (!ok) throw new Error("Il contenuto del file non corrisponde al formato dichiarato.");
}

function createObjectKey(namespace: "media" | "documents", filename: string): string {
  return `${namespace}/${Date.now()}-${randomUUID()}-${filename}`;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export interface UploadResult {
  fileId: string;
  name: string;
  publicUrl: string;
}

export async function uploadMedia(
  buffer: Buffer | Uint8Array,
  name: string,
  suppliedContentType?: string,
): Promise<UploadResult> {
  const filename = safeStoredFilename(name);
  const contentType = contentTypeFor(filename, MEDIA_TYPES, suppliedContentType);
  assertMagicBytes(buffer, contentType);
  const key = createObjectKey("media", filename);
  if (isDemoData()) {
    demoObjects.set(key, { buffer: Buffer.from(buffer), contentType });
    return { fileId: key, name: filename, publicUrl: mediaUrlForKey(key) };
  }
  const config = configuration();
  await getClient().send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      Body: Buffer.from(buffer),
      ContentType: contentType,
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );
  return { fileId: key, name: filename, publicUrl: mediaUrlForKey(key) };
}

export async function uploadPrivateDocument(
  buffer: Buffer | Uint8Array,
  name: string,
  suppliedContentType?: string,
): Promise<UploadResult> {
  const filename = safeStoredFilename(name);
  const contentType = contentTypeFor(filename, DOCUMENT_TYPES, suppliedContentType);
  assertMagicBytes(buffer, contentType);
  const key = createObjectKey("documents", filename);
  if (isDemoData()) {
    demoObjects.set(key, { buffer: Buffer.from(buffer), contentType });
    return { fileId: key, name: filename, publicUrl: "" };
  }
  const config = configuration();
  await getClient().send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      CacheControl: "private, no-store",
    }),
  );
  return { fileId: key, name: filename, publicUrl: "" };
}

async function downloadObject(fileId: string): Promise<{ buffer: ArrayBuffer; contentType: string }> {
  if (isDemoData()) {
    const item = demoObjects.get(fileId);
    if (!item) throw new Error("File non trovato.");
    return { buffer: toArrayBuffer(item.buffer), contentType: item.contentType };
  }
  const config = configuration();
  const response = await getClient().send(new GetObjectCommand({ Bucket: config.bucket, Key: fileId }));
  if (!response.Body) throw new Error("File non trovato.");
  const bytes = await response.Body.transformToByteArray();
  return {
    buffer: toArrayBuffer(bytes),
    contentType: String(response.ContentType || "application/octet-stream").split(";")[0].trim().toLowerCase(),
  };
}

export async function downloadMedia(fileId: string): Promise<{ buffer: ArrayBuffer; contentType: string }> {
  if (!isStoredMediaKey(fileId)) throw new Error("File non trovato.");
  return downloadObject(fileId);
}

export async function downloadPrivateFile(fileId: string): Promise<ArrayBuffer> {
  if (!isStoredDocumentKey(fileId)) throw new Error("File non trovato.");
  return (await downloadObject(fileId)).buffer;
}

export async function deleteStoredFile(fileId: string): Promise<void> {
  if (!isStoredDocumentKey(fileId) && !isStoredMediaKey(fileId)) throw new Error("File non trovato.");
  if (isDemoData()) { demoObjects.delete(fileId); return; }
  const config = configuration();
  await getClient().send(new DeleteObjectCommand({ Bucket: config.bucket, Key: fileId }));
}

/** Verifica che credenziali ed endpoint raggiungano il bucket (HeadBucket). */
export async function verifyStorageBucket(): Promise<void> {
  if (isDemoData()) return;
  const config = configuration();
  try {
    await getClient().send(new HeadBucketCommand({ Bucket: config.bucket }));
  } catch (error: any) {
    // La risposta HEAD non ha corpo: si riportano nome e stato HTTP per capire
    // se il problema è di credenziali (403), bucket (404) o richiesta (400).
    const status = Number(error?.$metadata?.httpStatusCode || 0);
    const name = String(error?.name || "").trim();
    const detail = [name && name !== "UnknownError" ? name : "", status ? `HTTP ${status}` : ""]
      .filter(Boolean)
      .join(" ");
    throw new Error(detail || "Bucket non raggiungibile.");
  }
}

/** Chiavi leggibili come file del club o come archivio di backup. */
function isStoredObjectKey(key: string): boolean {
  return isStoredMediaKey(key) || isStoredDocumentKey(key) || isBackupKey(key);
}

/** Tipo MIME dedotto dall'estensione della chiave nel bucket. */
export function contentTypeForKey(key: string): string {
  const name = String(key || "").toLowerCase();
  const extension = name.slice(name.lastIndexOf("."));
  return MEDIA_TYPES[extension] || DOCUMENT_TYPES[extension] || "application/octet-stream";
}

/** Elenco degli oggetti sotto un prefisso del bucket, con la dimensione in byte. */
export async function listStoredObjects(prefix: string): Promise<Array<{ key: string; size: number }>> {
  if (isDemoData()) {
    return [...demoObjects.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, item]) => ({ key, size: item.buffer.byteLength }));
  }
  const config = configuration();
  const out: Array<{ key: string; size: number }> = [];
  let token: string | undefined;
  for (let page = 0; page < 100; page++) {
    const response = await getClient().send(
      new ListObjectsV2Command({
        Bucket: config.bucket,
        Prefix: prefix,
        MaxKeys: 1000,
        ContinuationToken: token,
      }),
    );
    for (const item of response.Contents || []) {
      if (item.Key) out.push({ key: item.Key, size: Number(item.Size || 0) });
    }
    if (!response.IsTruncated) break;
    token = response.NextContinuationToken;
    if (!token) break;
  }
  return out;
}

/** Scarica un file del club o un backup pianificato, per chiave esatta. */
export async function downloadStoredObject(key: string): Promise<{ buffer: ArrayBuffer; contentType: string }> {
  if (!isStoredObjectKey(key)) throw new Error("File non trovato.");
  return downloadObject(key);
}

/** Scrive un file del club o un backup pianificato, per chiave esatta (ripristino e cron). */
export async function putStoredObject(
  key: string,
  buffer: Buffer | Uint8Array,
  suppliedContentType?: string,
): Promise<void> {
  if (!isStoredObjectKey(key)) throw new Error("Chiave file non valida.");
  const contentType = suppliedContentType || contentTypeForKey(key);
  if (isDemoData()) {
    demoObjects.set(key, { buffer: Buffer.from(buffer), contentType });
    return;
  }
  const config = configuration();
  await getClient().send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      Body: Buffer.from(buffer),
      ContentType: contentType,
      CacheControl: isStoredMediaKey(key) ? "public, max-age=31536000, immutable" : "private, no-store",
    }),
  );
}

/** Cancella un file o un vecchio backup per chiave esatta. */
export async function deleteStoredObjectByKey(key: string): Promise<void> {
  if (!isStoredObjectKey(key)) throw new Error("File non trovato.");
  if (isDemoData()) { demoObjects.delete(key); return; }
  const config = configuration();
  await getClient().send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));
}

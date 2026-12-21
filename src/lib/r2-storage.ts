import "server-only";
import { randomUUID } from "node:crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getR2Configuration } from "./r2-config";
import { isR2DocumentKey, isR2MediaKey, mediaUrlForR2Key, safeR2Filename } from "./r2-keys";

let client: S3Client | null = null;

function configuration() {
  const result = getR2Configuration();
  if (!result.config) {
    throw new Error(`Cloudflare R2 non configurato. Mancano o non sono valide: ${result.missing.join(", ")}.`);
  }
  return result.config;
}

function getClient(): S3Client {
  if (client) return client;
  const config = configuration();
  client = new S3Client({
    endpoint: config.endpoint,
    region: "auto",
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    // R2 non implementa i checksum flessibili che l'SDK AWS aggiunge dal 3.729:
    // senza queste due opzioni ogni upload torna `NotImplemented` su x-amz-checksum-crc32.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return client;
}

const MEDIA_TYPES: Record<string, string> = {
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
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
  const filename = safeR2Filename(name);
  const contentType = contentTypeFor(filename, MEDIA_TYPES, suppliedContentType);
  const key = createObjectKey("media", filename);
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
  return { fileId: key, name: filename, publicUrl: mediaUrlForR2Key(key) };
}

export async function uploadPrivateDocument(
  buffer: Buffer | Uint8Array,
  name: string,
  suppliedContentType?: string,
): Promise<UploadResult> {
  const filename = safeR2Filename(name);
  const contentType = contentTypeFor(filename, DOCUMENT_TYPES, suppliedContentType);
  const key = createObjectKey("documents", filename);
  const config = configuration();
  await getClient().send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      Body: Buffer.from(buffer),
      ContentType: contentType,
      CacheControl: "private, no-store",
    }),
  );
  return { fileId: key, name: filename, publicUrl: "" };
}

async function downloadObject(fileId: string): Promise<{ buffer: ArrayBuffer; contentType: string }> {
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
  if (!isR2MediaKey(fileId)) throw new Error("File non trovato.");
  return downloadObject(fileId);
}

export async function downloadPrivateFile(fileId: string): Promise<ArrayBuffer> {
  if (!isR2DocumentKey(fileId)) throw new Error("File non trovato.");
  return (await downloadObject(fileId)).buffer;
}

export async function deleteStoredFile(fileId: string): Promise<void> {
  if (!isR2DocumentKey(fileId) && !isR2MediaKey(fileId)) throw new Error("File non trovato.");
  const config = configuration();
  await getClient().send(new DeleteObjectCommand({ Bucket: config.bucket, Key: fileId }));
}

export async function verifyR2Bucket(): Promise<void> {
  const config = configuration();
  await getClient().send(new HeadBucketCommand({ Bucket: config.bucket }));
}

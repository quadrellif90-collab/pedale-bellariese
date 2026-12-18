import "server-only";
import { getAdminStorage, getAdminApp } from "./admin";
import type { Storage, Bucket, File } from "firebase-admin/storage";

let storage: Storage;

export function getStorageInstance(): Storage {
  if (!storage) storage = getAdminStorage();
  return storage;
}

export function getBucket(name?: string): Bucket {
  return getStorageInstance().bucket(name);
}

export const BUCKETS = {
  documents: process.env.FIREBASE_STORAGE_BUCKET || "",
  media: process.env.FIREBASE_STORAGE_BUCKET || "",
} as const;

function safeFilename(name?: string): string {
  const base = String(name || "file").split(/[\\/]/).pop() || "file";
  return base.replace(/[^\w.\- ()]+/g, "_").slice(0, 160) || "file";
}

export interface UploadResult {
  fileId: string;
  name: string;
  publicUrl: string;
}

export async function uploadFile(
  bucketName: string,
  file: { buffer: Buffer | Uint8Array; name: string; contentType?: string },
  options: { prefix?: string; publicRead?: boolean } = {}
): Promise<UploadResult> {
  const bucket = getBucket(bucketName);
  const fileName = safeFilename(file.name);
  const prefix = options.prefix ? `${options.prefix}/` : "";
  const destPath = `${prefix}${Date.now()}-${fileName}`;
  const fileRef = bucket.file(destPath);

  await fileRef.save(Buffer.from(file.buffer), {
    contentType: file.contentType,
    public: options.publicRead,
    metadata: { cacheControl: "public, max-age=31536000" },
  });

  const publicUrl = options.publicRead
    ? `https://storage.googleapis.com/${bucketName}/${destPath}`
    : null;

  return { fileId: destPath, name: fileName, publicUrl: publicUrl || "" };
}

export async function uploadMedia(buffer: Buffer | Uint8Array, name: string, contentType?: string): Promise<UploadResult> {
  return uploadFile(BUCKETS.media, { buffer, name, contentType }, { publicRead: true });
}

export async function uploadPrivateDocument(buffer: Buffer | Uint8Array, name: string, contentType?: string): Promise<UploadResult> {
  return uploadFile(BUCKETS.documents, { buffer, name, contentType }, { publicRead: false });
}

export async function downloadFile(bucketName: string, fileId: string): Promise<ArrayBuffer> {
  const bucket = getBucket(bucketName);
  const fileRef = bucket.file(fileId);
  const [buffer] = await fileRef.download();
  return buffer.buffer as ArrayBuffer;
}

export async function deleteFile(bucketName: string, fileId: string): Promise<void> {
  const bucket = getBucket(bucketName);
  await bucket.file(fileId).delete().catch((err: any) => {
    if (err.code !== 404) throw err;
  });
}

export async function getSignedUrl(bucketName: string, fileId: string, expiresInMinutes = 60): Promise<string> {
  const bucket = getBucket(bucketName);
  const fileRef = bucket.file(fileId);
  const [url] = await fileRef.getSignedUrl({
    action: "read",
    expires: Date.now() + expiresInMinutes * 60 * 1000,
  });
  return url;
}

export function getPublicMediaUrl(fileId: string): string {
  if (!fileId) return "";
  const bucketName = BUCKETS.media;
  return `https://storage.googleapis.com/${bucketName}/${fileId}`;
}

export function mediaUrl(fileId: string): string {
  return getPublicMediaUrl(fileId);
}

export async function downloadPrivateFile(fileId: string): Promise<ArrayBuffer> {
  return downloadFile(BUCKETS.documents, fileId);
}

export async function uploadPrivateFile(buffer: Buffer | Uint8Array, name: string, contentType?: string): Promise<{ fileId: string; name: string }> {
  const result = await uploadPrivateDocument(buffer, name, contentType);
  return { fileId: result.fileId, name: result.name };
}
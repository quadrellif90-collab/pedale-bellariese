import "server-only";
import { mediaUrlForKey } from "./storage-keys";
import {
  deleteStoredFile,
  downloadMedia,
  downloadPrivateFile,
  uploadMedia,
  uploadPrivateDocument,
} from "./object-storage";

export {
  deleteStoredFile,
  downloadMedia,
  downloadPrivateFile,
  uploadMedia,
  uploadPrivateDocument,
};

export function mediaUrl(fileId: string): string {
  return mediaUrlForKey(fileId);
}

export async function uploadPrivateFile(
  buffer: Buffer | Uint8Array,
  name: string,
  contentType?: string,
): Promise<{ fileId: string; name: string }> {
  const result = await uploadPrivateDocument(buffer, name, contentType);
  return { fileId: result.fileId, name: result.name };
}

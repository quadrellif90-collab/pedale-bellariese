import "server-only";
import { mediaUrlForR2Key } from "./r2-keys";
import {
  deleteStoredFile,
  downloadMedia,
  downloadPrivateFile,
  uploadMedia,
  uploadPrivateDocument,
} from "./r2-storage";

export {
  deleteStoredFile,
  downloadMedia,
  downloadPrivateFile,
  uploadMedia,
  uploadPrivateDocument,
};

export function mediaUrl(fileId: string): string {
  return mediaUrlForR2Key(fileId);
}

export async function uploadPrivateFile(
  buffer: Buffer | Uint8Array,
  name: string,
  contentType?: string,
): Promise<{ fileId: string; name: string }> {
  const result = await uploadPrivateDocument(buffer, name, contentType);
  return { fileId: result.fileId, name: result.name };
}

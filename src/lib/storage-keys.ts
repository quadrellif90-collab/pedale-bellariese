const GENERATED_KEY_PATTERN = /^(media|documents)\/\d{13}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}-[A-Za-z0-9_.() -]{1,160}$/i;

export function isStoredMediaKey(fileId: string): boolean {
  return typeof fileId === "string" && fileId.startsWith("media/") && GENERATED_KEY_PATTERN.test(fileId);
}

export function isStoredDocumentKey(fileId: string): boolean {
  return typeof fileId === "string" && fileId.startsWith("documents/") && GENERATED_KEY_PATTERN.test(fileId);
}

export function isBackupKey(key: string): boolean {
  return typeof key === "string" && /^backups\/backup-\d{8}T\d{6}Z\.zip$/.test(key);
}

export function mediaUrlForKey(fileId: string): string {
  if (!isStoredMediaKey(fileId)) return "";
  return `/api/media?fileId=${encodeURIComponent(fileId)}`;
}

export function safeStoredFilename(name?: string): string {
  const base = String(name || "file").split(/[\\/]/).pop() || "file";
  return base.replace(/[^\w.\- ()]+/g, "_").slice(0, 160) || "file";
}

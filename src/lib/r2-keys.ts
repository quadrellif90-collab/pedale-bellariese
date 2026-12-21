const GENERATED_KEY_PATTERN = /^(media|documents)\/\d{13}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}-[A-Za-z0-9_.() -]{1,160}$/i;

export function isR2MediaKey(fileId: string): boolean {
  return typeof fileId === "string" && fileId.startsWith("media/") && GENERATED_KEY_PATTERN.test(fileId);
}

export function isR2DocumentKey(fileId: string): boolean {
  return typeof fileId === "string" && fileId.startsWith("documents/") && GENERATED_KEY_PATTERN.test(fileId);
}

export function mediaUrlForR2Key(fileId: string): string {
  if (!isR2MediaKey(fileId)) return "";
  return `/api/media?fileId=${encodeURIComponent(fileId)}`;
}

export function safeR2Filename(name?: string): string {
  const base = String(name || "file").split(/[\\/]/).pop() || "file";
  return base.replace(/[^\w.\- ()]+/g, "_").slice(0, 160) || "file";
}

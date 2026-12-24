/**
 * Immagini nelle comunicazioni: limiti e helper puri per il ridimensionamento,
 * il Markdown delle immagini e l'individuazione di quelle orfane. Nessun import
 * server-only: si usa anche nel componente client del composer.
 */

/** Lato massimo (px) di un'immagine dopo il ridimensionamento nel composer. */
export const EMAIL_IMAGE_MAX_SIDE = 1200;
/** Peso indicativo (byte) a cui comprimere l'immagine per tenere leggera l'email. */
export const EMAIL_IMAGE_TARGET_BYTES = 300 * 1024;
/** Limite del file scelto nel composer, prima del ridimensionamento. */
export const EMAIL_IMAGE_UPLOAD_MAX_BYTES = 8 * 1024 * 1024;

/** Dimensioni dopo il ridimensionamento: proporzioni salvate, lato massimo maxSide. */
export function scaledImageSize(width: any, height: any, maxSide = EMAIL_IMAGE_MAX_SIDE): { width: number; height: number } {
  const w = Math.max(0, Math.round(Number(width) || 0));
  const h = Math.max(0, Math.round(Number(height) || 0));
  if (!w || !h) return { width: 0, height: 0 };
  const max = Math.max(1, Number(maxSide) || EMAIL_IMAGE_MAX_SIDE);
  const factor = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * factor)), height: Math.max(1, Math.round(h * factor)) };
}

/** Testo alternativo pulito per il Markdown: una riga, senza parentesi quadre. */
export function cleanImageAlt(alt: any): string {
  return (
    String(alt ?? "")
      .replace(/[\[\]\r\n]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 140) || "Immagine"
  );
}

/** Riga Markdown di un'immagine con il suo testo alternativo. */
export function imageMarkdown(alt: any, url: string): string {
  return `![${cleanImageAlt(alt)}](${String(url || "").trim()})`;
}

/** Markdown dell'immagine caricata: URL assoluto su /api/media (APP_URL o host corrente). */
export function communicationImageMarkdown(alt: any, baseUrl: string, fileId: string): string {
  const base = String(baseUrl || "").replace(/\/+$/, "");
  const id = String(fileId || "").trim();
  if (!id) return "";
  return imageMarkdown(alt, `${base}/api/media?fileId=${encodeURIComponent(id)}`);
}

/** Immagini orfane: non citate in nessun testo di comunicazione o template. */
export function orphanCommunicationImages<T>(images: T[], contents: any[]): T[] {
  const texts = (contents || []).map((value) => String(value ?? ""));
  return (images || []).filter((image: any) => {
    const fileId = String(image?.fileId || "").trim();
    if (!fileId) return false;
    const encoded = encodeURIComponent(fileId);
    return !texts.some((body) => body.includes(fileId) || body.includes(encoded));
  });
}

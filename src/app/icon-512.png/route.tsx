import { brandIconResponse } from "@/lib/icon-image";

export const runtime = "nodejs";

/** Icona PWA 512 (installabilità, any + maskable): logo PB del sito su fondo scuro. */
export function GET() {
  return brandIconResponse(512);
}

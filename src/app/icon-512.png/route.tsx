import { brandIconResponse } from "@/lib/icon-image";

export const runtime = "nodejs";

/** Icona PWA 512 (installabilità, any + maskable): logo PB del sito su fondo scuro.
 *  Il disegno è deterministico (stesso logo, stessi colori): si può tenere in cache a lungo. */
export function GET() {
  const response = brandIconResponse(512);
  response.headers.set("Cache-Control", "public, max-age=604800, immutable");
  return response;
}

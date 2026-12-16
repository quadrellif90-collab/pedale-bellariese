import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, buildNonce, cspHeaderName, parseCspMode } from "@/lib/csp";

/**
 * Content-Security-Policy con nonce per request (Next 16: `proxy.ts` sostituisce `middleware.ts`).
 *
 * Il nonce viene scritto sia nell'header `x-nonce` sia nell'header CSP della request:
 * cosÃ¬ Next lo applica da sÃ© agli script che inietta (nessun `'unsafe-inline'`).
 * ModalitÃ  a due stadi con `CSP_MODE=report-only` (default) o `enforce`.
 */
export function proxy(request: NextRequest) {
  const nonce = buildNonce();
  const mode = parseCspMode(process.env.CSP_MODE);
  const csp = buildCsp({
    nonce,
    endpoint: process.env.APPWRITE_ENDPOINT,
    mode,
    isDev: process.env.NODE_ENV === "development",
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(cspHeaderName(mode), csp);
  return response;
}

export const config = {
  matcher: [
    /*
     * Tutte le pagine tranne: API, asset statici di Next, ottimizzazione immagini e favicon.
     * Le richieste di prefetch (`next/link`) non ricevono l'header: il nonce non serve all'HTML non usato.
     */
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};


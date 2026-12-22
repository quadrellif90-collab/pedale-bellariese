import { NextResponse } from "next/server";

/** I browser chiedono /favicon.ico anche senza link in pagina: rimanda alla PNG. */
export function GET(request: Request) {
  return NextResponse.redirect(new URL("/favicon.png", request.url), 308);
}

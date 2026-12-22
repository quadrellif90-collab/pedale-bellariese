import { NextResponse } from "next/server";
import { siteUrl } from "@/lib/seo";

/** I browser chiedono /favicon.ico anche senza link in pagina: rimanda alla PNG.
 *  Base da siteUrl(): dietro il proxy dell'host request.url ha host interno. */
export function GET() {
  return NextResponse.redirect(`${siteUrl()}/favicon.png`, 308);
}

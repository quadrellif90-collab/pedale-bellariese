import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, hasPermission } from "@/lib/auth";
import { emailContent } from "@/lib/notifications";
import { getBaseUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Anteprima server-side dell'email di una comunicazione: stesso HTML dell'invio,
 * con link e immagini assoluti (baseUrl dall'host o APP_URL). Richiede la sessione
 * dello staff con il permesso communications.send.
 */
export async function POST(req: NextRequest) {
  const session = await getSessionUser();
  if (!session) return new NextResponse("Accesso richiesto", { status: 401 });
  if (!hasPermission(session, "communications.send")) return new NextResponse("Non autorizzato", { status: 403 });
  const fd = await req.formData().catch(() => null);
  if (!fd) return new NextResponse("Richiesta non valida", { status: 400 });
  const title = String(fd.get("title") || "").trim() || "Comunicazione";
  const bodyMd = String(fd.get("body_md") || "");
  const category = String(fd.get("category") || "");
  const baseUrl = await getBaseUrl();
  const html = emailContent({
    title,
    bodyMd,
    baseUrl,
    unsubscribeUrl: category === "marketing" ? `${baseUrl}/disiscrizione` : undefined,
  });
  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

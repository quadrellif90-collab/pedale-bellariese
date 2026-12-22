import { NextResponse } from "next/server";
import { getSessionUser, hasPermission } from "@/lib/auth";
import { buildImportTemplate } from "@/lib/import";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const session = await getSessionUser();
  if (!session || !hasPermission(session, "import.manage")) {
    return new NextResponse("Non autorizzato", { status: 403 });
  }
  const buffer = await buildImportTemplate();
  return new NextResponse(buffer as any, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="template-import-soci.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}


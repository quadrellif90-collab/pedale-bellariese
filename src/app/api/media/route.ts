import { NextRequest, NextResponse } from "next/server";
import { getR2Configuration } from "@/lib/r2-config";
import { isR2MediaKey } from "@/lib/r2-keys";
import { downloadMedia } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const SAFE_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/** Proxy pubblico limitato a chiavi media generate; il bucket R2 resta sempre privato. */
export async function GET(req: NextRequest) {
  const fileId = req.nextUrl.searchParams.get("fileId") || "";
  if (!isR2MediaKey(fileId)) return new NextResponse("File non trovato", { status: 404 });

  if (!getR2Configuration().config) {
    return new NextResponse("Archivio media non configurato", { status: 503 });
  }

  try {
    const file = await downloadMedia(fileId);
    if (!SAFE_IMAGE_TYPES.has(file.contentType)) return new NextResponse("File non trovato", { status: 404 });

    return new NextResponse(file.buffer, {
      status: 200,
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": "inline",
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse("File non trovato", { status: 404 });
  }
}

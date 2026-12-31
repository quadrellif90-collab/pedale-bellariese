import { NextRequest, NextResponse } from "next/server";
import { getStorageConfiguration } from "@/lib/storage-config";
import { isStoredMediaKey } from "@/lib/storage-keys";
import { downloadMedia } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const SAFE_MEDIA_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"]);

function mediaFilename(fileId: string): string {
  const base = fileId.split("/").pop() || "documento.pdf";
  return base
    .replace(/^\d{13}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}-/i, "")
    .replace(/["\r\n]/g, "_");
}

/** Proxy pubblico limitato a chiavi media generate; il bucket resta sempre privato. */
export async function GET(req: NextRequest) {
  const fileId = req.nextUrl.searchParams.get("fileId") || "";
  if (!isStoredMediaKey(fileId)) return new NextResponse("File non trovato", { status: 404 });

  if (!getStorageConfiguration().config) {
    return new NextResponse("Archivio media non configurato", { status: 503 });
  }

  try {
    const file = await downloadMedia(fileId);
    if (!SAFE_MEDIA_TYPES.has(file.contentType)) return new NextResponse("File non trovato", { status: 404 });
    const isPdf = file.contentType === "application/pdf";

    return new NextResponse(file.buffer, {
      status: 200,
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": isPdf ? `attachment; filename="${mediaFilename(fileId)}"` : "inline",
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse("File non trovato", { status: 404 });
  }
}

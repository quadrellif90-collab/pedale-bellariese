import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Ping pubblico e leggerissimo: tiene sveglio il servizio senza toccare Firestore o l'archivio. */
export async function GET() {
  return NextResponse.json(
    { ok: true, service: "pedale-bellariese", at: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

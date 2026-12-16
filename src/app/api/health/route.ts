import { NextResponse } from "next/server";
import { isAppwriteConfigured } from "@/lib/appwrite/server";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ ok: true, backendConfigured: isAppwriteConfigured(), service: "pedale-bellariese", at: new Date().toISOString() });
}


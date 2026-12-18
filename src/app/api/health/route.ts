import { NextResponse } from "next/server";
import { getSetting } from "@/lib/firebase/firestore";

export const dynamic = "force-dynamic";

export async function GET() {
  const system = await getSetting<any>("system", {}).catch(() => ({}));
  const firebaseConfigured = !!(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID && process.env.FIREBASE_ADMIN_PROJECT_ID);
  return NextResponse.json({ ok: true, backendConfigured: firebaseConfigured, service: "pedale-bellariese", at: new Date().toISOString() });
}
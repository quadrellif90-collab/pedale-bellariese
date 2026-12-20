import "server-only";
import { GoogleAuth, type OAuth2Client } from "google-auth-library";

const SCOPE = "https://www.googleapis.com/auth/cloud-platform";

/** Client OAuth con le credenziali del service account Admin SDK (scope cloud-platform). */
export async function googleApiClient(): Promise<OAuth2Client> {
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!clientEmail || !privateKey) {
    throw new Error("Credenziali Admin mancanti: servono FIREBASE_ADMIN_CLIENT_EMAIL e FIREBASE_ADMIN_PRIVATE_KEY.");
  }
  const auth = new GoogleAuth({
    credentials: { client_email: clientEmail, private_key: privateKey },
    scopes: [SCOPE],
  });
  return (await auth.getClient()) as OAuth2Client;
}

export type GoogleRequestInit = {
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
};

/** Chiamata JSON a un'API Google: restituisce sempre stato e corpo, senza lanciare per gli errori HTTP. */
export async function googleRequest(
  baseUrl: string,
  path: string,
  init: GoogleRequestInit,
): Promise<{ status: number; data: any }> {
  const client = await googleApiClient();
  const { token } = await client.getAccessToken();
  const res = await fetch(`${baseUrl}${path}`, {
    method: init.method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const text = await res.text().catch(() => "");
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

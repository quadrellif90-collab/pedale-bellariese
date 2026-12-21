import "server-only";

import { FIREBASE_WEB_DEFAULTS } from "@/lib/project-defaults";

/**
 * Client REST di Firebase Identity Toolkit (server-side).
 * L'SDK client non può girare dentro le Server Actions: l'accesso con email e
 * password avviene quindi via REST e l'idToken ricevuto viene convertito in
 * session cookie dall'Admin SDK (`src/lib/firebase/auth.ts`).
 */

export class IdentityError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const DESCRIPTIONS: Record<string, string> = {
  EMAIL_NOT_FOUND: "Email o password non corretti.",
  INVALID_PASSWORD: "Email o password non corretti.",
  INVALID_LOGIN_CREDENTIALS: "Email o password non corretti.",
  INVALID_EMAIL: "Email non valida.",
  USER_DISABLED: "Account disattivato: contatta la segreteria.",
  EMAIL_EXISTS: "Esiste già un account con questa email.",
  WEAK_PASSWORD: "La password non rispetta i requisiti (almeno 8 caratteri).",
  TOO_MANY_ATTEMPTS_TRY_LATER: "Troppi tentativi ravvicinati: riprova più tardi.",
  OPERATION_NOT_ALLOWED: "Accesso con email e password non abilitato nel progetto Firebase.",
  PASSWORD_LOGIN_DISABLED: "Accesso con email e password non abilitato nel progetto Firebase.",
  CONFIGURATION_NOT_FOUND: "NEXT_PUBLIC_FIREBASE_API_KEY non configurata.",
};

export function isFirebaseClientConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_FIREBASE_API_KEY || FIREBASE_WEB_DEFAULTS.apiKey);
}

async function call(path: string, body: Record<string, unknown>): Promise<any> {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY || FIREBASE_WEB_DEFAULTS.apiKey;
  if (!apiKey) throw new IdentityError("CONFIGURATION_NOT_FOUND", DESCRIPTIONS.CONFIGURATION_NOT_FOUND);
  let res: Response;
  try {
    res = await fetch(`https://identitytoolkit.googleapis.com/v1/${path}?key=${apiKey}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch (error) {
    throw new IdentityError("NETWORK_ERROR", `Impossibile contattare Firebase Auth: ${error instanceof Error ? error.message : String(error)}`);
  }
  const text = await res.text().catch(() => "");
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const code = String(data?.error?.message || res.status);
    throw new IdentityError(code, DESCRIPTIONS[code] || `Firebase Auth ha risposto ${res.status}.`);
  }
  return data;
}

/** Accesso con email e password. Restituisce l'idToken da convertire in sessione. */
export async function identitySignIn(email: string, password: string): Promise<{
  idToken: string;
  localId: string;
  email: string;
  displayName: string;
}> {
  const data = await call("accounts:signInWithPassword", { email, password, returnSecureToken: true });
  return {
    idToken: String(data?.idToken || ""),
    localId: String(data?.localId || ""),
    email: String(data?.email || email),
    displayName: String(data?.displayName || ""),
  };
}

/**
 * Inviti operatori da link firmato monouso: funzioni pure per scadenza,
 * token HMAC e controllo dello stato dell'invito. Nessun accesso a Firestore:
 * il token è legato a id invito, email, ruolo e scadenza ed è firmato con il
 * segreto email dell'app.
 */

import { addDays, hmacToken, normalizeEmail, todayInRome, verifyHmacToken } from "./utils";

export const OPERATOR_INVITE_DEFAULT_DAYS = 7;
export const OPERATOR_INVITE_STATUS_PENDING = "in_attesa";
export const OPERATOR_INVITE_STATUS_USED = "usato";
export const OPERATOR_INVITE_STATUS_CANCELLED = "annullato";

export type OperatorInviteStatus = "in_attesa" | "usato" | "annullato";

export type OperatorInviteDisplayStatus = "in_attesa" | "usato" | "scaduto" | "annullato";

export type OperatorInviteTokenData = {
  id: string;
  email: string;
  roleId: string;
  expiresOn: string;
};

export type OperatorInviteCheck = "valid" | "expired" | "used" | "invalid";

export type OperatorInviteExpiryResult =
  | { ok: true; expiresOn: string }
  | { ok: false; error: string };

function isValidYmd(value: string): boolean {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Scadenza predefinita dell'invito: oggi a Roma più i giorni predefiniti. */
export function defaultOperatorInviteExpiry(today = todayInRome()): string {
  return addDays(today, OPERATOR_INVITE_DEFAULT_DAYS);
}

/** Valida la scadenza scelta dall'amministratore (YYYY-MM-DD, oggi o futura). */
export function validateOperatorInviteExpiry(
  value: unknown,
  today = todayInRome(),
): OperatorInviteExpiryResult {
  const expiresOn = String(value ?? "").trim();
  if (!isValidYmd(expiresOn)) return { ok: false, error: "Inserisci una scadenza valida per l'invito." };
  if (expiresOn < today) return { ok: false, error: "La scadenza dell'invito non può essere nel passato." };
  return { ok: true, expiresOn };
}

/** Vero se la scadenza è mancante, non valida o precedente a oggi (YYYY-MM-DD). */
export function isOperatorInviteExpired(expiresOn: unknown, today = todayInRome()): boolean {
  const value = String(expiresOn ?? "").trim();
  if (!isValidYmd(value)) return true;
  return value < today;
}

/** Stato mostrato nell'elenco degli inviti: in attesa, usato, scaduto o annullato. */
export function operatorInviteDisplayStatus(
  invite: any,
  today = todayInRome(),
): OperatorInviteDisplayStatus {
  const status = String(invite?.status || "");
  if (status === OPERATOR_INVITE_STATUS_USED) return "usato";
  if (status === OPERATOR_INVITE_STATUS_CANCELLED) return "annullato";
  if (status === OPERATOR_INVITE_STATUS_PENDING) {
    return isOperatorInviteExpired(invite?.expiresOn, today) ? "scaduto" : "in_attesa";
  }
  return "scaduto";
}

export function operatorInviteDisplayStatusLabel(status: OperatorInviteDisplayStatus): string {
  if (status === "in_attesa") return "In attesa";
  if (status === "usato") return "Usato";
  if (status === "annullato") return "Annullato";
  return "Scaduto";
}

/** Contenuto firmato del token: lega id, email normalizzata, ruolo e scadenza. */
export function operatorInviteTokenPayload(invite: OperatorInviteTokenData): string {
  return `invito|${invite.id}|${normalizeEmail(invite.email)}|${invite.roleId}|${invite.expiresOn}`;
}

/** Token del link `/invito/<token>`: `id.scadenza.firma`. */
export function signOperatorInviteToken(invite: OperatorInviteTokenData, secret: string): string {
  const mac = hmacToken(operatorInviteTokenPayload(invite), secret);
  return `${invite.id}.${invite.expiresOn}.${mac}`;
}

export function parseOperatorInviteToken(token: unknown): { id: string; expiresOn: string; mac: string } | null {
  const raw = String(token ?? "").trim();
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [id, expiresOn, mac] = parts;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
  if (!isValidYmd(expiresOn)) return null;
  if (!/^[a-f0-9]{64}$/.test(mac)) return null;
  return { id, expiresOn, mac };
}

/** Verifica firma, id e scadenza del token rispetto al documento d'invito. */
export function verifyOperatorInviteToken(
  token: unknown,
  invite: OperatorInviteTokenData,
  secret: string,
): boolean {
  const parsed = parseOperatorInviteToken(token);
  if (!parsed) return false;
  if (parsed.id !== invite.id || parsed.expiresOn !== invite.expiresOn) return false;
  return verifyHmacToken(operatorInviteTokenPayload(invite), parsed.mac, secret);
}

/**
 * Stato dell'invito per il link: valido, scaduto, già usato o non valido
 * (token manomesso, dati incoerenti o firma errata).
 */
export function checkOperatorInvite(input: {
  invite?: any;
  token?: unknown;
  secret: string;
  today?: string;
}): OperatorInviteCheck {
  const today = String(input.today || todayInRome());
  const invite = input.invite;
  if (!invite || typeof invite !== "object") return "invalid";
  const data: OperatorInviteTokenData = {
    id: String(invite.id || ""),
    email: String(invite.email || ""),
    roleId: String(invite.roleId || ""),
    expiresOn: String(invite.expiresOn || ""),
  };
  if (!data.id || !data.email || !data.roleId || !isValidYmd(data.expiresOn)) return "invalid";
  if (!verifyOperatorInviteToken(input.token, data, input.secret)) return "invalid";
  if (invite.status === OPERATOR_INVITE_STATUS_USED) return "used";
  if (invite.status !== OPERATOR_INVITE_STATUS_PENDING) return "invalid";
  if (data.expiresOn < today) return "expired";
  return "valid";
}

export function operatorInviteErrorMessage(status: Exclude<OperatorInviteCheck, "valid">): string {
  if (status === "expired") {
    return "Questo invito è scaduto: chiedi alla segreteria del club di generarne uno nuovo.";
  }
  if (status === "used") {
    return "Questo invito è già stato utilizzato: se devi accedere usa la pagina di login o chiedi un nuovo invito.";
  }
  return "Il link di invito non è valido o è stato modificato: chiedi alla segreteria del club di generarne uno nuovo.";
}

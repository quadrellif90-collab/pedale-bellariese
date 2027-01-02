import { createHash, timingSafeEqual } from "node:crypto";

export type MemberActivationState =
  | "pending"
  | "processing"
  | "completed"
  | "revoked"
  | "invalid";

export function memberActivationCompleted(member: any): boolean {
  return Boolean(
    member &&
      member.userId &&
      member.wizardCompletedAt &&
      (member.inviteStatus === "usato" || member.inviteConsumedAt),
  );
}

/**
 * Stato mostrato dal link personale. Il token viene verificato dal chiamante:
 * questa funzione non autorizza mai da sola l'accesso ai dati della scheda.
 */
export function memberActivationState(member: any, tokenValid: boolean): MemberActivationState {
  if (!member || !tokenValid) return "invalid";
  if (memberActivationCompleted(member)) return "completed";
  if (member.inviteStatus === "annullato") return "revoked";
  if (member.inviteStatus === "elaborazione") return "processing";
  if (member.inviteStatus === "in_attesa" && member.inviteNonce && !member.userId) return "pending";
  return "invalid";
}

/** Hash non reversibile del link, per riconoscere lo stesso invito dopo il consumo. */
export function memberInviteTokenHash(token: string): string {
  return createHash("sha256").update(String(token || "")).digest("hex");
}

export function memberInviteTokenHashMatches(member: any, token: string): boolean {
  const expected = String(member?.inviteTokenHash || "");
  if (!/^[a-f0-9]{64}$/i.test(expected) || !token) return false;
  const actual = memberInviteTokenHash(token);
  return timingSafeEqual(Buffer.from(expected.toLowerCase()), Buffer.from(actual));
}

/**
 * Impronta firmata dell'invito. Lo stato è volutamente escluso: claim,
 * elaborazione e completamento non devono trasformare un link appena usato
 * in un falso "scaduto". Revoca/reinvio cambiano il nonce e lo invalidano.
 */
export function memberInviteFingerprint(member: any): string {
  if (!member) return "missing";
  if (!member.inviteNonce) return "";
  const email = String(member.inviteEmail || member.email || "").trim().toLowerCase();
  return [
    member.inviteNonce,
    email,
    (member.inviteRoleIds || []).join(","),
    JSON.stringify(member.invitePermissionOverrides || {}),
  ].join("|");
}

/** Impronte emesse prima dell'allineamento inviti sicuri, da accettare in verifica. */
export function legacyMemberInviteFingerprints(member: any): string[] {
  if (!member?.inviteNonce) return [];
  const roles = (member.inviteRoleIds || []).join(",");
  return ["in_attesa", "elaborazione", "usato"].map(
    (status) => `${status}|${member.inviteNonce}|${roles}`,
  );
}

export function memberActivationClaimIsStale(member: any, now = Date.now()): boolean {
  if (member?.inviteStatus !== "elaborazione" || member?.userId) return false;
  const claimedAt = Date.parse(String(member.inviteClaimedAt || ""));
  return !Number.isFinite(claimedAt) || now - claimedAt > 10 * 60 * 1000;
}

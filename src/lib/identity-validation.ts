import { createHash, randomInt, timingSafeEqual } from "node:crypto";

export type PhoneVerificationMode = "off" | "optional" | "required";
export type PhoneVerificationChannel = "sms" | "telegram" | "email";

export function normalizeIdentitySettings(raw: any = {}) {
  const mode: PhoneVerificationMode = ["off", "optional", "required"].includes(raw?.phone_verification_mode)
    ? raw.phone_verification_mode
    : "optional";
  return {
    phone_verification_mode: mode,
    sms_cost_note: String(raw?.sms_cost_note || "SMS a pagamento secondo provider; nessun invio finché provider non configurato.").slice(0, 240),
  };
}

/** Normalizza cellulari italiani e internazionali in E.164. */
export function normalizePhone(value: unknown): string {
  let raw = String(value || "").trim().replace(/[\s()./-]/g, "");
  if (raw.startsWith("00")) raw = `+${raw.slice(2)}`;
  if (!raw.startsWith("+")) {
    const digits = raw.replace(/\D/g, "");
    if (/^3\d{8,9}$/.test(digits)) raw = `+39${digits}`;
    else if (/^39(3\d{8,9})$/.test(digits)) raw = `+${digits}`;
    else return "";
  }
  return /^\+[1-9]\d{7,14}$/.test(raw) && (!raw.startsWith("+39") || /^\+393\d{8,9}$/.test(raw)) ? raw : "";
}
export const isValidPhone = (value: unknown) => Boolean(normalizePhone(value));
export function maskPhone(value: unknown): string {
  const phone = normalizePhone(value);
  return phone ? `${phone.slice(0, 3)}•••••${phone.slice(-3)}` : "telefono non valido";
}
export function maskEmail(value: unknown): string {
  const [user, domain] = String(value || "").trim().toLowerCase().split("@");
  return user && domain ? `${user.slice(0, 1)}***@${domain}` : "email";
}

const CF_MONTHS: Record<string, number> = { A:1,B:2,C:3,D:4,E:5,H:6,L:7,M:8,P:9,R:10,S:11,T:12 };
const CF_ODD: Record<string, number> = {
  "0":1,"1":0,"2":5,"3":7,"4":9,"5":13,"6":15,"7":17,"8":19,"9":21,
  A:1,B:0,C:5,D:7,E:9,F:13,G:15,H:17,I:19,J:21,K:2,L:4,M:18,N:20,O:11,P:3,Q:6,R:8,S:12,T:14,U:16,V:10,W:22,X:25,Y:24,Z:23,
};
const OMOCODIA: Record<string, string> = { L:"0",M:"1",N:"2",P:"3",Q:"4",R:"5",S:"6",T:"7",U:"8",V:"9" };
const cfDigit = (ch: string) => /\d/.test(ch) ? ch : OMOCODIA[ch] || "";

export function validateFiscalCode(value: unknown, birthDate = "", gender = "") {
  const cf = String(value || "").replace(/[^a-z0-9]/gi, "").toUpperCase();
  if (!cf) return { ok: true, present: false, errors: [] as string[], decoded: null as null | { day:number; month:number; year2:number; sex:"M"|"F" } };
  const errors: string[] = [];
  if (!/^[A-Z]{6}[0-9LMNPQRSTUV]{2}[ABCDEHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/.test(cf)) {
    return { ok: false, present: true, errors: ["formato"], decoded: null };
  }
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    const ch = cf[i];
    sum += i % 2 === 0 ? CF_ODD[ch] : (/\d/.test(ch) ? Number(ch) : ch.charCodeAt(0) - 65);
  }
  if (String.fromCharCode(65 + (sum % 26)) !== cf[15]) errors.push("checksum");
  const year2 = Number(`${cfDigit(cf[6])}${cfDigit(cf[7])}`);
  const month = CF_MONTHS[cf[8]];
  const rawDay = Number(`${cfDigit(cf[9])}${cfDigit(cf[10])}`);
  const sex = rawDay > 40 ? "F" : "M";
  const day = rawDay > 40 ? rawDay - 40 : rawDay;
  if (!month || day < 1 || day > 31) errors.push("data-codificata");
  if (birthDate) {
    const [y, m, d] = birthDate.slice(0, 10).split("-").map(Number);
    if (!y || y % 100 !== year2 || m !== month || d !== day) errors.push("nascita-non-coerente");
  }
  const g = gender.trim().toUpperCase();
  if ((g === "M" || g === "F") && g !== sex) errors.push("sesso-non-coerente");
  return { ok: errors.length === 0, present: true, errors, decoded: { day, month, year2, sex } };
}

const challengeHash = (memberId: string, phone: string, code: string) =>
  createHash("sha256").update(`${memberId}:${phone}:${code}`).digest("hex");

export function createPhoneChallenge(memberId: string, phoneValue: unknown, channel: PhoneVerificationChannel, now = Date.now()) {
  const phone = normalizePhone(phoneValue);
  if (!phone) throw new Error("Numero di cellulare non valido.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  return {
    code,
    record: {
      phone,
      channel,
      codeHash: challengeHash(memberId, phone, code),
      expiresAt: new Date(now + 10 * 60 * 1000).toISOString(),
      attempts: 0,
      requestedAt: new Date(now).toISOString(),
    },
  };
}

export function verifyPhoneChallenge(memberId: string, record: any, phoneValue: unknown, codeValue: unknown, now = Date.now()) {
  const phone = normalizePhone(phoneValue);
  const code = String(codeValue || "").replace(/\D/g, "");
  if (!record?.codeHash || !phone || record.phone !== phone) return { ok: false, reason: "Codice telefono non richiesto per questo numero.", attempts: Number(record?.attempts || 0) };
  if (Number(record.attempts || 0) >= 5) return { ok: false, reason: "Troppi tentativi: richiedi un nuovo codice.", attempts: Number(record.attempts) };
  if (!record.expiresAt || new Date(record.expiresAt).getTime() <= now) return { ok: false, reason: "Codice telefono scaduto: richiedine uno nuovo.", attempts: Number(record.attempts || 0) };
  const expected = Buffer.from(String(record.codeHash));
  const actual = Buffer.from(challengeHash(memberId, phone, code));
  const ok = code.length === 6 && expected.length === actual.length && timingSafeEqual(expected, actual);
  return { ok, reason: ok ? "" : "Codice telefono non corretto.", attempts: Number(record.attempts || 0) + (ok ? 0 : 1) };
}

export function phoneIsVerified(member: any): boolean {
  const phone = normalizePhone(member?.phone);
  return Boolean(phone && member?.phoneVerifiedAt && normalizePhone(member?.phoneVerifiedNumber || member?.phone) === phone);
}

export function identityVerificationSummary(member: any, user: any = null) {
  return {
    emailVerified: Boolean(user?.emailVerified || member?.emailVerifiedAt),
    emailVerifiedAt: member?.emailVerifiedAt || "",
    phoneVerified: phoneIsVerified(member),
    phoneVerifiedAt: phoneIsVerified(member) ? member.phoneVerifiedAt : "",
    phoneChannel: phoneIsVerified(member) ? String(member.phoneVerifiedChannel || "") : "",
    identityVerified: Boolean(member?.identityVerifiedAt),
    identityReasons: Array.isArray(member?.identityVerifiedReasons) ? member.identityVerifiedReasons : [],
  };
}

export function smsProviderConfigured(env: Record<string, string | undefined> = process.env): boolean {
  try {
    const url = new URL(String(env.SMS_WEBHOOK_URL || ""));
    return url.protocol === "https:" && Boolean(env.SMS_WEBHOOK_TOKEN);
  } catch { return false; }
}

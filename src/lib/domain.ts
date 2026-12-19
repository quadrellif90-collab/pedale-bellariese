import {
  addDays,
  ageFromBirthDate,
  diffDays,
  nextOccurrenceDate,
  parseJson,
  todayInRome,
  verifyHmacToken,
} from "./utils";
import { DEFAULT_REMINDERS, mergePrefs, type ReminderSettings } from "./defaults";

export type CertStatus = {
  code: "assente" | "in_attesa" | "rifiutato" | "scaduto" | "in_scadenza" | "valido";
  label: string;
  tone: "neutral" | "warn" | "danger" | "ok";
  daysLeft: number | null;
};

export function certificateStatus(
  cert: any,
  warningDays = DEFAULT_REMINDERS.certificate_warning_days,
  today = todayInRome(),
): CertStatus {
  if (!cert) return { code: "assente", label: "Nessun certificato", tone: "neutral", daysLeft: null };
  if (cert.review_status === "rifiutato") {
    return { code: "rifiutato", label: "Rifiutato", tone: "danger", daysLeft: null };
  }
  if (cert.review_status === "in_attesa") {
    return { code: "in_attesa", label: "In attesa di verifica", tone: "warn", daysLeft: null };
  }
  const expires = String(cert.expires_on || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expires)) {
    return { code: "in_attesa", label: "Data mancante", tone: "warn", daysLeft: null };
  }
  const daysLeft = diffDays(today, expires);
  if (daysLeft < 0) return { code: "scaduto", label: "Scaduto", tone: "danger", daysLeft };
  if (daysLeft <= warningDays) {
    return {
      code: "in_scadenza",
      label: daysLeft === 0 ? "Scade oggi" : `In scadenza tra ${daysLeft} gg`,
      tone: "warn",
      daysLeft,
    };
  }
  return { code: "valido", label: "Valido", tone: "ok", daysLeft };
}

export function latestCertificateByMember(certs: any[]): Record<string, any> {
  const map: Record<string, any> = {};
  for (const cert of certs || []) {
    const current = map[cert.member_id];
    const exp = String(cert.expires_on || "");
    if (!current) {
      map[cert.member_id] = cert;
      continue;
    }
    const curApproved = current.review_status === "approvato";
    const newApproved = cert.review_status === "approvato";
    if (newApproved && !curApproved) map[cert.member_id] = cert;
    else if (newApproved === curApproved && exp > String(current.expires_on || "")) {
      map[cert.member_id] = cert;
    }
  }
  return map;
}

function ts(value: any): number {
  const t = Date.parse(String(value || ""));
  return Number.isNaN(t) ? 0 : t;
}

export function campaignEffectiveStatus(c: any, now = new Date().toISOString()): string {
  if (!c) return "draft";
  if (c.status === "draft") return "draft";
  if (c.status === "completed") return "completed";
  if (c.status === "closed") return "closed";
  const nowTs = ts(now);
  if (c.opens_at && nowTs < ts(c.opens_at)) return "scheduled";
  if (c.closes_at && nowTs > ts(c.closes_at)) return "closed";
  return "open";
}

export function campaignStatusLabel(status: string): string {
  switch (status) {
    case "open":
      return "Ordini aperti";
    case "scheduled":
      return "In apertura";
    case "closed":
      return "Ordini chiusi";
    case "completed":
      return "Consegnato";
    default:
      return "Bozza";
  }
}

export function eventRegistrationState(event: any, now = new Date().toISOString()) {
  if (!event || event.status !== "published") {
    return { open: false, reason: "Evento non pubblicato" };
  }
  const nowTs = ts(now);
  if (event.reg_opens_at && nowTs < ts(event.reg_opens_at)) {
    return { open: false, reason: "Iscrizioni non ancora aperte" };
  }
  if (event.reg_closes_at && nowTs > ts(event.reg_closes_at)) {
    return { open: false, reason: "Iscrizioni chiuse" };
  }
  return { open: true, reason: "" };
}

export function upcomingBirthdays(members: any[], daysAhead = 30, today = todayInRome()) {
  const rows: Array<{ member: any; date: string; days: number; turning: number | null }> = [];
  for (const m of members || []) {
    if (!m.birth_date) continue;
    const next = nextOccurrenceDate(m.birth_date, today);
    if (!next) continue;
    const days = diffDays(today, next);
    if (days >= 0 && days <= daysAhead) {
      const age = ageFromBirthDate(m.birth_date, next);
      rows.push({ member: m, date: next, days, turning: age });
    }
  }
  rows.sort((a, b) => a.days - b.days);
  return rows;
}

export function parseOffsets(input: any, fallback = "30, 15, 7, 1"): number[] {
  const raw = String(input ?? "").trim() || fallback;
  const set = new Set<number>();
  for (const part of raw.split(/[,\s;]+/)) {
    const n = Number(part);
    if (Number.isInteger(n) && n >= 0 && n <= 365) set.add(n);
  }
  return Array.from(set).sort((a, b) => b - a);
}

export function remindersFromSetting(raw: any): ReminderSettings {
  const parsed = parseJson<any>(raw, {});
  return { ...DEFAULT_REMINDERS, ...parsed };
}

export function memberIsActive(member: any): boolean {
  return member?.status === "attivo";
}

export function memberHasTag(member: any, tag: string): boolean {
  const wanted = String(tag || "").trim().toLowerCase();
  if (!wanted) return false;
  const tags = Array.isArray(member?.tags) ? member.tags : String(member?.tags || "").split(/[;,]/);
  return tags.some((t) => String(t || "").trim().toLowerCase() === wanted);
}

export function memberPrefs(member: any) {
  return mergePrefs(member?.prefs);
}

export function makeOrderNumber(date = new Date()): string {
  const y = date.getUTCFullYear();
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `PB-${y}-${rand}`;
}

export function membershipStatusLabel(status: string): string {
  switch (status) {
    case "attiva":
      return "Attiva";
    case "in_attesa":
      return "In attesa";
    case "scaduta":
      return "Scaduta";
    case "cessata":
      return "Cessata";
    default:
      return status || "—";
  }
}

export function paymentStatusLabel(status: string): string {
  switch (status) {
    case "pagato":
      return "Pagato";
    case "parziale":
      return "Parziale";
    case "esente":
      return "Esente";
    case "da_pagare":
      return "Da pagare";
    case "rimborsato":
      return "Rimborsato";
    default:
      return status || "Da pagare";
  }
}

export function orderStatusLabel(status: string): string {
  switch (status) {
    case "bozza":
      return "Bozza";
    case "inviata":
      return "Inviata";
    case "confermata":
      return "Confermata";
    case "annullata":
      return "Annullata";
    case "consegnata":
      return "Consegnata";
    default:
      return status || "—";
  }
}

export function registrationStatusLabel(status: string): string {
  switch (status) {
    case "confermata":
      return "Confermata";
    case "lista_attesa":
      return "Lista d'attesa";
    case "annullata":
      return "Annullata";
    default:
      return status || "—";
  }
}

export function nextDateOrEmpty(offset: number): string {
  return addDays(todayInRome(), offset);
}

/** Verifica un token di email utilizzando l'HMAC segreto di sistema. */
export function verifyEmailToken(userId: string, token: string): boolean {
  if (!userId || !token) return false;
  const secret = process.env.EMAIL_VERIFICATION_SECRET || "";
  if (!secret) return false;
  return verifyHmacToken(`member:${userId}`, token, secret);
}


import {
  addDays,
  ageFromBirthDate,
  asDate,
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

/** Legge il primo campo presente (tolera i nomi legacy snake_case su documenti camelCase). */
function pick(obj: any, ...keys: string[]): any {
  for (const key of keys) {
    const value = obj?.[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
}

export function certificateStatus(
  cert: any,
  warningDays = DEFAULT_REMINDERS.certificate_warning_days,
  today = todayInRome(),
): CertStatus {
  if (!cert) return { code: "assente", label: "Nessun certificato", tone: "neutral", daysLeft: null };
  const review = String(pick(cert, "reviewStatus", "review_status") || "");
  if (review === "rifiutato") {
    return { code: "rifiutato", label: "Rifiutato", tone: "danger", daysLeft: null };
  }
  if (review === "in_attesa") {
    return { code: "in_attesa", label: "In attesa di verifica", tone: "warn", daysLeft: null };
  }
  const expires = String(pick(cert, "expiresOn", "expires_on") || "").slice(0, 10);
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
    const memberId = String(pick(cert, "memberId", "member_id") || "");
    if (!memberId) continue;
    const current = map[memberId];
    const exp = String(pick(cert, "expiresOn", "expires_on") || "");
    const review = String(pick(cert, "reviewStatus", "review_status") || "");
    if (!current) {
      map[memberId] = cert;
      continue;
    }
    const curApproved = String(pick(current, "reviewStatus", "review_status") || "") === "approvato";
    const newApproved = review === "approvato";
    if (newApproved && !curApproved) map[memberId] = cert;
    else if (newApproved === curApproved && exp > String(pick(current, "expiresOn", "expires_on") || "")) {
      map[memberId] = cert;
    }
  }
  return map;
}

function ts(value: any): number {
  const d = asDate(value);
  return d ? d.getTime() : 0;
}

export function campaignEffectiveStatus(c: any, now = new Date().toISOString()): string {
  if (!c) return "draft";
  if (c.status === "draft") return "draft";
  if (c.status === "completed") return "completed";
  if (c.status === "closed") return "closed";
  const nowTs = ts(now);
  const opensAt = pick(c, "opensAt", "opens_at");
  const closesAt = pick(c, "closesAt", "closes_at");
  if (opensAt && nowTs < ts(opensAt)) return "scheduled";
  if (closesAt && nowTs > ts(closesAt)) return "closed";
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
  const regOpensAt = pick(event, "regOpensAt", "reg_opens_at");
  const regClosesAt = pick(event, "regClosesAt", "reg_closes_at");
  if (regOpensAt && nowTs < ts(regOpensAt)) {
    return { open: false, reason: "Iscrizioni non ancora aperte" };
  }
  if (regClosesAt && nowTs > ts(regClosesAt)) {
    return { open: false, reason: "Iscrizioni chiuse" };
  }
  return { open: true, reason: "" };
}

export function upcomingBirthdays(members: any[], daysAhead = 30, today = todayInRome()) {
  const rows: Array<{ member: any; date: string; days: number; turning: number | null }> = [];
  for (const m of members || []) {
    const birthDate = String(pick(m, "birthDate", "birth_date") || "");
    if (!birthDate) continue;
    const next = nextOccurrenceDate(birthDate, today);
    if (!next) continue;
    const days = diffDays(today, next);
    if (days >= 0 && days <= daysAhead) {
      const age = ageFromBirthDate(birthDate, next);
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

export function memberStatusLabel(status: string): string {
  switch (status) {
    case "attivo":
      return "Attivo";
    case "in_attesa":
      return "In attesa";
    case "sospeso":
      return "Sospeso";
    case "cessato":
      return "Cessato";
    default:
      return status || "—";
  }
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

/** Fasi di un ordine di vestiario: ordinato → pronto per il ritiro → consegnato (o annullato). */
export type OrderStage = "bozza" | "ordinato" | "pronto_ritiro" | "consegnato" | "annullato";

/** Normalizza lo stato dell'ordine, compresi i valori legacy (inviata, confermata, consegnata, annullata). */
export function orderStage(status: any): OrderStage {
  const s = String(status || "").trim().toLowerCase();
  if (s === "bozza") return "bozza";
  if (s === "annullata" || s === "annullato") return "annullato";
  if (s === "consegnata" || s === "consegnato") return "consegnato";
  if (s === "pronto_ritiro") return "pronto_ritiro";
  return "ordinato";
}

export function orderStatusTone(status: any): "ok" | "warn" | "info" | "danger" | "neutral" {
  switch (orderStage(status)) {
    case "bozza":
      return "warn";
    case "annullato":
      return "danger";
    case "consegnato":
      return "ok";
    case "pronto_ritiro":
      return "warn";
    default:
      return "info";
  }
}

export function orderStatusLabel(status: string): string {
  const s = String(status || "").trim().toLowerCase();
  switch (orderStage(s)) {
    case "bozza":
      return "Bozza";
    case "annullato":
      return "Annullato";
    case "consegnato":
      return "Consegnato";
    case "pronto_ritiro":
      return "Pronto per il ritiro";
    default:
      return "Ordinato";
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


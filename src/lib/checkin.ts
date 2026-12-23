import { certificateStatus, latestCertificateByMember, paymentStatusLabel } from "./domain";
import { sortMembershipsForList } from "./exports";
import { formatTime, fullName, hmacToken, todayInRome } from "./utils";

/* ------------------------------ Link firmato del socio ------------------------------ */

/** Caratteri di firma del link di check-in: 80 bit bastano per un link personale. */
const CHECKIN_SIGNATURE_HEX = 20;

/** Firma il link personale del socio: `<id>.<firma>` (HMAC del solo id del socio). */
export function checkinToken(memberId: string, secret: string): string {
  const id = String(memberId || "").trim();
  if (!id || !secret) return "";
  return `${id}.${hmacToken(`checkin:${id}`, secret).slice(0, CHECKIN_SIGNATURE_HEX)}`;
}

/** Restituisce l'id del socio se la firma del link è valida, altrimenti "". */
export function verifyCheckinToken(token: string, secret: string): string {
  const raw = String(token || "").trim();
  if (!raw || !secret) return "";
  const dot = raw.lastIndexOf(".");
  if (dot <= 0 || dot >= raw.length - 1) return "";
  const id = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const expected = hmacToken(`checkin:${id}`, secret).slice(0, CHECKIN_SIGNATURE_HEX);
  if (sig.length !== expected.length) return "";
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0 ? id : "";
}

/** Link personale del socio: apre la pagina di check-in con la sua scheda già selezionata. */
export function checkinLink(baseUrl: string, memberId: string, secret: string): string {
  const token = checkinToken(memberId, secret);
  if (!token) return "";
  return `${String(baseUrl || "").replace(/\/+$/, "")}/gestione/check-in?socio=${encodeURIComponent(token)}`;
}

/** Segreto della firma del check-in: `checkin_secret` del bootstrap, con ripiego sul cron. */
export function checkinSecret(system: Record<string, any> | null | undefined): string {
  if (system?.checkin_secret) return String(system.checkin_secret);
  if (system?.cron_secret) return `${system.cron_secret}::checkin`;
  return "pedale-dev::checkin";
}

/* --------------------------------- Scelta dell'evento -------------------------------- */

/** Giorno (YYYY-MM-DD in Italia) di un istante ISO; "" se non valido. */
export function romeDay(value: any): string {
  if (!value) return "";
  const dt = new Date(String(value));
  return Number.isNaN(dt.getTime()) ? "" : todayInRome(dt);
}

function byStartAsc(a: any, b: any): number {
  return String(a.startAt || "").localeCompare(String(b.startAt || ""));
}

function byStartDesc(a: any, b: any): number {
  return String(b.startAt || "").localeCompare(String(a.startAt || ""));
}

/** Eventi tra cui scegliere il check-in: prima quelli di oggi, poi i prossimi, poi i passati. */
export function checkinEventChoices(events: any[], today = todayInRome()): any[] {
  const withDay = (events || []).filter((e) => e && e.startAt && romeDay(e.startAt));
  const todays = withDay.filter((e) => romeDay(e.startAt) === today).sort(byStartAsc);
  const upcoming = withDay.filter((e) => romeDay(e.startAt) > today).sort(byStartAsc);
  const past = withDay.filter((e) => romeDay(e.startAt) < today).sort(byStartDesc);
  return [...todays, ...upcoming, ...past];
}

/** Evento predefinito del check-in: quello di oggi, se ce n'è uno solo. */
export function pickCheckinEvent(events: any[], today = todayInRome()): any | null {
  const todays = (events || []).filter((e) => e && e.startAt && romeDay(e.startAt) === today);
  return todays.length === 1 ? todays[0] : null;
}

/* ---------------------------------- Ricerca e righe ---------------------------------- */

/** Soci che corrispondono alla ricerca del check-in: nome, cognome o codice fiscale. */
export function searchCheckinMembers(members: any[], query: string): any[] {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return [];
  return (members || [])
    .filter((m) =>
      m &&
      [m.firstName, m.lastName, `${m.firstName || ""} ${m.lastName || ""}`, `${m.lastName || ""} ${m.firstName || ""}`, m.fiscalCode].some(
        (v) => String(v || "").toLowerCase().includes(q),
      ),
    )
    .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`));
}

/** Iscrizione attiva (non annullata) del socio per l'evento: confermata, altrimenti lista d'attesa. */
export function activeEventRegistration(registrations: any[], memberId: string, eventId: string): any | null {
  const mine = (registrations || []).filter((r) => r && r.memberId === memberId && r.eventId === eventId && r.status !== "annullata");
  if (!mine.length) return null;
  return mine.find((r) => r.status === "confermata") || mine[0];
}

/** Avvisi chiari della riga di check-in: non bloccano la presenza. */
export function checkinWarnings(opts: {
  registration?: any | null;
  cert?: any | null;
  membership?: any | null;
  year: number;
}): string[] {
  const warnings: string[] = [];
  const status = String(opts.registration?.status || "");
  if (!opts.registration) warnings.push("Non iscritto all'evento: con «Presente» si aggiunge a mano.");
  else if (status === "lista_attesa") warnings.push("In lista d'attesa: «Presente» lo conferma e segna la presenza.");
  const cert = certificateStatus(opts.cert || null);
  if (cert.code === "scaduto") warnings.push("Certificato medico scaduto.");
  else if (cert.code === "rifiutato") warnings.push("Certificato medico rifiutato.");
  else if (cert.code === "assente") warnings.push("Nessun certificato medico caricato.");
  else if (cert.code === "in_attesa") warnings.push("Certificato medico in attesa di verifica.");
  const membership = opts.membership || null;
  if (!membership) warnings.push(`Nessun tesseramento per il ${opts.year}.`);
  else if (!["pagato", "esente"].includes(membership.paymentStatus)) {
    warnings.push(`Quota ${opts.year} non pagata (${paymentStatusLabel(membership.paymentStatus)}).`);
  }
  return warnings;
}

export type CheckinRow = {
  memberId: string;
  name: string;
  fiscalCode: string;
  certificateLabel: string;
  certificateTone: "neutral" | "warn" | "danger" | "ok";
  feeLabel: string;
  feeTone: "ok" | "warn";
  registrationId: string;
  registrationStatus: string;
  checkedInAt: string;
  checkedInTime: string;
  addedManually: boolean;
  warnings: string[];
};

/** Riga del check-in: socio, stato di certificato e quota, avvisi e ora di presenza. */
export function buildCheckinRow(
  member: any,
  opts: { registration?: any | null; cert?: any | null; membership?: any | null; year: number },
): CheckinRow {
  const registration = opts.registration || null;
  const cert = certificateStatus(opts.cert || null);
  const membership = opts.membership || null;
  const checkedInAt = registration ? String(registration.checkedInAt || "") : "";
  return {
    memberId: String(member?.id || ""),
    name: fullName(member),
    fiscalCode: String(member?.fiscalCode || ""),
    certificateLabel: cert.label,
    certificateTone: cert.tone,
    feeLabel: membership ? paymentStatusLabel(membership.paymentStatus) : "Nessun tesseramento",
    feeTone: membership && ["pagato", "esente"].includes(membership.paymentStatus) ? "ok" : "warn",
    registrationId: registration ? String(registration.id || "") : "",
    registrationStatus: registration ? String(registration.status || "") : "",
    checkedInAt,
    checkedInTime: checkedInAt ? formatTime(checkedInAt) : "",
    addedManually: Boolean(registration?.addedManually),
    warnings: checkinWarnings({ registration, cert: opts.cert || null, membership, year: opts.year }),
  };
}

export type CheckinData = {
  eventId: string;
  registrations: any[];
  members: any[];
  certs: any[];
  memberships: any[];
  year?: number;
};

/** Mappe di appoggio del check-in: soci, certificati più recenti, quota della stagione. */
function checkinContext(data: CheckinData) {
  const year = data.year ?? Number(todayInRome().slice(0, 4));
  const membersById: Record<string, any> = {};
  for (const m of data.members || []) if (m?.id) membersById[m.id] = m;
  const latest = latestCertificateByMember(data.certs || []);
  const membershipByMember: Record<string, any> = {};
  for (const ms of sortMembershipsForList(data.memberships || [])) {
    if (Number(ms?.seasonYear) !== year || !ms?.memberId) continue;
    if (!membershipByMember[ms.memberId]) membershipByMember[ms.memberId] = ms;
  }
  const rowFor = (member: any, registration?: any | null) =>
    buildCheckinRow(member, {
      registration: registration !== undefined ? registration : activeEventRegistration(data.registrations, member.id, data.eventId),
      cert: latest[member.id] || null,
      membership: membershipByMember[member.id] || null,
      year,
    });
  return { year, membersById, rowFor };
}

/** Righe del check-in: con la ricerca i soci trovati, senza ricerca gli iscritti confermati dell'evento. */
export function buildCheckinRows(data: CheckinData & { query?: string }): CheckinRow[] {
  const ctx = checkinContext(data);
  const query = String(data.query || "").trim();
  if (query) return sortCheckinRows(searchCheckinMembers(data.members, query).map((m) => ctx.rowFor(m)));
  const rows: CheckinRow[] = [];
  const seen = new Set<string>();
  for (const r of data.registrations || []) {
    if (!r || r.eventId !== data.eventId || r.status !== "confermata") continue;
    if (!r.memberId || seen.has(r.memberId)) continue;
    const member = ctx.membersById[r.memberId];
    if (!member) continue;
    seen.add(r.memberId);
    rows.push(ctx.rowFor(member, r));
  }
  return sortCheckinRows(rows);
}

/** Riga del socio selezionato dal QR, anche se non è iscritto all'evento. */
export function buildSelectedCheckinRow(data: CheckinData & { memberId: string }): CheckinRow | null {
  const ctx = checkinContext(data);
  const member = ctx.membersById[data.memberId];
  return member ? ctx.rowFor(member) : null;
}

/** Ordine delle righe: prima chi non è ancora presente, poi i presenti in fondo (per ora di arrivo). */
export function sortCheckinRows(rows: CheckinRow[]): CheckinRow[] {
  return [...(rows || [])].sort((a, b) => {
    const aIn = a.checkedInAt ? 1 : 0;
    const bIn = b.checkedInAt ? 1 : 0;
    if (aIn !== bIn) return aIn - bIn;
    if (aIn) return String(a.checkedInAt).localeCompare(String(b.checkedInAt)) || a.name.localeCompare(b.name);
    return a.name.localeCompare(b.name);
  });
}

/** Presenze dell'evento: presenti (con ora di check-in) e attesi (iscritti confermati). */
export function eventCheckinCounts(registrations: any[], eventId: string): { present: number; expected: number } {
  let present = 0;
  let expected = 0;
  for (const r of registrations || []) {
    if (!r || r.eventId !== eventId || r.status !== "confermata") continue;
    expected += 1;
    if (r.checkedInAt) present += 1;
  }
  return { present, expected };
}

/**
 * Solleciti in blocco per le quote da incassare: funzioni pure che scelgono i
 * tesseramenti non pagati della stagione corrente (saltando chi ha già
 * ricevuto il sollecito oggi e chi non ha né email né account) e compongono il
 * riepilogo dell'invio. Nessun accesso a Firestore.
 */

import { todayInRome } from "./utils";
import { guardianEmails } from "./guardians";
import { membershipHasUnpaidBalance } from "./membership-installments";

export const MEMBERSHIP_REMINDER_RULE = "membership_payment_reminder";

export type BulkReminderPlanItem = { membership: any; member: any };

export type BulkReminderPlan = {
  year: string;
  toSend: BulkReminderPlanItem[];
  alreadySent: any[];
  skipped: any[];
};

export type BulkReminderPlanInput = {
  memberships?: any[];
  members?: any[];
  dispatches?: any[];
  today?: string;
  year?: number | string;
};

/** Tesseramenti non pagati della stagione corrente da sollecitare, già sollecitati oggi o saltati. */
export function planBulkMembershipReminders(input: BulkReminderPlanInput = {}): BulkReminderPlan {
  const today = String(input?.today || todayInRome());
  const year = String(input?.year ?? today.slice(0, 4)).trim();
  const membersById: Record<string, any> = {};
  for (const member of input?.members || []) {
    if (member?.id) membersById[String(member.id)] = member;
  }
  const remindedToday = new Set<string>();
  for (const dispatch of input?.dispatches || []) {
    if (!dispatch) continue;
    if (dispatch.ruleKey !== MEMBERSHIP_REMINDER_RULE) continue;
    if (dispatch.entityType !== "membership") continue;
    if (dispatch.dueKey !== today) continue;
    const entityId = String(dispatch.entityId || "").trim();
    if (entityId) remindedToday.add(entityId);
  }
  const plan: BulkReminderPlan = { year, toSend: [], alreadySent: [], skipped: [] };
  for (const membership of input?.memberships || []) {
    if (!membership) continue;
    if (String(membership.seasonYear ?? "").trim() !== year) continue;
    if (!membershipHasUnpaidBalance(membership, today)) continue;
    const membershipId = String(membership.id || "").trim();
    if (!membershipId) {
      plan.skipped.push(membership);
      continue;
    }
    if (remindedToday.has(membershipId)) {
      plan.alreadySent.push(membership);
      continue;
    }
    const member = membersById[String(membership.memberId || "")] || null;
    if (
      !member ||
      (!String(member.email || "").trim() && !member.userId && guardianEmails(member, today).length === 0)
    ) {
      plan.skipped.push(membership);
      continue;
    }
    plan.toSend.push({ membership, member });
  }
  return plan;
}

export type BulkReminderSummaryInput = {
  year?: number | string;
  sent?: number;
  alreadySent?: number;
  skipped?: number;
};

export type BulkReminderSummary = {
  year: string;
  sent: number;
  alreadySent: number;
  skipped: number;
  total: number;
  message: string;
};

function count(value: any): number {
  const n = Math.floor(Number(value) || 0);
  return n > 0 ? n : 0;
}

/** Riepilogo leggibile dell'invio in blocco: inviati, già inviati oggi e saltati. */
export function buildBulkReminderSummary(input: BulkReminderSummaryInput = {}): BulkReminderSummary {
  const year = String(input?.year ?? "").trim();
  const sent = count(input?.sent);
  const alreadySent = count(input?.alreadySent);
  const skipped = count(input?.skipped);
  const prefix = year ? `Solleciti quota ${year}` : "Solleciti quota";
  const message = `${prefix}: ${sent} inviati, ${alreadySent} già inviati oggi, ${skipped} saltati.`;
  return { year, sent, alreadySent, skipped, total: sent + alreadySent + skipped, message };
}

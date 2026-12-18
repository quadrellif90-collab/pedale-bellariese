import "server-only";
import {
  listAllDocs,
  listDocs,
  getDoc,
  createDoc,
  updateDoc,
  getSetting,
  where,
  orderBy,
  COLLECTIONS,
} from "@/lib/firebase/firestore";
import { parseOffsets, remindersFromSetting } from "./domain";
import {
  getStaffRecipients,
  processQueue,
  queueBulkMessage,
  resolveAudience,
} from "./notifications";
import { addDays, formatDate, todayInRome } from "./utils";

async function alreadyDispatched(
  ruleKey: string,
  entityType: string,
  entityId: string,
  dueKey: string,
): Promise<boolean> {
  try {
    const rows = await listDocs(
      COLLECTIONS.reminderDispatches,
      [where("rule_key", "==", ruleKey), where("entity_id", "==", entityId)],
      null,
      20,
    );
    return rows.some((r) => r.entity_type === entityType && r.due_key === dueKey);
  } catch {
    return false;
  }
}

async function markDispatched(ruleKey: string, entityType: string, entityId: string, dueKey: string) {
  await createDoc(COLLECTIONS.reminderDispatches, {
    rule_key: ruleKey,
    entity_type: entityType,
    entity_id: entityId,
    due_key: dueKey,
    sent_at: new Date().toISOString(),
  }).catch(() => undefined);
}

function isoWeekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function birthdayBody(
  rows: Array<{ member: any; date: string; days: number; turning: number | null }>,
): string {
  return rows
    .map((r) => {
      const name = `${r.member.first_name || ""} ${r.member.last_name || ""}`.trim();
      const when = r.days === 0 ? "oggi" : r.days === 1 ? "domani" : `il ${formatDate(r.date)}`;
      const age = r.turning ? ` (${r.turning} anni)` : "";
      return `- **${name}** — ${when}${age}`;
    })
    .join("\n");
}

export async function runReminders(): Promise<{
  queued: number;
  certificates: number;
  memberships: number;
  campaigns: number;
  birthdays: number;
}> {
  const summary = { queued: 0, certificates: 0, memberships: 0, campaigns: 0, birthdays: 0 };
  const today = todayInRome();
  const cfg = remindersFromSetting(await getSetting("reminders", {}));
  const members = await listAllDocs(COLLECTIONS.members, [], orderBy("createdAt", "desc"), 5000).catch(() => []);
  const membersById: Record<string, any> = {};
  for (const m of members) membersById[m.id] = m;

  // 1. Certificati medici
  const certOffsets = parseOffsets(cfg.cert_days_before);
  const certs = await listAllDocs(
    COLLECTIONS.medicalCertificates,
    [where("review_status", "==", "approvato")],
    null,
    5000,
  ).catch(() => []);
  for (const cert of certs) {
    const member = membersById[cert.member_id];
    if (!member || !cert.expires_on) continue;
    for (const offset of certOffsets) {
      const target = addDays(today, offset);
      if (cert.expires_on !== target) continue;
      const ruleKey = `cert_${offset}`;
      if (await alreadyDispatched(ruleKey, "certificate", cert.id, cert.expires_on)) continue;
      const title = offset === 0 ? "Certificato medico: scade oggi" : `Certificato medico in scadenza tra ${offset} giorni`;
      const bodyMd = `Ciao ${member.first_name || ""},

il tuo certificato medico **${cert.cert_type || ""}** ${offset === 0 ? "scade oggi" : `scade il **${formatDate(cert.expires_on)}**`}.

Carica il rinnovo dalla tua area soci, sezione Certificati, così la segreteria potrà verificarlo in tempo.`;

      const res = await queueBulkMessage({
        title,
        subject: title,
        bodyMd,
        category: "servizio",
        channels: ["inapp", "email"],
        recipients: [
          {
            type: "member",
            id: member.id,
            name: `${member.first_name || ""} ${member.last_name || ""}`.trim(),
            email: member.email || "",
            userId: member.user_id || undefined,
            prefs: member.prefs || undefined,
          },
        ],
        processNow: false,
      });
      summary.queued += res.queued;
      summary.certificates++;
      await markDispatched(ruleKey, "certificate", cert.id, cert.expires_on);
    }
  }

  // 2. Tesseramenti
  const membershipOffsets = parseOffsets(cfg.membership_days_before);
  const memberships = await listAllDocs(COLLECTIONS.memberships, [], null, 5000).catch(() => []);
  for (const ms of memberships) {
    if (!ms.valid_until) continue;
    if (ms.status === "attiva" && ms.valid_until < today) {
      await updateDoc(COLLECTIONS.memberships, ms.id, { status: "scaduta", updated_at: new Date().toISOString() }).catch(() => undefined);
      continue;
    }
    if (ms.status !== "attiva") continue;
    const member = membersById[ms.member_id];
    if (!member) continue;
    for (const offset of membershipOffsets) {
      if (ms.valid_until !== addDays(today, offset)) continue;
      const ruleKey = `membership_${offset}`;
      if (await alreadyDispatched(ruleKey, "membership", ms.id, ms.valid_until)) continue;
      const title = offset === 0 ? "Tesseramento: scade oggi" : `Tesseramento in scadenza tra ${offset} giorni`;
      const bodyMd = `Ciao ${member.first_name || ""},

il tuo tesseramento **${ms.membership_type_name || ms.season_year || ""}** ${offset === 0 ? "scade oggi" : `scade il **${formatDate(ms.valid_until)}**`}.

Per rinnovare contatta la segreteria o passa in sede: trovi lo stato del tesseramento nella tua area soci.`;
      const res = await queueBulkMessage({
        title,
        subject: title,
        bodyMd,
        category: "servizio",
        channels: ["inapp", "email"],
        recipients: [
          {
            type: "member",
            id: member.id,
            name: `${member.first_name || ""} ${member.last_name || ""}`.trim(),
            email: member.email || "",
            userId: member.user_id || undefined,
            prefs: member.prefs || undefined,
          },
        ],
        processNow: false,
      });
      summary.queued += res.queued;
      summary.memberships++;
      await markDispatched(ruleKey, "membership", ms.id, ms.valid_until);
    }
  }

  // 3. Campagne vestiario (apertura/chiusura)
  const campaignOffsets = parseOffsets(cfg.campaign_days_before);
  const campaigns = await listAllDocs(COLLECTIONS.orderCampaigns, [], null, 500).catch(() => []);
  const activeMembers = await resolveAudience({ kind: "members", status: "attivo" }, "informativa");
  for (const c of campaigns) {
    if (!c.opens_at && !c.closes_at) continue;
    if (c.status === "open" && c.closes_at && new Date(c.closes_at).getTime() < Date.now()) {
      await updateDoc(COLLECTIONS.orderCampaigns, c.id, { status: "closed" }).catch(() => undefined);
    }
    for (const offset of campaignOffsets) {
      const target = addDays(today, offset);
      if (c.opens_at && c.opens_at.slice(0, 10) === target) {
        const ruleKey = `campaign_open_${offset}`;
        if (!(await alreadyDispatched(ruleKey, "campaign", c.id, c.opens_at.slice(0, 10)))) {
          const title = offset === 0 ? `Ordini vestiario aperti: ${c.name}` : `Ordini vestiario: ${c.name} apre tra ${offset} giorni`;
          const bodyMd = `La campagna ordini **${c.name}** ${offset === 0 ? "è aperta da oggi" : `apre il **${formatDate(c.opens_at)}**`}.

Consulta capi, taglie e scadenze nella sezione Vestiario della tua area soci.`;
          const res = await queueBulkMessage({
            title,
            subject: title,
            bodyMd,
            category: "informativa",
            channels: ["inapp", "email"],
            recipients: activeMembers,
            audience: { kind: "members", status: "attivo" },
            processNow: false,
          });
          summary.queued += res.queued;
          summary.campaigns++;
          await markDispatched(ruleKey, "campaign", c.id, c.opens_at.slice(0, 10));
        }
      }
      if (c.closes_at && c.closes_at.slice(0, 10) === target) {
        const ruleKey = `campaign_close_${offset}`;
        if (!(await alreadyDispatched(ruleKey, "campaign", c.id, c.closes_at.slice(0, 10)))) {
          const title = offset === 0 ? `Ultimo giorno per ordinare: ${c.name}` : `Ordini vestiario: ${c.name} chiude tra ${offset} giorni`;
          const bodyMd = `La campagna ordini **${c.name}** ${offset === 0 ? "chiude oggi" : `chiude il **${formatDate(c.closes_at)}**`}.

Se vuoi fare un ordine, entra nella sezione Vestiario della tua area soci.`;
          const res = await queueBulkMessage({
            title,
            subject: title,
            bodyMd,
            category: "informativa",
            channels: ["inapp", "email"],
            recipients: activeMembers,
            audience: { kind: "members", status: "attivo" },
            processNow: false,
          });
          summary.queued += res.queued;
          summary.campaigns++;
          await markDispatched(ruleKey, "campaign", c.id, c.closes_at.slice(0, 10));
        }
      }
    }
  }

  // 4. Digest compleanni per lo staff
  if (cfg.birthday_digest) {
    const jsDay = new Date().getDay();
    const isoDay = jsDay === 0 ? 7 : jsDay;
    if (Number(cfg.birthday_digest_day || 1) === isoDay) {
      const weekKey = isoWeekKey();
      if (!(await alreadyDispatched("birthday_digest", "week", weekKey, weekKey))) {
        const rows: Array<{ member: any; date: string; days: number; turning: number | null }> = [];
        for (const m of members) {
          if (m.status !== "attivo" || !m.birth_date) continue;
          const [, bm, bd] = String(m.birth_date).split("-");
          if (!bm || !bd) continue;
          const year = Number(today.slice(0, 4));
          let candidate = `${year}-${bm}-${bd}`;
          if (candidate < today) candidate = `${year + 1}-${bm}-${bd}`;
          const days = Math.round((Date.parse(`${candidate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
          if (days >= 0 && days <= 7) {
            const age = Number(candidate.slice(0, 4)) - Number(String(m.birth_date).slice(0, 4));
            rows.push({ member: m, date: candidate, days, turning: age });
          }
        }
        if (rows.length) {
          rows.sort((a, b) => a.days - b.days);
          const staff = await getStaffRecipients(["admin", "segreteria", "comunicazioni"]);
          if (staff.length) {
            const res = await queueBulkMessage({
              title: "Compleanni della settimana",
              subject: "Pedale Bellariese · compleanni della settimana",
              bodyMd: `Ecco i compleanni dei soci nei prossimi 7 giorni:\n\n${birthdayBody(rows)}`,
              category: "servizio",
              channels: ["email"],
              recipients: staff,
              processNow: false,
            });
            summary.queued += res.queued;
            summary.birthdays = rows.length;
            await markDispatched("birthday_digest", "week", weekKey, weekKey);
          }
        }
      }
    }
  }

  const processed = await processQueue(60);
  summary.queued = processed.sent + processed.retry;
  return summary;
}
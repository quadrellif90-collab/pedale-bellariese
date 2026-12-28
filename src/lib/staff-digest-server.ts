import "server-only";
import {
  COLLECTIONS,
  createDoc,
  getSetting,
  listAllDocs,
  listDocs,
  where,
} from "@/lib/firebase/firestore";
import { logAudit } from "./audit";
import { queueBulkMessage } from "./notifications";
import { DEFAULT_BOOTSTRAP_ADMIN_EMAIL } from "./project-defaults";
import {
  STAFF_DIGEST_RULE,
  STAFF_DIGEST_SECTION_KEYS,
  buildStaffDigest,
  buildStaffDigestMessage,
  emptyStaffDigestCounts,
  isoWeekKey,
  normalizeStaffDigestSettings,
  resolveStaffDigestRecipients,
  staffDigestDue,
  type StaffDigestCounts,
  type StaffDigestData,
  type StaffDigestRecipient,
  type StaffDigestSectionKey,
  type StaffDigestSettings,
} from "./staff-digest";
import { getErrorMessage, todayInRome } from "./utils";

export type StaffDigestSnapshot = {
  settings: StaffDigestSettings;
  data: StaffDigestData;
  recipients: StaffDigestRecipient[];
  today: string;
  weekKey: string;
};

export type StaffDigestRunReason = "off" | "not_due" | "already_sent" | "empty" | "no_recipients" | "sent" | "error";

export type StaffDigestRunResult = {
  ran: boolean;
  reason: StaffDigestRunReason;
  weekKey: string;
  sent: number;
  messageIds: string[];
  recipients: number;
  counts: StaffDigestCounts;
  error?: string;
};

export type StaffDigestPreview = StaffDigestSnapshot & {
  title: string;
  subject: string;
  bodyMd: string;
};

function roleBootstrapExpected(): boolean {
  return Boolean(String(process.env.BOOTSTRAP_ADMIN_EMAIL || DEFAULT_BOOTSTRAP_ADMIN_EMAIL || "").trim());
}

export function staffDigestErrorResult(error: string, weekKey = ""): StaffDigestRunResult {
  return {
    ran: false,
    reason: "error",
    weekKey,
    sent: 0,
    messageIds: [],
    recipients: 0,
    counts: emptyStaffDigestCounts(),
    error,
  };
}

/** Carica i dati del club, le impostazioni e i destinatari per anteprima o invio. */
export async function loadStaffDigestSnapshot(
  now = new Date(),
  settingsOverride?: StaffDigestSettings,
): Promise<StaffDigestSnapshot> {
  const today = todayInRome(now);
  const settings = settingsOverride || normalizeStaffDigestSettings(await getSetting<any>("reminders", {}));
  const [
    members,
    certificates,
    memberships,
    events,
    registrations,
    clothingOrders,
    roleDefinitions,
    rolePermissionRows,
    userRoles,
    users,
  ] = await Promise.all([
    listAllDocs(COLLECTIONS.members, [], null, 5000),
    listAllDocs(COLLECTIONS.medicalCertificates, [], null, 5000),
    listAllDocs(COLLECTIONS.memberships, [], null, 5000),
    listAllDocs(COLLECTIONS.events, [], null, 1000),
    listAllDocs(COLLECTIONS.eventRegistrations, [], null, 5000),
    listAllDocs(COLLECTIONS.clothingOrders, [], null, 2000),
    listAllDocs(COLLECTIONS.roles, [], null, 500),
    listAllDocs(COLLECTIONS.rolePermissions, [], null, 2000),
    listAllDocs(COLLECTIONS.userRoles, [], null, 500),
    listAllDocs(COLLECTIONS.users, [], null, 500),
  ]);
  const data = buildStaffDigest({ members, certificates, memberships, events, registrations, clothingOrders, today });
  const recipients = resolveStaffDigestRecipients({
    userRoles,
    users,
    roleDefinitions,
    rolePermissionRows,
    bootstrapExpected: roleBootstrapExpected(),
  });
  return { settings, data, recipients, today, weekKey: isoWeekKey(today) };
}

/** Anteprima completa del digest: tutte le sezioni con dati, senza inviare nulla. */
export async function loadStaffDigestPreview(now = new Date()): Promise<StaffDigestPreview> {
  const snapshot = await loadStaffDigestSnapshot(now);
  const sections = STAFF_DIGEST_SECTION_KEYS.filter((key) => snapshot.data.counts[key] > 0);
  const message = buildStaffDigestMessage({ data: snapshot.data, sections, today: snapshot.today });
  return { ...snapshot, title: message.title, subject: message.subject, bodyMd: message.bodyMd };
}

function visibleSections(recipient: StaffDigestRecipient, data: StaffDigestData): StaffDigestSectionKey[] {
  return recipient.sections.filter((section) => data.counts[section] > 0);
}

/**
 * Esegue il digest settimanale se dovuto: controlla frequenza e giorno,
 * deduplica nella settimana ISO in `reminder_dispatches`, accoda un messaggio
 * per ciascun gruppo di destinatari con le stesse sezioni consentite e
 * registra l'invio nel registro attività. La consegna prosegue con la coda
 * notifiche nel ciclo cron.
 */
export async function runStaffDigest(now = new Date()): Promise<StaffDigestRunResult> {
  const today = todayInRome(now);
  const settings = normalizeStaffDigestSettings(await getSetting<any>("reminders", {}));
  const weekKey = isoWeekKey(today);
  if (!staffDigestDue(settings, today)) {
    return {
      ran: false,
      reason: settings.frequency === "weekly" ? "not_due" : "off",
      weekKey,
      sent: 0,
      messageIds: [],
      recipients: 0,
      counts: emptyStaffDigestCounts(),
    };
  }

  const dispatches = await listDocs(COLLECTIONS.reminderDispatches, [where("ruleKey", "==", STAFF_DIGEST_RULE)], null, 50);
  if (dispatches.some((row) => row.entityId === weekKey || row.dueKey === weekKey)) {
    return {
      ran: false,
      reason: "already_sent",
      weekKey,
      sent: 0,
      messageIds: [],
      recipients: 0,
      counts: emptyStaffDigestCounts(),
    };
  }

  const snapshot = await loadStaffDigestSnapshot(now, settings);
  if (snapshot.data.total === 0) {
    return {
      ran: false,
      reason: "empty",
      weekKey,
      sent: 0,
      messageIds: [],
      recipients: 0,
      counts: snapshot.data.counts,
    };
  }

  const eligible = snapshot.recipients
    .map((recipient) => ({ ...recipient, sections: visibleSections(recipient, snapshot.data) }))
    .filter((recipient) => recipient.sections.length > 0);
  if (!eligible.length) {
    return {
      ran: false,
      reason: "no_recipients",
      weekKey,
      sent: 0,
      messageIds: [],
      recipients: 0,
      counts: snapshot.data.counts,
    };
  }

  const groups = new Map<string, { sections: StaffDigestSectionKey[]; recipients: StaffDigestRecipient[] }>();
  for (const recipient of eligible) {
    const key = recipient.sections.join(",");
    const group = groups.get(key) || { sections: recipient.sections, recipients: [] };
    group.recipients.push(recipient);
    groups.set(key, group);
  }

  let queued = 0;
  const messageIds: string[] = [];
  for (const group of groups.values()) {
    const message = buildStaffDigestMessage({ data: snapshot.data, sections: group.sections, today });
    const res = await queueBulkMessage({
      title: message.title,
      subject: message.subject,
      bodyMd: message.bodyMd,
      category: "servizio",
      channels: ["email"],
      recipients: group.recipients.map((recipient) => ({
        type: "user" as const,
        id: recipient.userId,
        name: recipient.name,
        email: recipient.email,
        userId: recipient.userId,
      })),
      audience: { kind: "staff_digest", sections: group.sections, weekKey },
      createdBy: "sistema",
      processNow: false,
    });
    queued += res.queued;
    messageIds.push(res.messageId);
  }

  await createDoc(COLLECTIONS.reminderDispatches, {
    ruleKey: STAFF_DIGEST_RULE,
    entityType: "week",
    entityId: weekKey,
    dueKey: weekKey,
    sentAt: new Date().toISOString(),
  });

  await logAudit({
    actorName: "Sistema",
    action: "comunicazione.digest-staff",
    entityType: "message",
    entityId: messageIds[0] || weekKey,
    summary: `Digest settimanale staff inviato a ${eligible.length} destinatari (${snapshot.data.total} voci)`,
    metadata: {
      weekKey,
      recipients: eligible.length,
      messages: messageIds.length,
      counts: snapshot.data.counts,
    },
  });

  return {
    ran: true,
    reason: "sent",
    weekKey,
    sent: queued,
    messageIds,
    recipients: eligible.length,
    counts: snapshot.data.counts,
  };
}

/** Traduce l'esito del digest in una voce breve per il riepilogo del ciclo cron. */
export function staffDigestOutcomeLabel(result: StaffDigestRunResult): string {
  if (result.ran) return `inviato a ${result.recipients} destinatari (${result.sent} consegne in coda)`;
  switch (result.reason) {
    case "off":
      return "disattivato";
    case "not_due":
      return "non dovuto";
    case "already_sent":
      return "già inviato questa settimana";
    case "empty":
      return "nessuna voce";
    case "no_recipients":
      return "nessun destinatario con i permessi pertinenti";
    default:
      return result.error ? `errore (${getErrorMessage(result.error)})` : "errore";
  }
}

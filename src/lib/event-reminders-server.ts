import "server-only";
import { COLLECTIONS, createDoc, listAllDocs, listDocs, where } from "@/lib/firebase/firestore";
import { logAudit } from "./audit";
import {
  EVENT_REMINDER_RULE,
  buildEventReminderMessage,
  eventReminderDueKey,
  selectEventReminderRecipients,
  selectEventsDueForReminder,
} from "./event-reminders";
import { memberRecipients, queueBulkMessage, type Recipient } from "./notifications";
import { getBaseUrl, getErrorMessage, todayInRome } from "./utils";

export type EventReminderRunResult = {
  events: number;
  recipients: number;
  queued: number;
  skipped: number;
  messageIds: string[];
  error?: string;
};

/** Esito vuoto (o di errore) del giro promemoria eventi, per il ciclo cron. */
export function emptyEventReminderResult(error = ""): EventReminderRunResult {
  return {
    events: 0,
    recipients: 0,
    queued: 0,
    skipped: 0,
    messageIds: [],
    ...(error ? { error } : {}),
  };
}

async function alreadyDispatched(entityId: string, dueKey: string): Promise<boolean> {
  try {
    const rows = await listDocs(
      COLLECTIONS.reminderDispatches,
      [where("ruleKey", "==", EVENT_REMINDER_RULE), where("entityId", "==", entityId)],
      null,
      20,
    );
    return rows.some((row) => row.entityType === "event" && row.dueKey === dueKey);
  } catch {
    return false;
  }
}

function dedupeRecipients(list: Recipient[]): Recipient[] {
  const out: Recipient[] = [];
  const byEmail = new Map<string, number>();
  const byUserId = new Map<string, number>();
  for (const recipient of list) {
    const email = String(recipient.email || "").trim().toLowerCase();
    const userId = String(recipient.userId || "").trim();
    if (email && byEmail.has(email)) {
      const index = byEmail.get(email)!;
      const existing = out[index];
      if (!existing.userId && userId) {
        out[index] = recipient;
        byUserId.set(userId, index);
      }
      continue;
    }
    if (userId && byUserId.has(userId)) continue;
    const index = out.length;
    out.push(recipient);
    if (email) byEmail.set(email, index);
    if (userId) byUserId.set(userId, index);
  }
  return out;
}

/**
 * Iscritti confermati contattabili di un evento e relativi destinatari della
 * coda notifiche (socio, account collegato, tutori con email), senza duplicati.
 */
export function resolveEventNotificationRecipients(input: {
  eventId?: any;
  registrations?: any[];
  members?: any[];
  today?: string;
}): { members: any[]; recipients: Recipient[] } {
  const today = input.today || todayInRome();
  const selection = selectEventReminderRecipients({ ...input, today });
  const recipients: Recipient[] = [];
  for (const selected of selection.recipients) {
    recipients.push(...memberRecipients(selected.member, today));
  }
  return {
    members: selection.recipients.map((selected) => selected.member),
    recipients: dedupeRecipients(recipients),
  };
}

/**
 * Promemoria per gli eventi pubblicati in programma nelle prossime 48 ore:
 * accoda un'email e una notifica in-app agli iscritti confermati tramite la
 * coda notifiche, registra la deduplica in `reminder_dispatches` e scrive
 * l'esito nell'audit `evento.promemoria`.
 */
export async function runEventReminders(now = new Date()): Promise<EventReminderRunResult> {
  const result = emptyEventReminderResult();
  const events = await listAllDocs(COLLECTIONS.events, [where("status", "==", "published")], null, 1000).catch(() => []);
  const due = selectEventsDueForReminder(events, now);
  if (!due.length) return result;
  const [registrations, members, baseUrl] = await Promise.all([
    listAllDocs(COLLECTIONS.eventRegistrations, [], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.members, [], null, 5000).catch(() => []),
    getBaseUrl(),
  ]);
  const today = todayInRome(now);
  for (const event of due) {
    const eventId = String(event?.id || "").trim();
    const dueKey = eventReminderDueKey(event);
    if (!eventId || !dueKey) {
      result.skipped++;
      continue;
    }
    if (await alreadyDispatched(eventId, dueKey)) {
      result.skipped++;
      continue;
    }
    const message = buildEventReminderMessage(event, { baseUrl });
    if (!message) {
      result.skipped++;
      continue;
    }
    const { recipients: unique } = resolveEventNotificationRecipients({
      eventId,
      registrations,
      members,
      today,
    });
    if (!unique.length) {
      result.skipped++;
      continue;
    }
    try {
      const res = await queueBulkMessage({
        title: message.title,
        subject: message.subject,
        bodyMd: message.bodyMd,
        category: "servizio",
        channels: ["inapp", "email"],
        recipients: unique,
        audience: { kind: "event_reminder", eventId },
        createdBy: "sistema",
        processNow: false,
      });
      await createDoc(COLLECTIONS.reminderDispatches, {
        ruleKey: EVENT_REMINDER_RULE,
        entityType: "event",
        entityId: eventId,
        dueKey,
        sentAt: new Date().toISOString(),
      });
      await logAudit({
        actorName: "Sistema",
        action: "evento.promemoria",
        entityType: "event",
        entityId: eventId,
        summary: `Promemoria evento «${message.eventTitle}» inviato a ${unique.length} iscritti`,
        metadata: {
          eventId,
          title: message.eventTitle,
          startAt: message.startAt,
          recipients: unique.length,
          queued: res.queued,
          messageId: res.messageId,
          dueKey,
        },
      });
      result.events++;
      result.recipients += unique.length;
      result.queued += res.queued;
      result.messageIds.push(res.messageId);
    } catch (error) {
      result.skipped++;
      const reason = getErrorMessage(error);
      console.warn("[promemoria eventi]", reason);
      await logAudit({
        actorName: "Sistema",
        action: "evento.promemoria",
        entityType: "event",
        entityId: eventId,
        summary: `Promemoria evento «${message.eventTitle}» non inviato: ${reason}`,
        metadata: { eventId, title: message.eventTitle, startAt: message.startAt, dueKey, error: reason },
      });
    }
  }
  return result;
}

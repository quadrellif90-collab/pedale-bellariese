import "server-only";
import { COLLECTIONS, listAllDocs, updateDoc } from "@/lib/firebase/firestore";
import { logAudit } from "./audit";
import {
  buildEventCancellationMessage,
  buildEventChangeMessage,
  detectEventCancellation,
  detectEventChanges,
  type EventChange,
} from "./event-change-notices";
import { resolveEventNotificationRecipients } from "./event-reminders-server";
import { processQueue, queueBulkMessage } from "./notifications";
import { getBaseUrl, getErrorMessage, todayInRome } from "./utils";

export type EventChangeNoticeEntry = {
  previous?: any;
  event?: any;
};

export type EventChangeNoticeSummary = {
  eventId: string;
  title: string;
  changes: EventChange[];
  notified: number;
  queued: number;
  messageId: string;
};

export type EventChangeNotificationResult = {
  notified: number;
  queued: number;
  messageIds: string[];
  events: EventChangeNoticeSummary[];
};

export type EventCancellationNoticeResult = {
  eventId: string;
  title: string;
  notified: number;
  queued: number;
  messageId: string;
};

/**
 * Avvisa gli iscritti confermati dell'annullamento di un evento pubblicato:
 * accoda via coda notifiche email e notifica in-app con titolo, data e ora in
 * Europe/Rome, luogo e link all'evento, registra `cancellationNotifiedAt`
 * sull'evento per non ripetere l'avviso e scrive l'audit
 * `evento.avviso-annullamento`. Restituisce quanti iscritti sono stati avvisati.
 */
export async function notifyEventCancellation(
  entry: { previous?: any; event?: any },
  options: { actorUserId?: string; actorName?: string; baseUrl?: string; today?: string } = {},
): Promise<EventCancellationNoticeResult> {
  const event = entry?.event;
  const eventId = String(event?.id || "").trim();
  const empty: EventCancellationNoticeResult = {
    eventId,
    title: String(event?.title || "").trim(),
    notified: 0,
    queued: 0,
    messageId: "",
  };
  if (!eventId || !detectEventCancellation(entry?.previous, event)) return empty;

  const [registrations, members, baseUrl] = await Promise.all([
    listAllDocs(COLLECTIONS.eventRegistrations, [], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.members, [], null, 5000).catch(() => []),
    options.baseUrl ? Promise.resolve(options.baseUrl) : getBaseUrl(),
  ]);
  const message = buildEventCancellationMessage(event, { baseUrl });
  if (!message) return empty;
  const today = options.today || todayInRome();
  const actorName = String(options.actorName || "").trim() || "Sistema";
  const { members: selectedMembers, recipients } = resolveEventNotificationRecipients({
    eventId,
    registrations,
    members,
    today,
  });
  if (!selectedMembers.length || !recipients.length) return { ...empty, title: message.eventTitle };

  let result: EventCancellationNoticeResult = { ...empty, title: message.eventTitle };
  try {
    const res = await queueBulkMessage({
      title: message.title,
      subject: message.subject,
      bodyMd: message.bodyMd,
      category: "servizio",
      channels: ["inapp", "email"],
      recipients,
      audience: { kind: "event_cancellation", eventId },
      createdBy: options.actorUserId || "sistema",
      processNow: false,
    });
    const notified = res.queued > 0 ? selectedMembers.length : 0;
    const notifiedAt = new Date().toISOString();
    await updateDoc(COLLECTIONS.events, eventId, { cancellationNotifiedAt: notifiedAt });
    await logAudit({
      actorUserId: options.actorUserId || "",
      actorName,
      action: "evento.avviso-annullamento",
      entityType: "event",
      entityId: eventId,
      summary: `Avvisati ${notified} iscritti dell'annullamento dell'evento «${message.eventTitle}»`,
      metadata: {
        eventId,
        title: message.eventTitle,
        startAt: message.startAt,
        whenLabel: message.whenLabel,
        locationLabel: message.locationLabel,
        notified,
        queued: res.queued,
        messageId: res.messageId,
        notifiedAt,
      },
    });
    result = {
      eventId,
      title: message.eventTitle,
      notified,
      queued: res.queued,
      messageId: res.messageId,
    };
  } catch (error) {
    const reason = getErrorMessage(error);
    console.warn("[avviso annullamento evento]", reason);
    await logAudit({
      actorUserId: options.actorUserId || "",
      actorName,
      action: "evento.avviso-annullamento",
      entityType: "event",
      entityId: eventId,
      summary: `Avviso annullamento evento «${message.eventTitle}» non inviato: ${reason}`,
      metadata: { eventId, title: message.eventTitle, error: reason },
    });
  }

  if (result.queued > 0) {
    await processQueue(60).catch((error) => console.warn("[avviso annullamento evento] coda:", getErrorMessage(error)));
  }
  return result;
}

/**
 * Avvisa gli iscritti confermati di un evento pubblicato quando cambiano data,
 * ora o luogo: accoda via coda notifiche email e notifica in-app con valori
 * precedenti e nuovi, registra l'audit `evento.avviso-modifica` e restituisce
 * quanti iscritti sono stati avvisati. Non invia nulla se non è cambiato niente.
 */
export async function notifyEventChanges(
  entries: EventChangeNoticeEntry[],
  options: { actorUserId?: string; actorName?: string; baseUrl?: string; today?: string } = {},
): Promise<EventChangeNotificationResult> {
  const result: EventChangeNotificationResult = { notified: 0, queued: 0, messageIds: [], events: [] };
  const pending = (entries || [])
    .map((entry) => {
      const changes = detectEventChanges(entry?.previous, entry?.event);
      return { event: entry?.event, changes };
    })
    .filter((row) => row.changes.length > 0 && String(row.event?.id || "").trim());
  if (!pending.length) return result;

  const [registrations, members, baseUrl] = await Promise.all([
    listAllDocs(COLLECTIONS.eventRegistrations, [], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.members, [], null, 5000).catch(() => []),
    options.baseUrl ? Promise.resolve(options.baseUrl) : getBaseUrl(),
  ]);
  const today = options.today || todayInRome();
  const actorName = String(options.actorName || "").trim() || "Sistema";

  for (const row of pending) {
    const event = row.event;
    const eventId = String(event?.id || "").trim();
    const message = buildEventChangeMessage(event, row.changes, { baseUrl });
    if (!message) continue;
    const { members: selectedMembers, recipients } = resolveEventNotificationRecipients({
      eventId,
      registrations,
      members,
      today,
    });
    if (!selectedMembers.length || !recipients.length) continue;
    try {
      const res = await queueBulkMessage({
        title: message.title,
        subject: message.subject,
        bodyMd: message.bodyMd,
        category: "servizio",
        channels: ["inapp", "email"],
        recipients,
        audience: { kind: "event_change", eventId },
        createdBy: options.actorUserId || "sistema",
        processNow: false,
      });
      const notified = res.queued > 0 ? selectedMembers.length : 0;
      await logAudit({
        actorUserId: options.actorUserId || "",
        actorName,
        action: "evento.avviso-modifica",
        entityType: "event",
        entityId: eventId,
        summary: `Avvisati ${notified} iscritti delle modifiche all'evento «${message.eventTitle}»: ${row.changes.map((change) => change.label).join(", ")}`,
        metadata: {
          eventId,
          title: message.eventTitle,
          changes: row.changes,
          notified,
          queued: res.queued,
          messageId: res.messageId,
        },
      });
      result.notified += notified;
      result.queued += res.queued;
      result.messageIds.push(res.messageId);
      result.events.push({
        eventId,
        title: message.eventTitle,
        changes: row.changes,
        notified,
        queued: res.queued,
        messageId: res.messageId,
      });
    } catch (error) {
      const reason = getErrorMessage(error);
      console.warn("[avviso modifica evento]", reason);
      await logAudit({
        actorUserId: options.actorUserId || "",
        actorName,
        action: "evento.avviso-modifica",
        entityType: "event",
        entityId: eventId,
        summary: `Avviso modifiche evento «${message.eventTitle}» non inviato: ${reason}`,
        metadata: { eventId, title: message.eventTitle, changes: row.changes, error: reason },
      });
    }
  }

  if (result.queued > 0) {
    await processQueue(60).catch((error) => console.warn("[avviso modifica evento] coda:", getErrorMessage(error)));
  }
  return result;
}

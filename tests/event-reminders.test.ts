import { describe, expect, it } from "vitest";
import {
  EVENT_REMINDER_RULE,
  EVENT_REMINDER_WINDOW_HOURS,
  buildEventReminderMessage,
  eventReminderDueKey,
  isEventReminderDue,
  selectEventReminderRecipients,
  selectEventsDueForReminder,
} from "../src/lib/event-reminders";

const NOW = new Date("2026-06-13T10:00:00Z");
const TODAY = "2026-06-13";

const EVENTS = [
  {
    id: "e1",
    slug: "uscita-domenicale",
    title: "Uscita domenicale",
    status: "published",
    startAt: "2026-06-14T07:00:00Z",
    locationName: "Piazza del paese",
    address: "Via Roma 1",
  },
  { id: "e2", title: "Gara vicina", status: "published", startAt: "2026-06-15T09:00:00Z" },
  { id: "e3", title: "Troppo lontano", status: "published", startAt: "2026-06-15T11:00:00Z" },
  { id: "e4", title: "Già passato", status: "published", startAt: "2026-06-13T09:00:00Z" },
  { id: "e5", title: "Bozza", status: "draft", startAt: "2026-06-14T07:00:00Z" },
  { id: "e6", title: "Annullato", status: "cancelled", startAt: "2026-06-14T07:00:00Z" },
  { id: "e7", title: "Senza data", status: "published" },
  { id: "e8", title: "Data non valida", status: "published", startAt: "non-valida" },
  { id: "e9", title: "Al limite", status: "published", startAt: "2026-06-15T10:00:00Z" },
];

const MEMBERS = [
  { id: "m1", firstName: "Mario", lastName: "Rossi", email: "Mario@Example.it" },
  { id: "m2", firstName: "Anna", lastName: "Bianchi", userId: "u2" },
  { id: "m3", firstName: "Luca", lastName: "Verdi" },
  {
    id: "m4",
    firstName: "Sara",
    lastName: "Neri",
    birthDate: "2012-05-10",
    guardians: [{ id: "g1", name: "Maria Neri", relation: "Madre", email: "maria@example.it", primary: true }],
  },
  { id: "m5", firstName: "Paolo", lastName: "Blu", email: "paolo@example.it" },
];

const REGISTRATIONS = [
  { id: "r1", eventId: "e1", memberId: "m1", status: "confermata" },
  { id: "r2", eventId: "e1", memberId: "m1", status: "confermata" },
  { id: "r3", eventId: "e1", memberId: "m2", status: "confermata" },
  { id: "r4", eventId: "e1", memberId: "m3", status: "confermata" },
  { id: "r5", eventId: "e1", memberId: "m4", status: "confermata" },
  { id: "r6", eventId: "e1", memberId: "m5", status: "lista_attesa" },
  { id: "r7", eventId: "e1", memberId: "m5", status: "annullata" },
  { id: "r8", eventId: "e1", memberId: "mancante", status: "confermata" },
  { id: "r9", eventId: "e2", memberId: "m5", status: "confermata" },
  { id: "r10", event_id: "e1", member_id: "m5", status: "CONFERMATA" },
];

describe("promemoria eventi: eventi dovuti", () => {
  it("ha una regola e una finestra di 48 ore", () => {
    expect(EVENT_REMINDER_RULE).toBe("event_reminder");
    expect(EVENT_REMINDER_WINDOW_HOURS).toBe(48);
  });

  it("seleziona solo eventi pubblicati, futuri, con data valida ed entro 48 ore", () => {
    const due = selectEventsDueForReminder(EVENTS, NOW);
    expect(due.map((event) => event.id)).toEqual(["e1", "e2", "e9"]);
    expect(isEventReminderDue(EVENTS[0], NOW)).toBe(true);
    expect(isEventReminderDue({ ...EVENTS[0], status: "draft" }, NOW)).toBe(false);
    expect(isEventReminderDue({ ...EVENTS[0], status: "cancelled" }, NOW)).toBe(false);
    expect(isEventReminderDue({ ...EVENTS[0], startAt: "" }, NOW)).toBe(false);
    expect(isEventReminderDue({ ...EVENTS[0], status: "published" }, new Date("2026-06-14T07:00:00Z"))).toBe(false);
    expect(selectEventsDueForReminder([], NOW)).toEqual([]);
  });

  it("usa l'inizio canonico come chiave di deduplica", () => {
    expect(eventReminderDueKey(EVENTS[0])).toBe("2026-06-14T07:00:00.000Z");
    expect(eventReminderDueKey({ start_at: "2026-06-14T07:00:00Z" })).toBe("2026-06-14T07:00:00.000Z");
    expect(eventReminderDueKey({ startAt: "non-valida" })).toBe("");
    expect(eventReminderDueKey(null)).toBe("");
  });
});

describe("promemoria eventi: destinatari", () => {
  it("prende solo gli iscritti confermati contattabili senza duplicati per socio", () => {
    const selection = selectEventReminderRecipients({
      eventId: "e1",
      registrations: REGISTRATIONS,
      members: MEMBERS,
      today: TODAY,
    });
    expect(selection.eventId).toBe("e1");
    expect(selection.memberIds).toEqual(["m1", "m2", "m4", "m5"]);
    expect(selection.recipients.map((row) => row.memberId)).toEqual(["m1", "m2", "m4", "m5"]);
    expect(selection.recipients[0].registrationIds).toEqual(["r1", "r2"]);
    expect(selection.recipients[2].memberId).toBe("m4");
    expect(selection.recipients[3].registrationIds).toEqual(["r10"]);
  });

  it("restituisce nessun destinatario senza evento o senza iscritti confermati", () => {
    expect(selectEventReminderRecipients({ eventId: "", registrations: REGISTRATIONS, members: MEMBERS })).toEqual({
      eventId: "",
      recipients: [],
      memberIds: [],
    });
    const selection = selectEventReminderRecipients({ eventId: "nessuno", registrations: REGISTRATIONS, members: MEMBERS });
    expect(selection.memberIds).toEqual([]);
  });
});

describe("promemoria eventi: messaggio", () => {
  it("compone titolo, oggetto e testo con data e ora di Roma, luogo e link all'evento", () => {
    const message = buildEventReminderMessage(EVENTS[0], { baseUrl: "https://esempio.it/" });
    expect(message).not.toBeNull();
    if (!message) return;
    expect(message.title).toBe("Promemoria evento: Uscita domenicale");
    expect(message.subject).toBe("Promemoria evento: Uscita domenicale · Pedale Bellariese");
    expect(message.eventId).toBe("e1");
    expect(message.startAt).toBe("2026-06-14T07:00:00.000Z");
    expect(message.whenLabel).toContain("14 giugno 2026");
    expect(message.whenLabel).toContain("09:00");
    expect(message.whenLabel).toContain("ora italiana");
    expect(message.locationLabel).toBe("Piazza del paese — Via Roma 1");
    expect(message.eventUrl).toBe("https://esempio.it/eventi/uscita-domenicale");
    expect(message.bodyMd).toContain("**Uscita domenicale**");
    expect(message.bodyMd).toContain("09:00");
    expect(message.bodyMd).toContain("Piazza del paese — Via Roma 1");
    expect(message.bodyMd).toContain("[Apri l'evento](https://esempio.it/eventi/uscita-domenicale)");
    expect(message.bodyMd).not.toContain("undefined");
  });

  it("usa l'ora italiana anche d'inverno e gestisce giornata intera, luogo e link di riserva", () => {
    const winter = buildEventReminderMessage(
      { id: "ev2", title: "Uscita invernale", startAt: "2026-01-10T08:00:00Z" },
      { baseUrl: "https://esempio.it", clubName: "Club Test" },
    );
    expect(winter).not.toBeNull();
    if (winter) {
      expect(winter.whenLabel).toContain("09:00");
      expect(winter.locationLabel).toBe("Luogo da definire");
      expect(winter.eventUrl).toBe("https://esempio.it/eventi/ev2");
      expect(winter.subject).toBe("Promemoria evento: Uscita invernale · Club Test");
    }
    const allDay = buildEventReminderMessage({ ...EVENTS[0], allDay: true }, { baseUrl: "https://esempio.it" });
    expect(allDay).not.toBeNull();
    if (allDay) {
      expect(allDay.whenLabel).toContain("giornata intera");
      expect(allDay.bodyMd).not.toContain("00:00");
    }
  });

  it("restituisce null senza evento o senza data di inizio", () => {
    expect(buildEventReminderMessage(null)).toBeNull();
    expect(buildEventReminderMessage({ id: "x", title: "Senza data" })).toBeNull();
  });
});

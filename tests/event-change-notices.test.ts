import { describe, expect, it } from "vitest";
import {
  buildEventCancellationMessage,
  buildEventChangeMessage,
  detectEventCancellation,
  detectEventChanges,
} from "../src/lib/event-change-notices";

const PREVIOUS = {
  id: "ev1",
  slug: "uscita-domenicale",
  title: "Uscita domenicale",
  status: "published",
  startAt: "2026-06-14T07:00:00Z",
  endAt: "2026-06-14T10:00:00Z",
  locationName: "Piazza del paese",
  address: "Via Roma 1",
};

describe("avviso modifica evento: rilevamento differenze", () => {
  it("non rileva modifiche se data, ora e luogo sono invariati", () => {
    expect(detectEventChanges(PREVIOUS, { ...PREVIOUS })).toEqual([]);
    expect(
      detectEventChanges(PREVIOUS, {
        ...PREVIOUS,
        startAt: "2026-06-14T09:00:00+02:00",
        endAt: "2026-06-14T12:00:00+02:00",
      }),
    ).toEqual([]);
  });

  it("rileva data e ora di inizio e fine con i valori in Europe/Rome", () => {
    const changes = detectEventChanges(PREVIOUS, {
      ...PREVIOUS,
      startAt: "2026-06-14T08:00:00Z",
      endAt: "2026-06-14T11:00:00Z",
    });
    expect(changes.map((change) => change.kind)).toEqual(["startAt", "endAt"]);
    expect(changes[0].label).toBe("Data e ora di inizio");
    expect(changes[0].before).toContain("09:00");
    expect(changes[0].after).toContain("10:00");
    expect(changes[1].label).toBe("Data e ora di fine");
    expect(changes[1].before).toContain("12:00");
    expect(changes[1].after).toContain("13:00");
  });

  it("rileva il cambio di luogo su nome o indirizzo e la comparsa della fine", () => {
    const addressChanged = detectEventChanges(PREVIOUS, { ...PREVIOUS, address: "Via Roma 2" });
    expect(addressChanged).toEqual([
      { kind: "location", label: "Luogo", before: "Piazza del paese — Via Roma 1", after: "Piazza del paese — Via Roma 2" },
    ]);
    const placeChanged = detectEventChanges(PREVIOUS, { ...PREVIOUS, locationName: "Parco" });
    expect(placeChanged).toEqual([
      { kind: "location", label: "Luogo", before: "Piazza del paese — Via Roma 1", after: "Parco — Via Roma 1" },
    ]);
    const emptyLocation = detectEventChanges(
      { ...PREVIOUS, locationName: "", address: "" },
      { ...PREVIOUS, locationName: "Sede", address: "" },
    );
    expect(emptyLocation).toEqual([{ kind: "location", label: "Luogo", before: "Non indicato", after: "Sede" }]);
    const endAdded = detectEventChanges({ ...PREVIOUS, endAt: null }, { ...PREVIOUS, endAt: "2026-06-14T11:00:00Z" });
    expect(endAdded).toHaveLength(1);
    expect(endAdded[0]).toMatchObject({ kind: "endAt", label: "Data e ora di fine", before: "Non indicata" });
    expect(endAdded[0].after).toContain("13:00");
  });

  it("salta eventi non pubblicati prima o dopo e versioni mancanti", () => {
    expect(detectEventChanges({ ...PREVIOUS, status: "draft" }, { ...PREVIOUS, startAt: "2026-06-14T08:00:00Z" })).toEqual([]);
    expect(detectEventChanges(PREVIOUS, { ...PREVIOUS, status: "cancelled", startAt: "2026-06-14T08:00:00Z" })).toEqual([]);
    expect(detectEventChanges(null, PREVIOUS)).toEqual([]);
    expect(detectEventChanges(PREVIOUS, null)).toEqual([]);
  });
});

describe("avviso modifica evento: messaggio", () => {
  it("compone titolo, oggetto e testo con valori precedenti e nuovi e link all'evento", () => {
    const next = { ...PREVIOUS, startAt: "2026-06-14T08:00:00Z", locationName: "Parco" };
    const changes = detectEventChanges(PREVIOUS, next);
    const message = buildEventChangeMessage(next, changes, { baseUrl: "https://esempio.it/" });
    expect(message).not.toBeNull();
    if (!message) return;
    expect(message.title).toBe("Evento modificato: Uscita domenicale");
    expect(message.subject).toBe("Evento modificato: Uscita domenicale · Pedale Bellariese");
    expect(message.eventId).toBe("ev1");
    expect(message.eventUrl).toBe("https://esempio.it/eventi/uscita-domenicale");
    expect(message.changes).toEqual(changes);
    expect(message.bodyMd).toContain("**Uscita domenicale**");
    expect(message.bodyMd).toContain("Data e ora di inizio**: prima");
    expect(message.bodyMd).toContain("09:00");
    expect(message.bodyMd).toContain("10:00");
    expect(message.bodyMd).toContain("Luogo**: prima Piazza del paese — Via Roma 1, ora **Parco — Via Roma 1**");
    expect(message.bodyMd).toContain("ora italiana (Europe/Rome)");
    expect(message.bodyMd).toContain("[Apri l'evento](https://esempio.it/eventi/uscita-domenicale)");
    expect(message.bodyMd).not.toContain("undefined");
  });

  it("per il solo luogo non cita gli orari e usa il link di riserva", () => {
    const changes = detectEventChanges(PREVIOUS, { ...PREVIOUS, address: "Via Roma 2" });
    const message = buildEventChangeMessage(
      { id: "ev9", title: "Raduno", locationName: "Parco" },
      changes,
      { baseUrl: "https://esempio.it", clubName: "Club Test" },
    );
    expect(message).not.toBeNull();
    if (!message) return;
    expect(message.bodyMd).not.toContain("Europe/Rome");
    expect(message.bodyMd).toContain("Via Roma 2");
    expect(message.bodyMd).toContain("[Apri l'evento](https://esempio.it/eventi/ev9)");
    expect(message.subject).toContain("Club Test");
  });

  it("restituisce null senza evento o senza modifiche", () => {
    expect(buildEventChangeMessage(null, [])).toBeNull();
    expect(buildEventChangeMessage(PREVIOUS, [])).toBeNull();
  });
});

describe("avviso annullamento evento: rilevamento", () => {
  const CANCELLED = { ...PREVIOUS, status: "cancelled" };

  it("rileva solo il passaggio da pubblicato ad annullato non ancora avvisato", () => {
    expect(detectEventCancellation(PREVIOUS, CANCELLED)).toBe(true);
    expect(detectEventCancellation({ ...PREVIOUS, status: "draft" }, CANCELLED)).toBe(false);
    expect(detectEventCancellation(PREVIOUS, { ...PREVIOUS, status: "published" })).toBe(false);
    expect(detectEventCancellation(CANCELLED, CANCELLED)).toBe(false);
    expect(detectEventCancellation(null, CANCELLED)).toBe(false);
    expect(detectEventCancellation(PREVIOUS, null)).toBe(false);
  });

  it("non ripete l'avviso se l'evento ha già registrato l'annullamento", () => {
    expect(
      detectEventCancellation(
        { ...PREVIOUS, cancellationNotifiedAt: "2026-06-01T10:00:00.000Z" },
        CANCELLED,
      ),
    ).toBe(false);
    expect(
      detectEventCancellation(PREVIOUS, { ...CANCELLED, cancellationNotifiedAt: "2026-06-01T10:00:00.000Z" }),
    ).toBe(false);
    expect(
      detectEventCancellation(
        { ...PREVIOUS, cancellation_notified_at: "2026-06-01T10:00:00.000Z" },
        CANCELLED,
      ),
    ).toBe(false);
  });
});

describe("avviso annullamento evento: messaggio", () => {
  it("compone titolo, oggetto e testo con data e ora di Roma, luogo e link all'evento", () => {
    const message = buildEventCancellationMessage(
      { ...PREVIOUS, status: "cancelled" },
      { baseUrl: "https://esempio.it/" },
    );
    expect(message).not.toBeNull();
    if (!message) return;
    expect(message.title).toBe("Evento annullato: Uscita domenicale");
    expect(message.subject).toBe("Evento annullato: Uscita domenicale · Pedale Bellariese");
    expect(message.eventId).toBe("ev1");
    expect(message.startAt).toBe("2026-06-14T07:00:00.000Z");
    expect(message.whenLabel).toContain("14 giugno 2026");
    expect(message.whenLabel).toContain("09:00");
    expect(message.whenLabel).toContain("ora italiana");
    expect(message.locationLabel).toBe("Piazza del paese — Via Roma 1");
    expect(message.eventUrl).toBe("https://esempio.it/eventi/uscita-domenicale");
    expect(message.bodyMd).toContain("**Uscita domenicale**");
    expect(message.bodyMd).toContain("è stato annullato");
    expect(message.bodyMd).toContain("09:00");
    expect(message.bodyMd).toContain("Piazza del paese — Via Roma 1");
    expect(message.bodyMd).toContain("[Apri l'evento](https://esempio.it/eventi/uscita-domenicale)");
    expect(message.bodyMd).not.toContain("undefined");
  });

  it("uscita invernale, giornata intera, dati mancanti e link di riserva", () => {
    const winter = buildEventCancellationMessage(
      { id: "ev2", title: "Uscita invernale", startAt: "2026-01-10T08:00:00Z" },
      { baseUrl: "https://esempio.it", clubName: "Club Test" },
    );
    expect(winter).not.toBeNull();
    if (winter) {
      expect(winter.whenLabel).toContain("10 gennaio 2026");
      expect(winter.whenLabel).toContain("09:00");
      expect(winter.locationLabel).toBe("Luogo da definire");
      expect(winter.eventUrl).toBe("https://esempio.it/eventi/ev2");
      expect(winter.subject).toBe("Evento annullato: Uscita invernale · Club Test");
    }
    const allDay = buildEventCancellationMessage({ ...PREVIOUS, allDay: true }, { baseUrl: "https://esempio.it" });
    expect(allDay).not.toBeNull();
    if (allDay) {
      expect(allDay.whenLabel).toContain("giornata intera");
      expect(allDay.bodyMd).not.toContain("09:00");
    }
    const minimal = buildEventCancellationMessage({ id: "ev3", title: "" });
    expect(minimal).not.toBeNull();
    if (minimal) {
      expect(minimal.title).toBe("Evento annullato: Evento");
      expect(minimal.whenLabel).toBe("Data da definire");
      expect(minimal.locationLabel).toBe("Luogo da definire");
      expect(minimal.eventUrl).toBe("/eventi/ev3");
      expect(minimal.bodyMd).toContain("[Apri l'evento](/eventi/ev3)");
    }
    expect(buildEventCancellationMessage(null)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import {
  buildWaitlistPromotionEmail,
  isWaitlistRegistration,
  selectFirstWaitlisted,
  selectWaitlistPromotionTarget,
} from "../src/lib/waitlist-promotion";

const EVENT = {
  id: "e1",
  slug: "giro-colline",
  title: "Giro delle Colline",
  startAt: "2027-01-10T09:00:00.000Z",
  locationName: "Piazza del Mare",
  address: "Bellaria",
  status: "published",
};

const MEMBER = {
  id: "m1",
  firstName: "Anna",
  lastName: "Bianchi",
  email: "Anna@Example.it",
};

describe("promozione lista d'attesa: selezione del primo in attesa", () => {
  it("sceglie il primo in lista d'attesa per ordine di iscrizione", () => {
    const registrations = [
      { id: "r1", memberId: "m1", status: "confermata", registeredAt: "2026-12-01T10:00:00.000Z" },
      { id: "r2", memberId: "m2", status: "lista_attesa", registeredAt: "2026-12-03T10:00:00.000Z" },
      { id: "r3", memberId: "m3", status: "lista_attesa", registeredAt: "2026-12-02T10:00:00.000Z" },
      { id: "r4", memberId: "m4", status: "annullata", registeredAt: "2026-12-01T08:00:00.000Z" },
    ];
    expect(selectFirstWaitlisted(registrations)?.id).toBe("r3");
  });

  it("salta le iscrizioni senza socio e restituisce null senza attese", () => {
    expect(
      selectFirstWaitlisted([
        { id: "r1", status: "lista_attesa", registeredAt: "2026-12-01T10:00:00.000Z" },
        { id: "r2", memberId: "m2", status: "lista_attesa", registeredAt: "2026-12-02T10:00:00.000Z" },
      ])?.id,
    ).toBe("r2");
    expect(selectFirstWaitlisted([])).toBeNull();
    expect(selectFirstWaitlisted([{ id: "r1", memberId: "m1", status: "confermata" }])).toBeNull();
  });
});

describe("promozione lista d'attesa: composizione dell'email", () => {
  it("compone oggetto e testo con evento, data e ora a Roma, luogo e link", () => {
    const message = buildWaitlistPromotionEmail({
      event: EVENT,
      member: MEMBER,
      baseUrl: "https://club.example/",
    });
    expect(message).toBeTruthy();
    expect(message).toMatchObject({
      email: "anna@example.it",
      name: "Anna Bianchi",
      title: "Posto confermato: Giro delle Colline",
      subject: "Posto confermato: Giro delle Colline · Pedale Bellariese",
      eventUrl: "https://club.example/eventi/giro-colline",
      locationLabel: "Piazza del Mare — Bellaria",
    });
    expect(message!.whenLabel).toContain("10 gennaio 2027");
    expect(message!.whenLabel).toContain("10:00");
    expect(message!.bodyMd).toContain("Giro delle Colline");
    expect(message!.bodyMd).toContain("lista d'attesa");
    expect(message!.bodyMd).toContain("Piazza del Mare — Bellaria");
    expect(message!.bodyMd).toContain("[Apri l'evento](https://club.example/eventi/giro-colline)");
  });

  it("gestisce giornata intera, evento senza data né luogo e link relativo", () => {
    const allDay = buildWaitlistPromotionEmail({
      event: { id: "e2", title: "Raduno", startAt: "2027-05-01T08:00:00.000Z", allDay: true },
      member: MEMBER,
    });
    expect(allDay).toMatchObject({ eventUrl: "/eventi/e2", locationLabel: "Luogo da definire" });
    expect(allDay!.whenLabel).toContain("(giornata intera)");
    expect(allDay!.bodyMd).not.toContain("alle ");

    const noDate = buildWaitlistPromotionEmail({ event: { id: "e3", title: "Senza data" }, member: MEMBER });
    expect(noDate!.whenLabel).toBe("Data da definire");
    expect(noDate!.locationLabel).toBe("Luogo da definire");
  });

  it("salta i soci senza un'email valida o con dati mancanti", () => {
    expect(buildWaitlistPromotionEmail({ event: EVENT, member: { ...MEMBER, email: "" } })).toBeNull();
    expect(buildWaitlistPromotionEmail({ event: EVENT, member: { ...MEMBER, email: "non-valida" } })).toBeNull();
    expect(buildWaitlistPromotionEmail({ event: EVENT, member: null })).toBeNull();
    expect(buildWaitlistPromotionEmail({ event: null, member: MEMBER })).toBeNull();
    expect(buildWaitlistPromotionEmail()).toBeNull();
  });
});

describe("promozione manuale dalla lista d'attesa", () => {
  it("riconosce le iscrizioni in lista d'attesa", () => {
    expect(isWaitlistRegistration({ status: "lista_attesa" })).toBe(true);
    expect(isWaitlistRegistration({ status: " Lista_Attesa " })).toBe(true);
    expect(isWaitlistRegistration({ status: "confermata" })).toBe(false);
    expect(isWaitlistRegistration({ status: "annullata" })).toBe(false);
    expect(isWaitlistRegistration({})).toBe(false);
    expect(isWaitlistRegistration(null)).toBe(false);
  });

  it("seleziona il socio destinatario solo se l'iscrizione è ancora in attesa", () => {
    const member = { ...MEMBER, id: "m1", userId: "u1" };
    expect(selectWaitlistPromotionTarget({ id: "r2", memberId: "m1", status: "lista_attesa" }, member)).toEqual({
      registrationId: "r2",
      memberId: "m1",
      memberName: "Anna Bianchi",
      email: "anna@example.it",
      userId: "u1",
    });
    expect(selectWaitlistPromotionTarget({ id: "r2", memberId: "m1", status: "confermata" }, member)).toBeNull();
    expect(selectWaitlistPromotionTarget({ id: "r2", memberId: "m1", status: "annullata" }, member)).toBeNull();
    expect(selectWaitlistPromotionTarget({ id: "r2", memberId: "m1", status: "lista_attesa" }, null)).toMatchObject({
      registrationId: "r2",
      memberId: "m1",
      memberName: "",
      email: "",
      userId: "",
    });
    expect(selectWaitlistPromotionTarget({ id: "r2", status: "lista_attesa" }, null)).toBeNull();
    expect(selectWaitlistPromotionTarget(null, member)).toBeNull();
  });

  it("compone il messaggio per il destinatario selezionato", () => {
    const registration = { id: "r2", memberId: "m1", status: "lista_attesa" };
    const member = { ...MEMBER, id: "m1", userId: "u1" };
    const target = selectWaitlistPromotionTarget(registration, member);
    const message = buildWaitlistPromotionEmail({
      event: EVENT,
      member,
      baseUrl: "https://club.example",
    });
    expect(target).toMatchObject({ registrationId: "r2", memberId: "m1", email: "anna@example.it" });
    expect(message).toMatchObject({
      email: target?.email,
      name: target?.memberName,
      subject: "Posto confermato: Giro delle Colline · Pedale Bellariese",
    });
    expect(message?.bodyMd).toContain("[Apri l'evento](https://club.example/eventi/giro-colline)");
  });
});

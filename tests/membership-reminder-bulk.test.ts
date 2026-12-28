import { describe, expect, it } from "vitest";
import {
  MEMBERSHIP_REMINDER_RULE,
  buildBulkReminderSummary,
  planBulkMembershipReminders,
} from "../src/lib/membership-reminder-bulk";

const MEMBERS = [
  { id: "m1", firstName: "Mario", lastName: "Rossi", email: "mario@example.it" },
  { id: "m2", firstName: "Anna", lastName: "Bianchi", email: "anna@example.it" },
  { id: "m5", firstName: "Luca", lastName: "Verdi", userId: "u5" },
  { id: "m6", firstName: "Giulia", lastName: "Neri", email: "giulia@example.it" },
  { id: "m9", firstName: "Paolo", lastName: "Gialli", email: "paolo@example.it" },
  { id: "m10", firstName: "Sara", lastName: "Blu", email: "sara@example.it" },
  { id: "m11", firstName: "Eva", lastName: "Rosa", email: "eva@example.it" },
  { id: "m7", firstName: "Senza", lastName: "Contatti" },
];

const TODAY = "2026-12-25";

const MEMBERSHIPS = [
  { id: "ms1", memberId: "m1", seasonYear: 2026, paymentStatus: "da_pagare" },
  { id: "ms2", memberId: "m2", seasonYear: 2026, paymentStatus: "pagato" },
  { id: "ms3", memberId: "m2", seasonYear: 2026, paymentStatus: "esente" },
  { id: "ms4", memberId: "m1", seasonYear: 2025, paymentStatus: "da_pagare" },
  { id: "ms5", memberId: "m5", seasonYear: 2026, paymentStatus: "da_pagare" },
  { id: "ms6", memberId: "m6", seasonYear: 2026, paymentStatus: "da_pagare" },
  { id: "ms7", memberId: "m7", seasonYear: 2026, paymentStatus: "da_pagare" },
  { id: "ms8", memberId: "mancante", seasonYear: 2026, paymentStatus: "da_pagare" },
  { id: "ms9", memberId: "m9", seasonYear: 2026, paymentStatus: "da_pagare" },
  { id: "ms10", memberId: "m10", seasonYear: 2026, paymentStatus: "da_pagare" },
  { id: "ms11", memberId: "m11", seasonYear: 2026, paymentStatus: "da_pagare" },
];

const DISPATCHES = [
  { id: "d1", ruleKey: MEMBERSHIP_REMINDER_RULE, entityType: "membership", entityId: "ms6", dueKey: TODAY },
  { id: "d2", ruleKey: MEMBERSHIP_REMINDER_RULE, entityType: "membership", entityId: "ms9", dueKey: "2026-12-24" },
  { id: "d3", ruleKey: "certificate_expiring", entityType: "membership", entityId: "ms10", dueKey: TODAY },
  { id: "d4", ruleKey: MEMBERSHIP_REMINDER_RULE, entityType: "member", entityId: "ms11", dueKey: TODAY },
];

describe("solleciti in blocco per le quote", () => {
  it("sceglie solo i tesseramenti non pagati della stagione con un contatto", () => {
    const plan = planBulkMembershipReminders({
      memberships: MEMBERSHIPS,
      members: MEMBERS,
      dispatches: DISPATCHES,
      today: TODAY,
    });
    expect(plan.year).toBe("2026");
    expect(plan.toSend.map((item) => item.membership.id)).toEqual(["ms1", "ms5", "ms9", "ms10", "ms11"]);
    expect(plan.toSend.every((item) => item.member && item.member.id)).toBe(true);
    expect(plan.alreadySent.map((membership) => membership.id)).toEqual(["ms6"]);
    expect(plan.skipped.map((membership) => membership.id)).toEqual(["ms7", "ms8"]);
  });

  it("accetta stagioni numeriche o stringa e usa la data a Roma", () => {
    const plan = planBulkMembershipReminders({
      memberships: [{ id: "s1", memberId: "m1", seasonYear: "2026", paymentStatus: "da_pagare" }],
      members: MEMBERS,
      today: TODAY,
    });
    expect(plan.toSend).toHaveLength(1);
    expect(plan.toSend[0].membership.id).toBe("s1");
  });

  it("include i tesseramenti con rate non pagate e salta quelli con tutte le rate saldate", () => {
    const plan = planBulkMembershipReminders({
      memberships: [
        {
          id: "rate1",
          memberId: "m1",
          seasonYear: 2026,
          paymentStatus: "parziale",
          installments: [
            { number: 1, amountCents: 5000, dueDate: "2026-01-01", paidOn: "2026-01-05", paymentId: "p1" },
            { number: 2, amountCents: 5000, dueDate: "2026-02-01" },
          ],
        },
        {
          id: "rate2",
          memberId: "m2",
          seasonYear: 2026,
          paymentStatus: "da_pagare",
          installments: [
            { number: 1, amountCents: 5000, dueDate: "2026-01-01", paidOn: "2026-01-05", paymentId: "p2" },
          ],
        },
        {
          id: "rate3",
          memberId: "m1",
          seasonYear: 2026,
          paymentStatus: "pagato",
          installments: [
            { number: 1, amountCents: 5000, dueDate: "2026-01-01", paidOn: "2026-01-05", paymentId: "p3" },
            { number: 2, amountCents: 5000, dueDate: "2026-02-01" },
          ],
        },
      ],
      members: MEMBERS,
      today: TODAY,
    });
    expect(plan.toSend.map((item) => item.membership.id)).toEqual(["rate1", "rate3"]);
  });

  it("non salta i minorenni senza contatti propri ma con email del tutore", () => {
    const plan = planBulkMembershipReminders({
      memberships: [
        { id: "msMinor", memberId: "mMinor", seasonYear: 2026, paymentStatus: "da_pagare" },
        { id: "msMinorNo", memberId: "mMinorNo", seasonYear: 2026, paymentStatus: "da_pagare" },
        { id: "msAdult", memberId: "mAdult", seasonYear: 2026, paymentStatus: "da_pagare" },
      ],
      members: [
        {
          id: "mMinor",
          firstName: "Lia",
          lastName: "Blu",
          birthDate: "2012-01-01",
          guardians: [{ id: "g1", name: "Mamma Blu", email: "mamma@example.it", primary: true }],
        },
        {
          id: "mMinorNo",
          firstName: "Ugo",
          lastName: "Grigi",
          birthDate: "2012-01-01",
          guardians: [{ id: "g1", name: "Papa Grigi", phone: "3332222222", primary: true }],
        },
        {
          id: "mAdult",
          firstName: "Anna",
          lastName: "Verdi",
          birthDate: "1990-01-01",
          guardians: [{ id: "g1", name: "Tutore Adulto", email: "tutore@example.it", primary: true }],
        },
      ],
      today: TODAY,
    });
    expect(plan.toSend.map((item) => item.membership.id)).toEqual(["msMinor"]);
    expect(plan.skipped.map((membership) => membership.id)).toEqual(["msMinorNo", "msAdult"]);
  });

  it("compone il riepilogo con inviati, già inviati e saltati", () => {
    const summary = buildBulkReminderSummary({ year: 2026, sent: 3, alreadySent: 1, skipped: 2 });
    expect(summary).toEqual({
      year: "2026",
      sent: 3,
      alreadySent: 1,
      skipped: 2,
      total: 6,
      message: "Solleciti quota 2026: 3 inviati, 1 già inviati oggi, 2 saltati.",
    });
  });

  it("gestisce riepilogo vuoto e valori non validi", () => {
    const empty = buildBulkReminderSummary();
    expect(empty).toMatchObject({ year: "", sent: 0, alreadySent: 0, skipped: 0, total: 0 });
    expect(empty.message).toBe("Solleciti quota: 0 inviati, 0 già inviati oggi, 0 saltati.");
    const clamped = buildBulkReminderSummary({ year: "2025", sent: -2, alreadySent: "1" as any, skipped: Number.NaN });
    expect(clamped).toMatchObject({ year: "2025", sent: 0, alreadySent: 1, skipped: 0, total: 1 });
  });
});

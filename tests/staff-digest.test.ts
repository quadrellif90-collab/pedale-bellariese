import { describe, expect, it } from "vitest";
import {
  STAFF_DIGEST_MAX_ITEMS,
  buildStaffDigest,
  buildStaffDigestMessage,
  digestSectionsForPermissions,
  isoWeekKey,
  isoWeekday,
  normalizeStaffDigestSettings,
  resolveStaffDigestRecipients,
  staffDigestDue,
} from "../src/lib/staff-digest";

function baseInput(overrides: Record<string, any> = {}) {
  return {
    today: "2026-12-28",
    members: [
      { id: "m1", firstName: "Mario", lastName: "Rossi", email: "mario@example.it", status: "attivo" },
      { id: "m2", firstName: "Anna", lastName: "Bianchi", email: "anna@example.it", status: "attivo" },
      { id: "m3", firstName: "Luca", lastName: "Verdi", email: "luca@example.it", status: "attivo" },
    ],
    certificates: [
      { id: "c1", memberId: "m1", reviewStatus: "approvato", expiresOn: "2027-01-10" },
      { id: "c2", memberId: "m2", reviewStatus: "approvato", expiresOn: "2026-12-20" },
      { id: "c3", memberId: "m2", reviewStatus: "approvato", expiresOn: "2027-02-15" },
      { id: "c4", memberId: "m3", reviewStatus: "in_attesa", expiresOn: "2027-01-05" },
    ],
    memberships: [
      { id: "ms1", memberId: "m1", seasonYear: "2027", membershipTypeName: "Ordinario", status: "attiva", validUntil: "2027-01-20", feeCents: 5000, paymentStatus: "pagato" },
      {
        id: "ms2",
        memberId: "m2",
        seasonYear: "2027",
        membershipTypeName: "Ordinario",
        status: "attiva",
        validUntil: "2027-02-20",
        feeCents: 7500,
        paymentStatus: "parziale",
        installments: [
          { number: 1, amountCents: 2500, dueDate: "2026-12-10", paidOn: "2026-12-10", paymentId: "p1" },
          { number: 2, amountCents: 2500, dueDate: "2027-01-05" },
          { number: 3, amountCents: 2500, dueDate: "2027-03-10" },
        ],
      },
      { id: "ms3", memberId: "m3", seasonYear: "2027", membershipTypeName: "Under 23", status: "attiva", validUntil: "2027-01-10", feeCents: 6000, paymentStatus: "da_pagare" },
    ],
    events: [
      { id: "e1", title: "Uscita di gennaio", status: "published", startAt: "2027-01-10T09:00:00.000Z", feeCents: 1000 },
      { id: "e2", title: "Evento di marzo", status: "published", startAt: "2027-03-01T09:00:00.000Z", feeCents: 0 },
      { id: "e3", title: "Evento annullato", status: "cancelled", startAt: "2027-01-05T09:00:00.000Z", feeCents: 0 },
      { id: "e4", title: "Evento vuoto", status: "published", startAt: "2027-01-08T09:00:00.000Z", feeCents: 0 },
    ],
    registrations: [
      { id: "r1", eventId: "e1", memberId: "m1", status: "confermata", paymentStatus: "da_pagare" },
      { id: "r2", eventId: "e1", memberId: "m2", status: "confermata", paymentStatus: "pagato" },
      { id: "r3", eventId: "e1", memberId: "m3", status: "lista_attesa", paymentStatus: "da_pagare" },
      { id: "r4", eventId: "e1", memberId: "m1", status: "annullata", paymentStatus: "da_pagare" },
    ],
    clothingOrders: [
      { id: "o1", orderNumber: "PB-2027-A", memberId: "m1", status: "ordinato", submittedAt: "2026-12-20T10:00:00.000Z", totalCents: 4500 },
      { id: "o2", orderNumber: "PB-2027-B", memberId: "m2", status: "pronto_ritiro", submittedAt: "2026-12-21T10:00:00.000Z", totalCents: 3000 },
      { id: "o3", orderNumber: "PB-2027-C", memberId: "m3", status: "consegnato", submittedAt: "2026-12-10T10:00:00.000Z", totalCents: 2000 },
      { id: "o4", orderNumber: "PB-2027-D", memberId: "m3", status: "annullata", submittedAt: "2026-12-11T10:00:00.000Z", totalCents: 2000 },
    ],
    ...overrides,
  };
}

describe("impostazioni e calendario del digest settimanale", () => {
  it("normalizza frequenza e giorno con default spento e lunedì", () => {
    expect(normalizeStaffDigestSettings()).toEqual({ frequency: "off", day: 1 });
    expect(normalizeStaffDigestSettings({ staff_digest_frequency: " WEEKLY ", staff_digest_day: "5" })).toEqual({ frequency: "weekly", day: 5 });
    expect(normalizeStaffDigestSettings({ staff_digest_frequency: "daily", staff_digest_day: "99" })).toEqual({ frequency: "off", day: 1 });
    expect(normalizeStaffDigestSettings({ frequency: "weekly", day: "0" })).toEqual({ frequency: "weekly", day: 1 });
  });

  it("calcola giorno ISO e chiave settimanale stabili", () => {
    expect(isoWeekday("2026-12-28")).toBe(1);
    expect(isoWeekday("2027-01-03")).toBe(7);
    expect(isoWeekKey("2026-12-28")).toBe("2026-W53");
    expect(isoWeekKey("2027-01-04")).toBe("2027-W01");
  });

  it("considera dovuto il digest solo con frequenza settimanale nel giorno configurato", () => {
    expect(staffDigestDue({ frequency: "off", day: 1 }, "2026-12-28")).toBe(false);
    expect(staffDigestDue({ frequency: "weekly", day: 1 }, "2026-12-28")).toBe(true);
    expect(staffDigestDue({ frequency: "weekly", day: 2 }, "2026-12-28")).toBe(false);
  });
});

describe("raccolta delle voci del digest", () => {
  it("include solo scadenze e attività pertinenti dei prossimi 30 giorni", () => {
    const data = buildStaffDigest(baseInput());
    expect(data.today).toBe("2026-12-28");
    expect(data.windowEnd).toBe("2027-01-27");
    expect(data.counts).toEqual({ certificates: 1, memberships: 2, dues: 2, events: 1, clothing: 2 });
    expect(data.total).toBe(8);

    expect(data.items.certificates).toEqual([
      { memberId: "m1", memberName: "Mario Rossi", expiresOn: "2027-01-10", daysLeft: 13 },
    ]);
    expect(data.items.memberships.map((row) => row.membershipId)).toEqual(["ms3", "ms1"]);
    expect(data.items.dues.map((row) => `${row.membershipId}:${row.label}`)).toEqual(["ms2:Rata 2", "ms3:Quota"]);
    expect(data.items.dues[0]).toMatchObject({ amountCents: 2500, dueDate: "2027-01-05", daysLeft: 8 });
    expect(data.items.events[0]).toMatchObject({ eventId: "e1", confirmed: 2, waitlist: 1, unpaid: 1 });
    expect(data.items.clothing.map((row) => row.orderNumber)).toEqual(["PB-2027-B", "PB-2027-A"]);
    expect(data.items.clothing[0]).toMatchObject({ stage: "pronto_ritiro", memberName: "Anna Bianchi", totalCents: 3000 });
  });

  it("restituisce zero voci senza dati", () => {
    const data = buildStaffDigest({ today: "2026-12-28" });
    expect(data.total).toBe(0);
    expect(data.counts).toEqual({ certificates: 0, memberships: 0, dues: 0, events: 0, clothing: 0 });
  });
});

describe("destinatari limitati ai permessi pertinenti", () => {
  const roleDefinitions = [
    { id: "admin" },
    { id: "segreteria" },
    { id: "eventi" },
    { id: "vestiario" },
    { id: "comunicazioni" },
    { id: "custom" },
  ];
  const rolePermissionRows = [
    { roleId: "admin", permission: "admin.access" },
    { roleId: "admin", permission: "certificates.verify" },
    { roleId: "admin", permission: "memberships.manage" },
    { roleId: "admin", permission: "payments.manage" },
    { roleId: "admin", permission: "events.manage" },
    { roleId: "admin", permission: "clothing.manage" },
    { roleId: "segreteria", permission: "admin.access" },
    { roleId: "segreteria", permission: "certificates.verify" },
    { roleId: "segreteria", permission: "memberships.manage" },
    { roleId: "eventi", permission: "admin.access" },
    { roleId: "eventi", permission: "events.manage" },
    { roleId: "vestiario", permission: "admin.access" },
    { roleId: "vestiario", permission: "clothing.manage" },
    { roleId: "comunicazioni", permission: "admin.access" },
    { roleId: "comunicazioni", permission: "communications.send" },
    { roleId: "custom", permission: "events.manage" },
  ];
  const userRoles = [
    { userId: "u1", roleId: "segreteria", userEmail: "segreteria@example.it", userName: "Segreteria" },
    { userId: "u2", roleId: "eventi", userEmail: "eventi@example.it", userName: "Eventi" },
    { userId: "u3", roleId: "vestiario", userEmail: "vestiario@example.it", userName: "Vestiario" },
    { userId: "u4", roleId: "comunicazioni", userEmail: "comunicazioni@example.it", userName: "Comunicazioni" },
    { userId: "u5", roleId: "admin", userEmail: "admin@example.it", userName: "Admin" },
    { userId: "u6", roleId: "custom", userEmail: "custom@example.it", userName: "Custom" },
  ];

  it("assegna a ciascun utente solo le sezioni consentite dai suoi permessi", () => {
    const recipients = resolveStaffDigestRecipients({
      userRoles,
      roleDefinitions,
      rolePermissionRows,
      bootstrapExpected: true,
    });
    const byEmail = Object.fromEntries(recipients.map((recipient) => [recipient.email, recipient.sections]));
    expect(byEmail["segreteria@example.it"]).toEqual(["certificates", "memberships", "dues"]);
    expect(byEmail["eventi@example.it"]).toEqual(["events"]);
    expect(byEmail["vestiario@example.it"]).toEqual(["clothing"]);
    expect(byEmail["admin@example.it"]).toEqual(["certificates", "memberships", "dues", "events", "clothing"]);
    expect(byEmail["custom@example.it"]).toEqual(["events"]);
    expect(byEmail["comunicazioni@example.it"]).toBeUndefined();
    expect(recipients).toHaveLength(5);
  });

  it("riconosce payments.manage come permesso pertinente per le quote", () => {
    expect(digestSectionsForPermissions(["payments.manage"])).toEqual(["dues"]);
    expect(digestSectionsForPermissions(["communications.send", "content.manage"])).toEqual([]);
    expect(digestSectionsForPermissions([], true)).toEqual(["certificates", "memberships", "dues", "events", "clothing"]);
  });

  it("deduplica per email e unisce le sezioni di ruoli diversi", () => {
    const recipients = resolveStaffDigestRecipients({
      userRoles: [
        { userId: "u1", roleId: "eventi", userEmail: "unico@example.it", userName: "Unico" },
        { userId: "u1", roleId: "vestiario", userEmail: "unico@example.it", userName: "Unico" },
      ],
      roleDefinitions,
      rolePermissionRows,
      bootstrapExpected: true,
    });
    expect(recipients).toHaveLength(1);
    expect(recipients[0].sections).toEqual(["events", "clothing"]);
  });

  it("in errore di lettura o configurazione vuota non invia a nessuno (fail-closed)", () => {
    expect(
      resolveStaffDigestRecipients({
        userRoles,
        roleDefinitions,
        rolePermissionRows,
        bootstrapExpected: true,
        readError: "timeout",
      }),
    ).toEqual([]);
    expect(
      resolveStaffDigestRecipients({
        userRoles: [{ userId: "u1", roleId: "segreteria", userEmail: "segreteria@example.it" }],
        roleDefinitions: [{ id: "segreteria" }],
        rolePermissionRows: [],
        bootstrapExpected: true,
      }),
    ).toEqual([]);
  });

  it("applica i preset solo con bootstrap previsto e configurazione assente", () => {
    const input = {
      userRoles: [{ userId: "u1", roleId: "segreteria", userEmail: "segreteria@example.it" }],
      roleDefinitions: [],
      rolePermissionRows: [],
    };
    expect(resolveStaffDigestRecipients({ ...input, bootstrapExpected: true })[0]?.sections).toEqual([
      "certificates",
      "memberships",
      "dues",
    ]);
    expect(resolveStaffDigestRecipients({ ...input, bootstrapExpected: false })).toEqual([]);
  });
});

describe("composizione del messaggio del digest", () => {
  it("include solo le sezioni richieste e i relativi collegamenti", () => {
    const data = buildStaffDigest(baseInput());
    const message = buildStaffDigestMessage({ data, sections: ["events"] });
    expect(message.title).toBe("Riepilogo settimanale dello staff");
    expect(message.subject).toBe("Pedale Bellariese · riepilogo settimanale staff");
    expect(message.sections).toEqual(["events"]);
    expect(message.totalItems).toBe(1);
    expect(message.bodyMd).toContain("Iscrizioni eventi da gestire");
    expect(message.bodyMd).toContain("Uscita di gennaio");
    expect(message.bodyMd).toContain("[Apri Eventi](/gestione/eventi)");
    expect(message.bodyMd).not.toContain("Certificati in scadenza");
  });

  it("compone tutte le sezioni con dati e riepiloga gli ordini vestiario", () => {
    const data = buildStaffDigest(baseInput());
    const message = buildStaffDigestMessage({ data });
    expect(message.sections).toEqual(["certificates", "memberships", "dues", "events", "clothing"]);
    expect(message.bodyMd).toContain("Certificati in scadenza (prossimi 30 giorni)");
    expect(message.bodyMd).toContain("Tesseramenti in scadenza (prossimi 30 giorni)");
    expect(message.bodyMd).toContain("Quote in scadenza (prossimi 30 giorni)");
    expect(message.bodyMd).toContain("Ordini vestiario da gestire");
    expect(message.bodyMd).toContain("2 ordini aperti: 1 pronti per il ritiro, 1 da preparare");
  });

  it("limita le righe mostrate e indica quante voci restano", () => {
    const members = Array.from({ length: STAFF_DIGEST_MAX_ITEMS + 2 }, (_, index) => ({
      id: `m${index + 1}`,
      firstName: `Socio${index + 1}`,
      lastName: "Test",
      status: "attivo",
    }));
    const memberships = members.map((member, index) => ({
      id: `ms${index + 1}`,
      memberId: member.id,
      seasonYear: "2027",
      membershipTypeName: "Ordinario",
      status: "attiva",
      validUntil: "2027-01-10",
      feeCents: 5000,
      paymentStatus: "pagato",
    }));
    const data = buildStaffDigest({ today: "2026-12-28", members, memberships });
    const message = buildStaffDigestMessage({ data, sections: ["memberships"] });
    expect(message.bodyMd).toContain(`…e altri ${2} tesseramenti in scadenza`);
    expect(message.bodyMd.split("\n").filter((line) => line.startsWith("- **")).length).toBe(STAFF_DIGEST_MAX_ITEMS);
  });

  it("con nessuna voce spiega che non ci sono scadenze", () => {
    const data = buildStaffDigest({ today: "2026-12-28" });
    const message = buildStaffDigestMessage({ data });
    expect(message.sections).toEqual([]);
    expect(message.totalItems).toBe(0);
    expect(message.bodyMd).toContain("Nessuna scadenza o attività da segnalare questa settimana.");
  });
});

import { describe, expect, it } from "vitest";
import { buildEmergencySheetRows } from "../src/lib/emergency-sheet";

const EVENT_ID = "ev1";
const EVENT_DAY = "2026-06-15";

const MEMBERS = [
  {
    id: "m1",
    firstName: "Mario",
    lastName: "Rossi",
    birthDate: "1990-05-10",
    phone: "3331111111",
    emergencyName: "Anna Rossi",
    emergencyPhone: "3332222222",
    guardianName: "Giuseppe Rossi",
    guardianPhone: "3339999999",
  },
  {
    id: "m2",
    firstName: "Luca",
    lastName: "Bianchi",
    birthDate: "2012-03-20",
    phone: "3473333333",
    guardianName: "Paola Bianchi",
    guardianPhone: "3474444444",
    emergencyName: "Paola Bianchi",
    emergencyPhone: "3474444444",
  },
  { id: "m3", firstName: "Ada", lastName: "Verdi", birthDate: "2008-06-15", phone: "3495555555" },
  { id: "m4", firstName: "Giulia", lastName: "Neri", birthDate: "2008-06-16", phone: "3496666666", guardianPhone: "3497777777" },
];

const REGISTRATIONS = [
  { id: "r1", eventId: EVENT_ID, memberId: "m1", status: "confermata" },
  { id: "r2", eventId: EVENT_ID, memberId: "m2", status: "confermata" },
  { id: "r3", eventId: EVENT_ID, memberId: "m3", status: "confermata" },
  { id: "r4", eventId: EVENT_ID, memberId: "m4", status: "confermata" },
  { id: "r5", eventId: EVENT_ID, memberId: "m1", status: "lista_attesa" },
  { id: "r6", eventId: EVENT_ID, memberId: "m2", status: "annullata" },
  { id: "r7", eventId: "altro", memberId: "m1", status: "confermata" },
];

const CERTIFICATES = [
  { memberId: "m1", reviewStatus: "approvato", expiresOn: "2027-01-01" },
  { memberId: "m2", reviewStatus: "in_attesa", expiresOn: "2027-01-01" },
];

const MEMBERSHIPS = [
  { memberId: "m1", seasonYear: 2026, paymentStatus: "pagato" },
  { memberId: "m1", seasonYear: 2025, paymentStatus: "da_pagare" },
  { memberId: "m2", seasonYear: 2026, paymentStatus: "da_pagare" },
  { memberId: "m4", seasonYear: 2026, paymentStatus: "esente" },
];

function build(overrides: Record<string, any> = {}) {
  return buildEmergencySheetRows({
    eventId: EVENT_ID,
    eventDay: EVENT_DAY,
    registrations: REGISTRATIONS,
    members: MEMBERS,
    certificates: CERTIFICATES,
    memberships: MEMBERSHIPS,
    today: "2026-06-01",
    ...overrides,
  });
}

describe("foglio di emergenza eventi", () => {
  it("mette solo gli iscritti confermati dell'evento, ordinati per cognome", () => {
    const rows = build();
    expect(rows.map((row) => row.name)).toEqual([
      "Luca Bianchi",
      "Giulia Neri",
      "Mario Rossi",
      "Ada Verdi",
    ]);
    expect(rows.every((row) => row.memberFound)).toBe(true);
  });

  it("riporta data di nascita, telefoni e contatto di emergenza; il tutore solo per i minorenni", () => {
    const rows = build();
    const rossi = rows.find((row) => row.memberId === "m1")!;
    expect(rossi.minor).toBe(false);
    expect(rossi.birthDate).toBe("1990-05-10");
    expect(rossi.phone).toBe("3331111111");
    expect(rossi.guardianPhone).toBe("");
    expect(rossi.emergencyName).toBe("Anna Rossi");
    expect(rossi.emergencyPhone).toBe("3332222222");
    expect(rossi.emergencyContact).toBe("Anna Rossi · 3332222222");

    const bianchi = rows.find((row) => row.memberId === "m2")!;
    expect(bianchi.minor).toBe(true);
    expect(bianchi.phone).toBe("3473333333");
    expect(bianchi.guardianPhone).toBe("3474444444");
    expect(bianchi.emergencyContact).toBe("Paola Bianchi · 3474444444");

    const neri = rows.find((row) => row.memberId === "m4")!;
    expect(neri.minor).toBe(true);
    expect(neri.guardianPhone).toBe("3497777777");
  });

  it("usa il telefono del tutore principale dell'elenco guardians", () => {
    const rows = buildEmergencySheetRows({
      eventId: EVENT_ID,
      eventDay: EVENT_DAY,
      today: "2026-06-01",
      registrations: [{ id: "r9", eventId: EVENT_ID, memberId: "m9", status: "confermata" }],
      members: [
        {
          id: "m9",
          firstName: "Pietro",
          lastName: "Verdi",
          birthDate: "2012-01-01",
          guardians: [
            { id: "g1", name: "Giulia Verdi", phone: "3331111111" },
            { id: "g2", name: "Marco Verdi", phone: "3332222222", primary: true },
          ],
        },
      ],
    });
    expect(rows[0].minor).toBe(true);
    expect(rows[0].guardianPhone).toBe("3332222222");
  });

  it("considera maggiorenne chi compie 18 anni il giorno dell'evento", () => {
    const rows = build();
    expect(rows.find((row) => row.memberId === "m3")!.minor).toBe(false);
    expect(rows.find((row) => row.memberId === "m3")!.guardianPhone).toBe("");
    expect(rows.find((row) => row.memberId === "m4")!.minor).toBe(true);
  });

  it("riporta stato del certificato e della quota della stagione dell'evento", () => {
    const rows = build();
    const rossi = rows.find((row) => row.memberId === "m1")!;
    expect(rossi.certificateLabel).toBe("Valido");
    expect(rossi.feeLabel).toBe("Pagato");
    expect(rows.find((row) => row.memberId === "m2")!.certificateLabel).toBe("In attesa di verifica");
    expect(rows.find((row) => row.memberId === "m2")!.feeLabel).toBe("Da pagare");
    expect(rows.find((row) => row.memberId === "m3")!.certificateLabel).toBe("Nessun certificato");
    expect(rows.find((row) => row.memberId === "m3")!.feeLabel).toBe("Nessun tesseramento");
    expect(rows.find((row) => row.memberId === "m4")!.feeLabel).toBe("Esente");
  });

  it("valuta la scadenza del certificato al giorno dell'evento", () => {
    const rows = build({
      certificates: [{ memberId: "m1", reviewStatus: "approvato", expiresOn: "2026-06-14" }],
      registrations: [{ id: "r1", eventId: EVENT_ID, memberId: "m1", status: "confermata" }],
      today: "2026-06-01",
    });
    expect(rows[0].certificateLabel).toBe("Scaduto");
    const soon = build({
      certificates: [{ memberId: "m1", reviewStatus: "approvato", expiresOn: "2026-06-20" }],
      registrations: [{ id: "r1", eventId: EVENT_ID, memberId: "m1", status: "confermata" }],
    });
    expect(soon[0].certificateLabel).toContain("In scadenza");
  });

  it("tiene una sola riga per socio confermato", () => {
    const rows = build({
      registrations: [
        { id: "r1", eventId: EVENT_ID, memberId: "m1", status: "confermata" },
        { id: "r8", eventId: EVENT_ID, memberId: "m1", status: "confermata" },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].registrationId).toBe("r1");
  });

  it("include l'iscritto confermato anche se la scheda socio non si trova, in fondo all'elenco", () => {
    const rows = build({
      registrations: [
        { id: "r1", eventId: EVENT_ID, memberId: "m1", status: "confermata" },
        { id: "r9", eventId: EVENT_ID, memberId: "manca", status: "confermata" },
      ],
    });
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({
      memberId: "manca",
      memberFound: false,
      name: "Socio non trovato",
      phone: "",
      guardianPhone: "",
      certificateLabel: "Nessun certificato",
      feeLabel: "Nessun tesseramento",
    });
  });

  it("legge anche i campi in grafia snake_case dei documenti più vecchi", () => {
    const rows = build({
      registrations: [{ id: "r1", eventId: EVENT_ID, memberId: "old", status: "confermata" }],
      members: [
        {
          id: "old",
          first_name: "Piero",
          last_name: "Vecchio",
          birth_date: "2010-01-02",
          telefono: "3400000000",
          guardian_phone: "3401111111",
          emergency_name: "Mamma",
          emergency_phone: "3402222222",
        },
      ],
    });
    expect(rows[0]).toMatchObject({
      name: "Piero Vecchio",
      minor: true,
      phone: "3400000000",
      guardianPhone: "3401111111",
      emergencyContact: "Mamma · 3402222222",
    });
  });
});

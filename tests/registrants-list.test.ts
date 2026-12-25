import { describe, expect, it } from "vitest";
import { buildRegistrantsListRows } from "../src/lib/registrants-list";

const EVENT_ID = "ev1";

const MEMBERS = [
  { id: "m1", firstName: "Mario", lastName: "Rossi", email: "mario.rossi@example.com" },
  { id: "m2", firstName: "Luca", lastName: "Bianchi", email: "luca.bianchi@example.com" },
  { id: "m3", firstName: "Ada", lastName: "Verdi", email: "ada.verdi@example.com" },
  { id: "m4", firstName: "Giulia", lastName: "Neri", email: "giulia.neri@example.com" },
];

const REGISTRATIONS = [
  { id: "r1", eventId: EVENT_ID, memberId: "m1", status: "confermata", paymentStatus: "pagato", bibNumber: "12" },
  { id: "r2", eventId: EVENT_ID, memberId: "m2", status: "confermata", paymentStatus: "da_pagare" },
  { id: "r3", eventId: EVENT_ID, memberId: "m3", status: "confermata", paymentStatus: "esente", bibNumber: "007" },
  { id: "r4", eventId: EVENT_ID, memberId: "m4", status: "lista_attesa", paymentStatus: "da_pagare" },
  { id: "r5", eventId: "altro", memberId: "m1", status: "confermata", paymentStatus: "pagato" },
  { id: "r6", eventId: EVENT_ID, memberId: "m1", status: "annullata", paymentStatus: "pagato" },
];

function build(overrides: Record<string, any> = {}) {
  return buildRegistrantsListRows({
    eventId: EVENT_ID,
    registrations: REGISTRATIONS,
    members: MEMBERS,
    ...overrides,
  });
}

describe("lista iscritti con i pettorali", () => {
  it("prende solo gli iscritti confermati dell'evento", () => {
    const rows = build();
    expect(rows.map((row) => row.memberId)).toEqual(["m2", "m1", "m3"]);
    expect(rows.every((row) => row.memberFound)).toBe(true);
  });

  it("ordina per cognome e numera da 1 in su", () => {
    const rows = build();
    expect(rows.map((row) => row.name)).toEqual(["Luca Bianchi", "Mario Rossi", "Ada Verdi"]);
    expect(rows.map((row) => row.number)).toEqual([1, 2, 3]);
  });

  it("riporta il pettorale com'è e lascia vuoto quello mancante", () => {
    const rows = build();
    expect(rows[0].bibNumber).toBe("");
    expect(rows[1].bibNumber).toBe("12");
    expect(rows[2].bibNumber).toBe("007");
  });

  it("riporta email e stato della quota dell'iscrizione", () => {
    const rows = build();
    expect(rows[0].email).toBe("luca.bianchi@example.com");
    expect(rows[0].feeLabel).toBe("Da pagare");
    expect(rows[1].feeLabel).toBe("Pagato");
    expect(rows[2].feeLabel).toBe("Esente");
  });

  it("tiene una sola riga per socio confermato", () => {
    const rows = build({
      registrations: [
        { id: "r1", eventId: EVENT_ID, memberId: "m1", status: "confermata", paymentStatus: "pagato", bibNumber: "12" },
        { id: "r9", eventId: EVENT_ID, memberId: "m1", status: "confermata", paymentStatus: "pagato", bibNumber: "13" },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].registrationId).toBe("r1");
    expect(rows[0].bibNumber).toBe("12");
  });

  it("mette in fondo, senza pettorale, l'iscritto senza scheda socio", () => {
    const rows = build({
      registrations: [
        { id: "r1", eventId: EVENT_ID, memberId: "m1", status: "confermata", paymentStatus: "pagato" },
        { id: "r8", eventId: EVENT_ID, memberId: "manca", status: "confermata", paymentStatus: "da_pagare", bibNumber: "99" },
      ],
    });
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({
      memberId: "manca",
      memberFound: false,
      name: "Socio non trovato",
      lastName: "",
      firstName: "",
      email: "",
      bibNumber: "99",
      feeLabel: "Da pagare",
      number: 2,
    });
  });

  it("legge anche pettorale e soci in grafia snake_case", () => {
    const rows = build({
      registrations: [{ id: "r1", eventId: EVENT_ID, memberId: "old", status: "confermata", paymentStatus: "pagato", bib_number: "21" }],
      members: [{ id: "old", first_name: "Piero", last_name: "Vecchio", email: "piero@example.com" }],
    });
    expect(rows[0]).toMatchObject({
      name: "Piero Vecchio",
      firstName: "Piero",
      lastName: "Vecchio",
      bibNumber: "21",
      number: 1,
    });
  });

  it("con nessuna iscrizione torna un elenco vuoto", () => {
    expect(build({ registrations: [] })).toEqual([]);
    expect(buildRegistrantsListRows({ eventId: EVENT_ID })).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { buildFamilyHouseholds, guardianMatchKeys } from "../src/lib/families";

const TODAY = "2026-06-01";
const SEASON = 2026;

const MEMBERS = [
  {
    id: "m1",
    firstName: "Luca",
    lastName: "Rossi",
    fiscalCode: "RSSLCU12E10H294X",
    birthDate: "2012-05-10",
    guardians: [
      {
        id: "g1",
        name: "Maria Rossi",
        relation: "Madre",
        email: "maria.rossi@example.it",
        phone: "3331111111",
        fiscalCode: "RSSMRA80A41H294X",
        primary: true,
      },
    ],
  },
  {
    id: "m2",
    firstName: "Anna",
    lastName: "Rossi",
    fiscalCode: "RSSNNA14A60H294Y",
    birthDate: "2014-01-20",
    guardians: [
      {
        id: "g1",
        name: "Maria Rossi",
        relation: "Madre",
        email: "",
        phone: "",
        fiscalCode: "rssmra80a41h294x",
        primary: true,
      },
      {
        id: "g2",
        name: "Paolo Rossi",
        relation: "Padre",
        email: "paolo.rossi@example.it",
        phone: "3332222222",
        fiscalCode: "RSSPLA78M01H294Z",
        primary: false,
      },
    ],
  },
  {
    id: "m3",
    firstName: "Sara",
    lastName: "Bianchi",
    birthDate: "2013-03-03",
    guardians: [
      {
        id: "g1",
        name: "Giulia Bianchi",
        relation: "Madre",
        email: "GIULIA.BIANCHI@example.it",
        phone: "",
        fiscalCode: "",
        primary: true,
      },
    ],
  },
  {
    id: "m4",
    firstName: "Edoardo",
    lastName: "Bianchi",
    birthDate: "2015-07-07",
    guardians: [
      {
        id: "g1",
        name: "Giulia Bianchi",
        relation: "Madre",
        email: "giulia.bianchi@example.it",
        phone: "3334444444",
        fiscalCode: "",
        primary: true,
      },
    ],
  },
  {
    id: "m5",
    firstName: "Ginevra",
    lastName: "Verdi",
    birthDate: "2016-09-09",
    guardians: [{ id: "g1", name: "Carlo Verdi", relation: "Padre", fiscalCode: "VRDCRL75A01H294W", primary: true }],
  },
  {
    id: "m6",
    firstName: "Tommaso",
    lastName: "Verdi",
    birthDate: "2018-02-02",
    guardians: [
      { id: "g1", name: "Carlo Verdi", relation: "Padre", fiscalCode: "VRDCRL75A01H294W", primary: true },
      { id: "g2", name: "Elena Neri", relation: "Madre", email: "elena.neri@example.it", primary: false },
    ],
  },
  {
    id: "m8",
    firstName: "Pietro",
    lastName: "Vecchio",
    birthDate: "2013-01-01",
    guardianName: "Luisa Vecchia",
    guardianEmail: "luisa.vecchia@example.it",
    guardianFiscalCode: "VCCLSU80A41H294X",
  },
  {
    id: "m9",
    firstName: "Chiara",
    lastName: "Vecchio",
    birthDate: "2015-03-03",
    guardianName: "Luisa Vecchia",
    guardianEmail: "LUISA.VECCHIA@example.it",
  },
  {
    id: "a1",
    firstName: "Marco",
    lastName: "Rossi",
    birthDate: "1985-01-01",
    guardians: [{ id: "g1", name: "Maria Rossi", fiscalCode: "RSSMRA80A41H294X", primary: true }],
  },
  { id: "m7", firstName: "Nina", lastName: "Solo", birthDate: "2014-04-04" },
];

const MEMBERSHIPS = [
  { id: "ms1", memberId: "m1", seasonYear: SEASON, feeCents: 10000, paymentStatus: "pagato" },
  { id: "ms2", memberId: "m2", seasonYear: SEASON, feeCents: 6000, paymentStatus: "parziale" },
  {
    id: "ms3",
    memberId: "m3",
    seasonYear: SEASON,
    feeCents: 8000,
    paymentStatus: "parziale",
    installments: [
      { number: 1, amountCents: 4000, dueDate: "2026-01-01", paidOn: "2026-01-10", paymentId: "p-inst" },
      { number: 2, amountCents: 4000, dueDate: "2026-02-01" },
    ],
  },
  { id: "ms4", memberId: "m4", seasonYear: SEASON, feeCents: 5000, paymentStatus: "esente" },
  { id: "ms5", memberId: "m5", seasonYear: SEASON, feeCents: 7000, paymentStatus: "da_pagare" },
  { id: "ms6", memberId: "m6", seasonYear: SEASON, feeCents: 4500, paymentStatus: "pagato" },
  { id: "ms8", memberId: "m8", seasonYear: SEASON, feeCents: 3000, paymentStatus: "parziale" },
  { id: "msOld", memberId: "m1", seasonYear: 2025, feeCents: 9999, paymentStatus: "da_pagare" },
];

const PAYMENTS = [
  { id: "p1", memberId: "m2", targetType: "membership", targetId: "ms2", amountCents: 2500 },
  { id: "p2", memberId: "m6", targetType: "membership", targetId: "ms6", amountCents: 4500 },
  { id: "p3", memberId: "m8", targetType: "membership", targetId: "ms8", amountCents: 1000 },
  { id: "p4", memberId: "m5", targetType: "clothing_order", targetId: "ms5", amountCents: 9999 },
];

function households(overrides: Record<string, any> = {}) {
  return buildFamilyHouseholds({
    members: MEMBERS,
    memberships: MEMBERSHIPS,
    payments: PAYMENTS,
    seasonYear: SEASON,
    today: TODAY,
    ...overrides,
  });
}

function byMemberId(list: ReturnType<typeof households>, memberId: string) {
  return list.find((household) => household.members.some((member) => member.memberId === memberId));
}

describe("nuclei familiari e riepilogo quote", () => {
  it("riconosce le chiavi del tutore da codice fiscale, email o nome", () => {
    expect(guardianMatchKeys({ name: "Maria", fiscalCode: " rssmra80a41h294x ", email: "MARIA@example.it" })).toEqual([
      "cf:RSSMRA80A41H294X",
      "email:maria@example.it",
    ]);
    expect(guardianMatchKeys({ name: "Giulia Bianchi" })).toEqual(["name:giulia bianchi"]);
    expect(guardianMatchKeys({ name: "Giulia Bianchi", phone: "333 444 5555" })).toEqual([
      "name:giulia bianchi",
      "phone:3334445555",
    ]);
    expect(guardianMatchKeys(null)).toEqual([]);
  });

  it("raggruppa i minorenni che condividono un tutore per codice fiscale o email", () => {
    const list = households();
    const rossi = byMemberId(list, "m1");
    expect(rossi).toBeDefined();
    expect(rossi?.members.map((member) => member.memberId).sort()).toEqual(["m1", "m2"]);
    expect(rossi?.guardians).toHaveLength(2);
    const maria = rossi?.guardians.find((guardian) => guardian.fiscalCode === "RSSMRA80A41H294X");
    expect(maria).toMatchObject({
      name: "Maria Rossi",
      relation: "Madre",
      email: "maria.rossi@example.it",
      phone: "3331111111",
      primary: true,
    });
    expect(rossi?.guardians.some((guardian) => guardian.name === "Paolo Rossi")).toBe(true);

    const bianchi = byMemberId(list, "m3");
    expect(bianchi?.members.map((member) => member.memberId).sort()).toEqual(["m3", "m4"]);
    expect(bianchi?.guardians).toHaveLength(1);
    expect(bianchi?.guardians[0]).toMatchObject({
      name: "Giulia Bianchi",
      email: "giulia.bianchi@example.it",
      phone: "3334444444",
    });

    const verdi = byMemberId(list, "m5");
    expect(verdi?.members.map((member) => member.memberId).sort()).toEqual(["m5", "m6"]);
    expect(verdi?.guardians).toHaveLength(2);
    expect(verdi?.guardians.map((guardian) => guardian.name).sort()).toEqual(["Carlo Verdi", "Elena Neri"]);
  });

  it("raggruppa anche i minorenni con gli stessi tutori nei campi legacy", () => {
    const list = households();
    const vecchi = byMemberId(list, "m8");
    expect(vecchi?.members.map((member) => member.memberId).sort()).toEqual(["m8", "m9"]);
    expect(vecchi?.guardians).toHaveLength(1);
    expect(vecchi?.guardians[0]).toMatchObject({
      name: "Luisa Vecchia",
      email: "luisa.vecchia@example.it",
      fiscalCode: "VCCLSU80A41H294X",
    });
  });

  it("esclude adulti e minorenni senza tutore e separa i nuclei senza tutori in comune", () => {
    const list = households();
    expect(list.some((household) => household.members.some((member) => member.memberId === "a1"))).toBe(false);
    expect(list.some((household) => household.members.some((member) => member.memberId === "m7"))).toBe(false);
    const ids = list.flatMap((household) => household.members.map((member) => member.memberId));
    expect(new Set(ids).size).toBe(ids.length);
    expect(list).toHaveLength(4);
  });

  it("calcola dovuto, pagato e saldo per socio e per nucleo nella stagione selezionata", () => {
    const list = households();
    const rossi = byMemberId(list, "m1")!;
    const anna = rossi.members.find((member) => member.memberId === "m2")!;
    expect(anna).toMatchObject({
      hasMembership: true,
      dueCents: 6000,
      paidCents: 2500,
      balanceCents: 3500,
    });
    const luca = rossi.members.find((member) => member.memberId === "m1")!;
    expect(luca).toMatchObject({ hasMembership: true, dueCents: 10000, paidCents: 10000, balanceCents: 0 });
    expect(rossi).toMatchObject({ dueCents: 16000, paidCents: 12500, balanceCents: 3500 });

    const bianchi = byMemberId(list, "m3")!;
    const sara = bianchi.members.find((member) => member.memberId === "m3")!;
    expect(sara).toMatchObject({ dueCents: 8000, paidCents: 4000, balanceCents: 4000 });
    const edoardo = bianchi.members.find((member) => member.memberId === "m4")!;
    expect(edoardo).toMatchObject({ hasMembership: true, dueCents: 0, paidCents: 0, balanceCents: 0 });
    expect(bianchi).toMatchObject({ dueCents: 8000, paidCents: 4000, balanceCents: 4000 });

    const verdi = byMemberId(list, "m5")!;
    expect(verdi).toMatchObject({ dueCents: 11500, paidCents: 4500, balanceCents: 7000 });

    const vecchi = byMemberId(list, "m8")!;
    const chiara = vecchi.members.find((member) => member.memberId === "m9")!;
    expect(chiara).toMatchObject({ hasMembership: false, dueCents: 0, paidCents: 0, balanceCents: 0 });
    const pietro = vecchi.members.find((member) => member.memberId === "m8")!;
    expect(pietro).toMatchObject({ hasMembership: true, dueCents: 3000, paidCents: 1000, balanceCents: 2000 });
    expect(vecchi).toMatchObject({ dueCents: 3000, paidCents: 1000, balanceCents: 2000 });
  });

  it("ignora tesseramenti di altre stagioni e gestisce stagioni non valide", () => {
    const list = households();
    const rossi = byMemberId(list, "m1")!;
    const luca = rossi.members.find((member) => member.memberId === "m1")!;
    expect(luca.dueCents).toBe(10000);
    const emptySeason = households({ seasonYear: 1999 });
    expect(emptySeason.every((household) => household.dueCents === 0 && household.paidCents === 0)).toBe(true);
    expect(
      emptySeason.every((household) =>
        household.members.every((member) => member.hasMembership === false && member.balanceCents === 0),
      ),
    ).toBe(true);
  });

  it("restituisce un elenco vuoto senza soci minorenni con tutore", () => {
    expect(households({ members: [] })).toEqual([]);
    expect(
      households({
        members: [{ id: "a1", firstName: "Adulto", lastName: "Solo", birthDate: "1990-01-01" }],
        memberships: [],
        payments: [],
      }),
    ).toEqual([]);
  });
});

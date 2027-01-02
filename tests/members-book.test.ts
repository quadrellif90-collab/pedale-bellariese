import { describe, expect, it } from "vitest";
import {
  MEMBERS_BOOK_COLUMNS,
  MEMBERS_BOOK_NOTE,
  buildMembersBook,
  buildMembersBookExportRows,
  buildMembersBookRows,
} from "../src/lib/members-book";
import { EXPORT_LISTS, exportFilename, exportUrl } from "../src/lib/exports";

const MEMBERS = [
  {
    id: "m1",
    firstName: "Mario",
    lastName: "Rossi",
    fiscalCode: "RSSMRA85A01H294X",
    status: "attivo",
    joinedOn: "2020-02-01",
  },
  {
    id: "m2",
    firstName: "Luca",
    lastName: "Bianchi",
    fiscalCode: "BNCLUC80A01H294Y",
    status: "cessato",
    joinedOn: "2018-05-10",
    leftOn: "2025-11-30",
  },
  {
    id: "m3",
    firstName: "Ada",
    lastName: "Verdi",
    fiscalCode: "VRDADA90A01H294Z",
    status: "sospeso",
    joinedOn: "2024-01-15",
  },
  {
    id: "m4",
    firstName: "Giulia",
    lastName: "Neri",
    fiscalCode: "NRIGLI10A01H294W",
    status: "in_attesa",
    memberType: "Giovane",
    joinedOn: "2026-03-01",
  },
];

const MEMBERSHIPS = [
  { id: "ms1", memberId: "m1", seasonYear: 2026, cardNumber: "12", membershipTypeName: "Ordinario" },
  { id: "ms2", memberId: "m1", seasonYear: 2025, cardNumber: "99", membershipTypeName: "Vecchio tipo" },
  { id: "ms3", memberId: "m2", seasonYear: 2025, cardNumber: "3", membershipTypeName: "Sostenitore" },
  { id: "ms4", memberId: "m3", seasonYear: 2026, cardNumber: "", membershipTypeName: "Agonista" },
];

function build(overrides: Record<string, any> = {}) {
  return buildMembersBook({
    members: MEMBERS,
    memberships: MEMBERSHIPS,
    seasonYear: 2026,
    clubName: "Club Test",
    today: "2026-12-27",
    ...overrides,
  });
}

describe("libro dei soci", () => {
  it("ordina per numero tessera o codice socio e compone intestazione, stagione e totale", () => {
    const book = build();
    expect(book.clubName).toBe("Club Test");
    expect(book.seasonYear).toBe(2026);
    expect(book.title).toBe("Libro dei soci – stagione 2026");
    expect(book.generatedOn).toBe("2026-12-27");
    expect(book.total).toBe(4);
    expect(book.note).toBe(MEMBERS_BOOK_NOTE);
    expect(book.rows.map((row) => row.memberId)).toEqual(["m2", "m1", "m3", "m4"]);
    expect(book.rows.map((row) => row.number)).toEqual(["3", "12", "m3", "m4"]);
    expect(book.rows.map((row) => row.name)).toEqual([
      "Luca Bianchi",
      "Mario Rossi",
      "Ada Verdi",
      "Giulia Neri",
    ]);
  });

  it("preferisce la tessera della stagione, poi quella più recente con tessera, e ripiega sul codice socio", () => {
    const rows = buildMembersBookRows({
      members: MEMBERS,
      memberships: [
        ...MEMBERSHIPS,
        { id: "ms5", memberId: "m2", seasonYear: 2027, cardNumber: "001", membershipTypeName: "Ordinario" },
      ],
      seasonYear: 2026,
    });
    const byId = Object.fromEntries(rows.map((row) => [row.memberId, row]));
    expect(byId.m1.number).toBe("12");
    expect(byId.m1.memberType).toBe("Ordinario");
    expect(byId.m2.number).toBe("001");
    expect(byId.m3.number).toBe("m3");
    expect(byId.m3.memberType).toBe("Agonista");
    expect(byId.m4.number).toBe("m4");
    expect(byId.m4.memberType).toBe("Giovane");
  });

  it("compila ammissione, dimissione quando presente, tipo e stato leggibili", () => {
    const rows = buildMembersBookRows({ members: MEMBERS, memberships: MEMBERSHIPS, seasonYear: 2026 });
    const byId = Object.fromEntries(rows.map((row) => [row.memberId, row]));
    expect(byId.m1).toMatchObject({
      joinedOn: "2020-02-01",
      joinedOnLabel: "01/02/2020",
      leftOn: "",
      leftOnLabel: "",
      status: "attivo",
      statusLabel: "Attivo",
      memberType: "Ordinario",
      fiscalCode: "RSSMRA85A01H294X",
      signatureNote: "",
    });
    expect(byId.m2).toMatchObject({
      joinedOnLabel: "10/05/2018",
      leftOn: "2025-11-30",
      leftOnLabel: "30/11/2025",
      statusLabel: "Cessato",
      memberType: "Sostenitore",
      number: "3",
    });
    expect(byId.m3.statusLabel).toBe("Sospeso");
    expect(byId.m4).toMatchObject({ memberType: "Giovane", statusLabel: "In attesa" });
  });

  it("legge anche i campi in grafia snake_case e gestisce valori mancanti", () => {
    const rows = buildMembersBookRows({
      members: [
        {
          id: "old1",
          first_name: "Piero",
          last_name: "Vecchio",
          fiscal_code: "VCLPRI60A01H294X",
          status: "cessato",
          joined_on: "2010-09-01",
          left_on: "2024-12-31",
          member_type: "Onorario",
        },
        { id: "senza-dati" },
      ],
      memberships: [
        { member_id: "old1", season_year: 2026, card_number: "7", membership_type_name: "Ordinario" },
      ],
      seasonYear: 2026,
    });
    const byId = Object.fromEntries(rows.map((row) => [row.memberId, row]));
    expect(byId.old1).toMatchObject({
      number: "7",
      name: "Piero Vecchio",
      fiscalCode: "VCLPRI60A01H294X",
      memberType: "Onorario",
      joinedOnLabel: "01/09/2010",
      leftOnLabel: "31/12/2024",
      statusLabel: "Cessato",
    });
    expect(byId["senza-dati"]).toMatchObject({
      number: "senza-dati",
      fiscalCode: "",
      memberType: "",
      joinedOnLabel: "",
      leftOnLabel: "",
      statusLabel: "—",
    });
  });

  it("mostra il nucleo familiare dei soci minorenni con i nomi dei tutori", () => {
    const rows = buildMembersBookRows({
      members: [
        {
          id: "min1",
          firstName: "Pietro",
          lastName: "Verdi",
          fiscalCode: "VRDPTR12A01H294X",
          birthDate: "2012-01-01",
          status: "attivo",
          joinedOn: "2025-01-01",
          guardians: [
            { id: "g1", name: "Giulia Verdi", relation: "Madre", email: "giulia@example.it", primary: true },
            { id: "g2", name: "Marco Verdi", relation: "Padre", phone: "3332222222" },
          ],
        },
        {
          id: "adult",
          firstName: "Anna",
          lastName: "Rossi",
          fiscalCode: "RSSNNA90A01H294X",
          birthDate: "1990-01-01",
          status: "attivo",
          guardians: [{ id: "g1", name: "Tutore Adulto", primary: true }],
        },
        {
          id: "legacy",
          firstName: "Lia",
          lastName: "Blu",
          fiscalCode: "BLULIA12A01H294X",
          birthDate: "2012-05-05",
          status: "attivo",
          guardianName: "Mamma Blu",
        },
      ],
      seasonYear: 2026,
      today: "2026-06-01",
    });
    const byId = Object.fromEntries(rows.map((row) => [row.memberId, row]));
    expect(byId.min1.family).toBe("Giulia Verdi (Madre), Marco Verdi (Padre)");
    expect(byId.adult.family).toBe("");
    expect(byId.legacy.family).toBe("Mamma Blu");
    const exported = buildMembersBookExportRows(rows).find((row) => row.name === "Pietro Verdi");
    expect(exported?.family).toBe("Giulia Verdi (Madre), Marco Verdi (Padre)");
  });

  it("usa la stagione corrente e il nome del club predefiniti quando mancano", () => {
    const book = buildMembersBook({ members: [], today: "2026-12-27" });
    expect(book).toMatchObject({
      clubName: "Pedale Bellariese",
      seasonYear: 2026,
      title: "Libro dei soci – stagione 2026",
      rows: [],
      total: 0,
    });
    const season = buildMembersBook({ members: MEMBERS, seasonYear: 2025, today: "2026-12-27" });
    expect(season.seasonYear).toBe(2025);
  });

  it("esporta le stesse righe e colonne con permesso members.read", () => {
    const book = build();
    const rows = buildMembersBookExportRows(book.rows);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual({
      number: "3",
      name: "Luca Bianchi",
      fiscalCode: "BNCLUC80A01H294Y",
      family: "",
      memberType: "Sostenitore",
      joinedOnLabel: "10/05/2018",
      leftOnLabel: "30/11/2025",
      statusLabel: "Cessato",
      signatureNote: "",
    });
    expect(MEMBERS_BOOK_COLUMNS.map((column) => column.header)).toEqual([
      "N.",
      "Cognome e nome",
      "Codice fiscale",
      "Nucleo familiare",
      "Tipo socio",
      "Ammesso il",
      "Dimesso il",
      "Stato",
      "Firma/Note",
    ]);
    expect(EXPORT_LISTS.librosoci).toEqual({
      permission: "members.write",
      filename: "libro-soci",
      sheet: "Libro soci",
    });
    expect(exportUrl("librosoci", "csv", { stagione: 2026 })).toBe(
      "/api/export/librosoci?formato=csv&stagione=2026",
    );
    expect(exportFilename("librosoci", "xlsx", "2026", "2026-12-27")).toBe(
      "libro-soci-2026-2026-12-27.xlsx",
    );
  });
});

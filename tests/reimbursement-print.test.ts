import { describe, expect, it } from "vitest";
import { REIMBURSEMENT_PRINT_NOTE, buildReimbursementPrint } from "../src/lib/reimbursement-print";

const REIMBURSEMENTS = [
  {
    id: "r1",
    date: "2026-03-10",
    memberId: "m1",
    memberName: "Mario Rossi",
    description: "Trasferta gara",
    amountCents: 4500,
    method: "bonifico",
    notes: "Carburante",
    status: "da_rimborsare",
  },
  {
    id: "r2",
    date: "2026-02-01",
    memberId: "m2",
    memberName: "Lucia Bianchi",
    description: "Materiale gara",
    amountCents: 12000,
    method: "contanti",
    status: "rimborsato",
    expenseId: "e1",
  },
  {
    id: "r3",
    date: "2025-12-20",
    memberId: "m1",
    memberName: "Mario Rossi",
    description: "Quota percorso",
    amountCents: 3000,
    method: "carta",
    status: "rimborsato",
  },
  {
    id: "r4",
    date: "2026-03-05",
    memberId: "m3",
    memberName: "Paolo Verdi",
    description: "Riparazione bici",
    amountCents: 2300,
    method: "non valido",
  },
  {
    id: "r5",
    date: "2026-01-15",
    member_name: "Anna Verdi",
    causale: "Iscrizione",
    amount_cents: 1500,
    metodo: "bonifico",
    stato: "Rimborsato",
  },
];

describe("stampa distinta rimborsi: composizione del foglio", () => {
  it("compone intestazione, titolo, riepilogo, righe, totale e nota senza filtri", () => {
    const print = buildReimbursementPrint({ reimbursements: REIMBURSEMENTS, clubName: "Club Test" });
    expect(print.clubName).toBe("Club Test");
    expect(print.year).toBe("");
    expect(print.periodLabel).toBe("Tutti gli anni");
    expect(print.title).toBe("Distinta rimborsi – tutti gli anni");
    expect(print.filterLabels).toEqual([]);
    expect(print.toPay).toContain("68,00");
    expect(print.paid).toContain("165,00");
    expect(print.count).toBe("5");
    expect(print.total).toContain("233,00");
    expect(print.note).toBe(REIMBURSEMENT_PRINT_NOTE);
    expect(print.note).toBe("Documento gestionale non fiscale");
    expect(buildReimbursementPrint({ reimbursements: REIMBURSEMENTS }).clubName).toBe("Pedale Bellariese");
  });

  it("ordina i rimborsi dal più recente e riporta valori, stato e metodo normalizzati", () => {
    const print = buildReimbursementPrint({ reimbursements: REIMBURSEMENTS });
    expect(print.rows.map((row) => row.id)).toEqual(["r1", "r4", "r2", "r5", "r3"]);
    expect(print.rows[0]).toMatchObject({
      id: "r1",
      date: "10/03/2026",
      member: "Mario Rossi",
      description: "Trasferta gara",
      method: "bonifico",
      status: "Da rimborsare",
    });
    expect(print.rows[0].amount).toContain("45,00");
    expect(print.rows[1]).toMatchObject({
      id: "r4",
      date: "05/03/2026",
      member: "Paolo Verdi",
      method: "altro",
      status: "Da rimborsare",
    });
    expect(print.rows[2]).toMatchObject({
      id: "r2",
      status: "Rimborsato",
      amount: expect.stringContaining("120,00"),
    });
    expect(print.rows[3]).toMatchObject({
      id: "r5",
      member: "Anna Verdi",
      description: "Iscrizione",
      status: "Rimborsato",
      amount: expect.stringContaining("15,00"),
    });
    expect(print.rows[4]).toMatchObject({ id: "r3", date: "20/12/2025", status: "Rimborsato" });
  });

  it("filtra per anno e stato come la pagina Rimborsi e riporta i filtri applicati", () => {
    const print = buildReimbursementPrint({
      reimbursements: REIMBURSEMENTS,
      filters: { anno: "2026", stato: "da_rimborsare" },
    });
    expect(print.title).toBe("Distinta rimborsi – anno 2026");
    expect(print.year).toBe("2026");
    expect(print.filterLabels).toEqual(["Anno 2026", "Stato Da rimborsare"]);
    expect(print.rows.map((row) => row.id)).toEqual(["r1", "r4"]);
    expect(print.count).toBe("2");
    expect(print.toPay).toContain("68,00");
    expect(print.paid).toContain("0,00");
    expect(print.total).toContain("68,00");

    const year = buildReimbursementPrint({ reimbursements: REIMBURSEMENTS, filters: { anno: "2026" } });
    expect(year.title).toBe("Distinta rimborsi – anno 2026");
    expect(year.filterLabels).toEqual(["Anno 2026"]);
    expect(year.rows.map((row) => row.id)).toEqual(["r1", "r4", "r2", "r5"]);
    expect(year.toPay).toContain("68,00");
    expect(year.paid).toContain("135,00");
    expect(year.count).toBe("4");
    expect(year.total).toContain("203,00");

    const paid = buildReimbursementPrint({ reimbursements: REIMBURSEMENTS, filters: { stato: "rimborsato" } });
    expect(paid.filterLabels).toEqual(["Stato Rimborsato"]);
    expect(paid.rows.map((row) => row.id)).toEqual(["r2", "r5", "r3"]);
  });

  it("gestisce un elenco senza risultati", () => {
    const empty = buildReimbursementPrint({ reimbursements: REIMBURSEMENTS, filters: { anno: "2024" } });
    expect(empty.title).toBe("Distinta rimborsi – anno 2024");
    expect(empty.filterLabels).toEqual(["Anno 2024"]);
    expect(empty.rows).toEqual([]);
    expect(empty.toPay).toContain("0,00");
    expect(empty.paid).toContain("0,00");
    expect(empty.count).toBe("0");
    expect(empty.total).toContain("0,00");
  });
});

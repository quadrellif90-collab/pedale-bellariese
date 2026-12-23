import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  MEMBER_COLUMNS,
  MEMBERSHIP_COLUMNS,
  ORDER_COLUMNS,
  REGISTRATION_COLUMNS,
  buildMembersExport,
  buildMembershipsExport,
  buildOrdersExport,
  buildRegistrationsExport,
  exportFilename,
  exportUrl,
  filterMembersForList,
  groupEventRegistrations,
  sortMembershipsForList,
  sortOrdersForList,
  toCsv,
} from "../src/lib/exports";
import { buildXlsxBuffer } from "../src/lib/xlsx-export";

const MEMBERS = [
  { id: "m1", firstName: "Mario", lastName: "Rossi", fiscalCode: "RSSMRA85M01H294X", email: "mario@example.it", phone: "3331234567", status: "attivo" },
  { id: "m2", firstName: "Anna", lastName: "Bianchi", fiscalCode: "BNCNNA90A01H294Y", email: "anna@example.it", phone: "", status: "sospeso" },
  { id: "m3", firstName: "Luca", lastName: "Verdi", fiscalCode: "VRDLCU85M01H294Z", email: "", phone: "", status: "attivo" },
];

const CERTS = [
  { id: "c1", memberId: "m1", expiresOn: "2099-12-31", reviewStatus: "approvato" },
  { id: "c2", memberId: "m2", expiresOn: "2020-01-01", reviewStatus: "approvato" },
];

const MEMBERSHIPS = [
  { id: "t1", memberId: "m1", seasonYear: 2026, membershipTypeName: "Senior", federation: "FCI", cardNumber: "123", status: "attiva", paymentStatus: "pagato", feeCents: 5000, validFrom: "2026-01-01", validUntil: "2026-12-31", paidOn: "2026-01-15", paymentMethod: "bonifico" },
  { id: "t2", memberId: "m2", seasonYear: 2026, membershipTypeName: "Senior", status: "attiva", paymentStatus: "da_pagare", feeCents: 5000 },
  { id: "t3", memberId: "m3", seasonYear: 2025, membershipTypeName: "Junior", status: "scaduta", paymentStatus: "pagato", feeCents: 3000 },
];

describe("export elenchi del gestionale", () => {
  it("filtra e ordina i soci come la pagina (ricerca e stato)", () => {
    expect(filterMembersForList(MEMBERS).map((m) => m.id)).toEqual(["m2", "m1", "m3"]);
    expect(filterMembersForList(MEMBERS, { q: "mario" }).map((m) => m.id)).toEqual(["m1"]);
    expect(filterMembersForList(MEMBERS, { stato: "attivo" }).map((m) => m.id)).toEqual(["m1", "m3"]);
    expect(filterMembersForList(MEMBERS, { q: "rossi", stato: "sospeso" })).toEqual([]);
  });

  it("esporta i soci con stato del certificato e della quota della stagione", () => {
    const rows = buildMembersExport(MEMBERS, CERTS, MEMBERSHIPS, { year: 2026 });
    expect(rows.map((r) => r.lastName)).toEqual(["Bianchi", "Rossi", "Verdi"]);
    expect(rows[0]).toMatchObject({ status: "Sospeso", certificate: "Scaduto", fee: "Da pagare" });
    expect(rows[1]).toMatchObject({ firstName: "Mario", fiscalCode: "RSSMRA85M01H294X", status: "Attivo", certificate: "Valido", fee: "Pagato" });
    expect(rows[2]).toMatchObject({ certificate: "Nessun certificato", fee: "Nessun tesseramento" });
    expect(MEMBER_COLUMNS.map((c) => c.header)).toEqual([
      "Nome", "Cognome", "Codice fiscale", "Email", "Telefono", "Stato", "Stato certificato", "Stato quota",
    ]);
  });

  it("esporta i soci filtrati dalla ricerca e dallo stato", () => {
    expect(buildMembersExport(MEMBERS, CERTS, MEMBERSHIPS, { year: 2026, q: "mario" }).map((r) => r.lastName)).toEqual(["Rossi"]);
    expect(buildMembersExport(MEMBERS, CERTS, MEMBERSHIPS, { year: 2026, stato: "attivo" }).map((r) => r.lastName)).toEqual(["Rossi", "Verdi"]);
  });

  it("esporta i tesseramenti ordinati per stagione con gli importi in euro", () => {
    const sorted = sortMembershipsForList(MEMBERSHIPS);
    expect(sorted.map((m) => m.id)).toEqual(["t1", "t2", "t3"]);
    const rows = buildMembershipsExport(MEMBERSHIPS, MEMBERS);
    expect(rows.map((r) => r.seasonYear)).toEqual([2026, 2026, 2025]);
    expect(rows[0]).toMatchObject({
      member: "Mario Rossi", type: "Senior", federation: "FCI", cardNumber: "123",
      status: "Attiva", payment: "Pagato", fee: 50, method: "bonifico",
    });
    expect(rows[1]).toMatchObject({ member: "Anna Bianchi", payment: "Da pagare" });
    expect(rows[2].member).toBe("Luca Verdi");
    expect(MEMBERSHIP_COLUMNS.map((c) => c.header)).toContain("Pagamento");
  });

  it("esporta gli ordini con una riga per capo, dal più recente", () => {
    const orders = [
      { id: "o1", orderNumber: "PB-2026-1", submittedAt: "2026-03-02T10:00:00Z", status: "pronto_ritiro" },
      { id: "o2", orderNumber: "PB-2026-2", submittedAt: "2026-03-05T10:00:00Z", status: "ordinato" },
    ];
    expect(sortOrdersForList(orders).map((o) => o.id)).toEqual(["o2", "o1"]);
    const items = [
      { id: "i1", orderId: "o1", nameSnapshot: "Maglia estiva", variantLabel: "L · Blu", quantity: 2, unitPriceCents: 3500, lineTotalCents: 7000 },
      { id: "i2", orderId: "o2", nameSnapshot: "Pantaloncino", variantLabel: "M", quantity: 1, unitPriceCents: 4500, lineTotalCents: 4500 },
      { id: "i3", orderId: "o2", nameSnapshot: "Maglia estiva", variantLabel: "S · Rosso", quantity: 3, unitPriceCents: 3500, lineTotalCents: 10500 },
    ];
    const rows = buildOrdersExport(orders, items);
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.orderNumber)).toEqual(["PB-2026-2", "PB-2026-2", "PB-2026-1"]);
    expect(rows[0]).toMatchObject({ garment: "Pantaloncino", variant: "M", quantity: 1, unitPrice: 45, lineTotal: 45, status: "Ordinato" });
    expect(rows[1]).toMatchObject({ garment: "Maglia estiva", variant: "S · Rosso", quantity: 3, unitPrice: 35, lineTotal: 105 });
    expect(rows[2]).toMatchObject({ garment: "Maglia estiva", quantity: 2, unitPrice: 35, lineTotal: 70, status: "Pronto per il ritiro" });
    expect(ORDER_COLUMNS.map((c) => c.header)).toEqual(["Ordine", "Capo", "Variante", "Quantità", "Prezzo unitario", "Totale", "Stato"]);
  });

  it("esporta le iscrizioni all'evento: confermate, lista d'attesa, annullate", () => {
    const registrations = [
      { id: "r3", memberId: "m1", status: "annullata", paymentStatus: "pagato", registeredAt: "2026-04-03T10:00:00Z" },
      { id: "r2", memberId: "m2", status: "lista_attesa", paymentStatus: "da_pagare", registeredAt: "2026-04-02T10:00:00Z" },
      { id: "r1", memberId: "m3", status: "confermata", paymentStatus: "pagato", registeredAt: "2026-04-01T10:00:00Z", bibNumber: "12" },
      { id: "r4", memberId: "m2", status: "confermata", paymentStatus: "esente", registeredAt: "2026-04-01T09:00:00Z", notes: "Accompagnatore" },
    ];
    const groups = groupEventRegistrations(registrations);
    expect(groups.confirmed.map((r) => r.id)).toEqual(["r4", "r1"]);
    expect(groups.waitlist.map((r) => r.id)).toEqual(["r2"]);
    expect(groups.cancelled.map((r) => r.id)).toEqual(["r3"]);
    const rows = buildRegistrationsExport(registrations, MEMBERS);
    expect(rows.map((r) => r.status)).toEqual(["Confermata", "Confermata", "Lista d'attesa", "Annullata"]);
    expect(rows[1]).toMatchObject({ member: "Luca Verdi", bibNumber: "12", payment: "Pagato" });
    expect(rows[0]).toMatchObject({ member: "Anna Bianchi", notes: "Accompagnatore", payment: "Esente" });
    expect(rows[3]).toMatchObject({ status: "Annullata" });
    expect(REGISTRATION_COLUMNS.map((c) => c.header)).toContain("Pettorale");
  });

  it("scrive il CSV con separatore punto e virgola, virgola decimale e virgolette", () => {
    const csv = toCsv(MEMBERSHIP_COLUMNS, buildMembershipsExport(MEMBERSHIPS, MEMBERS));
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe("Socio;Email;Stagione;Tipo;Federazione;Tessera;Dal;Al;Quota;Stato;Pagamento;Pagato il;Metodo");
    expect(lines[1]).toContain("Mario Rossi;mario@example.it;2026;Senior;FCI;123;01/01/2026;31/12/2026;50,00;Attiva;Pagato");
    expect(csv.endsWith("\r\n")).toBe(true);

    const quoted = toCsv([{ header: "Note", key: "note" }], [{ note: 'Due "virgolette"; e punto e virgola' }]);
    expect(quoted).toBe('Note\r\n"Due ""virgolette""; e punto e virgola"\r\n');

    const ordersCsv = toCsv(ORDER_COLUMNS, [
      { orderNumber: "PB-2026-1", garment: "Maglia", variant: "L", quantity: 2, unitPrice: 35, lineTotal: 70, status: "Inviata" },
    ]);
    expect(ordersCsv.split("\r\n")[1]).toBe("PB-2026-1;Maglia;L;2;35,00;70,00;Inviata");
  });

  it("genera il foglio di calcolo XLSX con le stesse righe e importi numerici", async () => {
    const rows = buildMembershipsExport(MEMBERSHIPS, MEMBERS);
    const buffer = await buildXlsxBuffer("Tesseramenti", MEMBERSHIP_COLUMNS, rows);
    expect(buffer.length).toBeGreaterThan(1000);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const ws = wb.getWorksheet("Tesseramenti");
    expect(ws).toBeTruthy();
    expect(ws!.getRow(1).getCell(1).value).toBe("Socio");
    expect(ws!.getRow(2).getCell(1).value).toBe("Mario Rossi");
    expect(ws!.getRow(2).getCell(9).value).toBe(50);
    expect(ws!.getRow(2).getCell(9).numFmt).toBe("#,##0.00");
    expect(ws!.getRow(4).getCell(1).value).toBe("Luca Verdi");
  });

  it("costruisce i link di download e i nomi dei file", () => {
    expect(exportUrl("soci", "csv", { q: "rossi", stato: "attivo" })).toBe("/api/export/soci?formato=csv&q=rossi&stato=attivo");
    expect(exportUrl("tesseramenti", "xlsx")).toBe("/api/export/tesseramenti?formato=xlsx");
    expect(exportUrl("iscrizioni", "csv", { evento: "e1", vuoto: "" })).toBe("/api/export/iscrizioni?formato=csv&evento=e1");
    expect(exportFilename("soci", "csv", "", "2026-12-23")).toBe("soci-2026-12-23.csv");
    expect(exportFilename("ordini", "xlsx", "", "2026-12-23")).toBe("ordini-vestiario-2026-12-23.xlsx");
    expect(exportFilename("iscrizioni", "csv", "giro-colline", "2026-12-23")).toBe("iscrizioni-giro-colline-2026-12-23.csv");
  });
});

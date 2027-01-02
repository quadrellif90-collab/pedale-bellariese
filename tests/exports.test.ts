import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  ATTENDANCE_COLUMNS,
  EXPORT_LISTS,
  MEMBER_COLUMNS,
  MEMBERSHIP_COLUMNS,
  MIAASD_MEMBER_COLUMNS,
  ORDER_COLUMNS,
  PAYMENT_COLUMNS,
  REGISTRATION_COLUMNS,
  buildAttendanceExport,
  buildMemberCardExport,
  buildMembersExport,
  buildMembershipsExport,
  buildMiaasdMembersExport,
  buildOrdersExport,
  buildPaymentsExport,
  buildRegistrationsExport,
  exportFilename,
  exportUrl,
  filterMembersForList,
  filterPaymentsForList,
  groupEventRegistrations,
  paymentReasonLabel,
  sortMembershipsForList,
  sortOrdersForList,
  toCsv,
  toSectionedCsv,
} from "../src/lib/exports";
import { buildXlsxBuffer, buildXlsxWorkbook } from "../src/lib/xlsx-export";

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
    expect(ORDER_COLUMNS.map((c) => c.header)).toEqual(["Socio", "Ordine", "Campagna", "Articolo", "Tipo prodotto", "Variante", "Variazione", "Quantità", "Prezzo base", "Supplemento variazione", "Prezzo unitario", "Totale", "Stato", "Pagamento", "Versione", "Note"]);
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
    expect(lines[0]).toBe("Socio;Email;Stagione;Tipo;Federazione;Tessera;Dal;Al;Quota;Stato;Pagamento;Pagato il;Metodo;Rate;Saldo");
    expect(lines[1]).toContain("Mario Rossi;mario@example.it;2026;Senior;FCI;123;01/01/2026;31/12/2026;50,00;Attiva;Pagato");
    expect(csv.endsWith("\r\n")).toBe(true);

    const quoted = toCsv([{ header: "Note", key: "note" }], [{ note: 'Due "virgolette"; e punto e virgola' }]);
    expect(quoted).toBe('Note\r\n"Due ""virgolette""; e punto e virgola"\r\n');

    const ordersCsv = toCsv(ORDER_COLUMNS, [
      { orderNumber: "PB-2026-1", garment: "Maglia", variant: "L", quantity: 2, unitPrice: 35, lineTotal: 70, status: "Inviata" },
    ]);
    expect(ordersCsv.split("\r\n")[1]).toContain("PB-2026-1;;Maglia;;L;;2;");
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
    expect(ws!.getRow(2).getCell(9).numFmt).toBe("€ #,##0.00");
    expect(ws!.getRow(4).getCell(1).value).toBe("Luca Verdi");
  });

  it("costruisce i link di download e i nomi dei file", () => {
    expect(exportUrl("soci", "csv", { q: "rossi", stato: "attivo" })).toBe("/api/export/soci?formato=csv&q=rossi&stato=attivo");
    expect(exportUrl("tesseramenti", "xlsx")).toBe("/api/export/tesseramenti?formato=xlsx");
    expect(exportUrl("iscrizioni", "csv", { evento: "e1", vuoto: "" })).toBe("/api/export/iscrizioni?formato=csv&evento=e1");
    expect(exportUrl("pagamenti", "csv", { anno: "2026", tipo: "membership", metodo: "bonifico", q: "" })).toBe("/api/export/pagamenti?formato=csv&anno=2026&tipo=membership&metodo=bonifico");
    expect(exportUrl("socio", "xlsx", { id: "m1" })).toBe("/api/export/socio?formato=xlsx&id=m1");
    expect(exportFilename("soci", "csv", "", "2026-12-23")).toBe("soci-2026-12-23.csv");
    expect(exportFilename("ordini", "xlsx", "", "2026-12-23")).toBe("ordini-vestiario-2026-12-23.xlsx");
    expect(exportFilename("iscrizioni", "csv", "giro-colline", "2026-12-23")).toBe("iscrizioni-giro-colline-2026-12-23.csv");
    expect(exportFilename("pagamenti", "csv", "", "2026-12-23")).toBe("pagamenti-2026-12-23.csv");
    expect(exportFilename("socio", "xlsx", "rossi-mario", "2026-12-23")).toBe("scheda-socio-rossi-mario-2026-12-23.xlsx");
    expect(EXPORT_LISTS.pagamenti.permission).toBe("finance.manage");
    expect(EXPORT_LISTS.socio.permission).toBe("members.write");
  });
});

describe("export soci compatibile con MiaASD", () => {
  const MIAASD_MEMBERS = [
    {
      id: "m1", firstName: "Mario", lastName: "Rossi", fiscalCode: "RSSMRA85M01H294X", birthDate: "01/01/1985",
      email: "mario@example.it", phone: "3331234567", status: "attivo",
    },
    {
      id: "m2", firstName: "Anna", lastName: "Bianchi", fiscalCode: "BNCNNA12A41H294Y", birthDate: "2012-01-01",
      email: "anna@example.it", phone: "", status: "attivo",
      guardianName: "Paola Bianchi", guardianEmail: "paola@example.it", guardianFiscalCode: "BNCPLA80A41H294Z",
    },
    {
      id: "m3", firstName: "Luca", lastName: "Verdi", fiscalCode: "VRDLCU85M01H294Z", birth_date: "1985-03-02",
      email: "", phone: "", status: "sospeso",
    },
  ];
  const MIAASD_CERTS = [
    { id: "c1", memberId: "m1", expiresOn: "2020-01-01", reviewStatus: "approvato" },
    { id: "c2", memberId: "m1", expiresOn: "2099-12-31", reviewStatus: "approvato" },
    { id: "c3", memberId: "m2", expires_on: "2098-06-30", review_status: "approvato" },
  ];
  const MIAASD_MEMBERSHIPS = [
    { id: "t1", memberId: "m1", seasonYear: 2026, cardNumber: "PB-2026-001" },
    { id: "t2", memberId: "m1", seasonYear: 2025, cardNumber: "PB-2025-999" },
    { id: "t3", memberId: "m2", seasonYear: 2026, cardNumber: "" },
    { id: "t4", memberId: "m2", seasonYear: 2025, cardNumber: "PB-2025-002" },
    { id: "t5", memberId: "m3", seasonYear: 2024, cardNumber: "PB-2024-003" },
  ];

  it("usa le intestazioni esatte riconosciute dall'importatore generico di MiaASD", () => {
    expect(MIAASD_MEMBER_COLUMNS.map((c) => c.header)).toEqual([
      "first_name",
      "last_name",
      "fiscal_code",
      "birth_date",
      "email",
      "phone",
      "guardian_name",
      "guardian_email",
      "guardian_fiscal_code",
      "medical_cert_expiry",
      "federation_card_number",
    ]);
  });

  it("esporta una riga per socio con date ISO, tutore, certificato e tessera", () => {
    const rows = buildMiaasdMembersExport(MIAASD_MEMBERS, MIAASD_CERTS, MIAASD_MEMBERSHIPS, { year: 2026 });
    expect(rows.map((r) => r.last_name)).toEqual(["Bianchi", "Rossi", "Verdi"]);
    expect(rows[0]).toEqual({
      first_name: "Anna",
      last_name: "Bianchi",
      fiscal_code: "BNCNNA12A41H294Y",
      birth_date: "2012-01-01",
      email: "anna@example.it",
      phone: "",
      guardian_name: "Paola Bianchi",
      guardian_email: "paola@example.it",
      guardian_fiscal_code: "BNCPLA80A41H294Z",
      medical_cert_expiry: "2098-06-30",
      federation_card_number: "PB-2025-002",
    });
    expect(rows[1]).toEqual({
      first_name: "Mario",
      last_name: "Rossi",
      fiscal_code: "RSSMRA85M01H294X",
      birth_date: "1985-01-01",
      email: "mario@example.it",
      phone: "3331234567",
      guardian_name: "",
      guardian_email: "",
      guardian_fiscal_code: "",
      medical_cert_expiry: "2099-12-31",
      federation_card_number: "PB-2026-001",
    });
    expect(rows[2]).toMatchObject({
      first_name: "Luca",
      last_name: "Verdi",
      birth_date: "1985-03-02",
      guardian_name: "",
      medical_cert_expiry: "",
      federation_card_number: "PB-2024-003",
    });
  });

  it("usa il tutore principale dell'elenco guardians per l'export MiaASD e la scheda socio", () => {
    const member = {
      id: "mMinor",
      firstName: "Pietro",
      lastName: "Verdi",
      fiscalCode: "VRDPTR12A01H294X",
      birthDate: "2012-01-01",
      status: "attivo",
      guardians: [
        { id: "g1", name: "Giulia Verdi", relation: "Madre", email: "giulia@example.it", fiscalCode: "VRDGLU85M41H294X" },
        {
          id: "g2",
          name: "Marco Verdi",
          relation: "Padre",
          email: "marco@example.it",
          fiscalCode: "VRDMRC80A01H294Y",
          primary: true,
        },
      ],
    };
    const rows = buildMiaasdMembersExport([member], [], [], { year: 2026 });
    expect(rows[0]).toMatchObject({
      guardian_name: "Marco Verdi",
      guardian_email: "marco@example.it",
      guardian_fiscal_code: "VRDMRC80A01H294Y",
    });
    const sections = buildMemberCardExport({ member });
    const anagrafica = sections[0].rows;
    expect(anagrafica.find((r) => r.field === "Tutore")?.value).toBe("Marco Verdi");
    expect(anagrafica.find((r) => r.field === "Email tutore")?.value).toBe("marco@example.it");
    expect(anagrafica.find((r) => r.field === "Nucleo familiare")?.value).toBe(
      "Giulia Verdi (Madre), Marco Verdi (Padre)",
    );
  });

  it("applica gli stessi filtri e l'ordinamento della pagina Soci", () => {
    expect(buildMiaasdMembersExport(MIAASD_MEMBERS, MIAASD_CERTS, MIAASD_MEMBERSHIPS, { year: 2026, q: "mario" }).map((r) => r.last_name)).toEqual(["Rossi"]);
    expect(buildMiaasdMembersExport(MIAASD_MEMBERS, MIAASD_CERTS, MIAASD_MEMBERSHIPS, { year: 2026, stato: "attivo" }).map((r) => r.last_name)).toEqual(["Bianchi", "Rossi"]);
    expect(buildMiaasdMembersExport(MIAASD_MEMBERS, MIAASD_CERTS, MIAASD_MEMBERSHIPS, { year: 2026, q: "rossi", stato: "sospeso" })).toEqual([]);
    expect(buildMiaasdMembersExport([], MIAASD_CERTS, MIAASD_MEMBERSHIPS, { year: 2026 })).toEqual([]);
  });

  it("scrive il CSV con l'intestazione MiaASD e i valori separati da punto e virgola", () => {
    const rows = buildMiaasdMembersExport(MIAASD_MEMBERS, MIAASD_CERTS, MIAASD_MEMBERSHIPS, { year: 2026, q: "anna" });
    const csv = toCsv(MIAASD_MEMBER_COLUMNS, rows).split("\r\n");
    expect(csv[0]).toBe("first_name;last_name;fiscal_code;birth_date;email;phone;guardian_name;guardian_email;guardian_fiscal_code;medical_cert_expiry;federation_card_number");
    expect(csv[1]).toBe("Anna;Bianchi;BNCNNA12A41H294Y;2012-01-01;anna@example.it;;Paola Bianchi;paola@example.it;BNCPLA80A41H294Z;2098-06-30;PB-2025-002");
  });

  it("registra l'elenco con permesso soci, link con filtri e nome file dedicato", () => {
    expect(EXPORT_LISTS.miaasd.permission).toBe("members.write");
    expect(exportUrl("miaasd", "csv", { q: "rossi", stato: "attivo" })).toBe("/api/export/miaasd?formato=csv&q=rossi&stato=attivo");
    expect(exportFilename("miaasd", "csv", "", "2026-12-23")).toBe("soci-miaasd-2026-12-23.csv");
  });
});

const PAYMENTS = [
  { id: "p1", memberId: "m1", targetType: "membership", targetId: "t1", amountCents: 5000, method: "bonifico", paidOn: "2026-01-15", receiptNo: "R-001", reference: "CRO123" },
  { id: "p2", memberId: "m2", targetType: "clothing_order", targetId: "o1", amountCents: 7000, method: "contanti", paidOn: "2026-03-02" },
  { id: "p3", memberId: "m3", targetType: "event_registration", targetId: "r1", amountCents: 1500, method: "pos", paidOn: "2025-12-20", receiptNo: "R-003" },
  { id: "p4", memberId: "mancante", targetType: "membership", amountCents: 1000, method: "altro", paidOn: "2026-02-01" },
];

describe("export pagamenti e scheda socio", () => {
  it("etichetta la causale dei pagamenti", () => {
    expect(paymentReasonLabel(PAYMENTS[0])).toBe("Quota tesseramento");
    expect(paymentReasonLabel(PAYMENTS[1])).toBe("Ordine vestiario");
    expect(paymentReasonLabel(PAYMENTS[2])).toBe("Iscrizione evento");
    expect(paymentReasonLabel({ targetType: "membership", reason: "Quota 2026" })).toBe("Quota 2026");
    expect(paymentReasonLabel({})).toBe("Pagamento");
  });

  it("filtra e ordina i pagamenti come la pagina", () => {
    expect(filterPaymentsForList(PAYMENTS, MEMBERS).map((p) => p.id)).toEqual(["p2", "p4", "p1", "p3"]);
    expect(filterPaymentsForList(PAYMENTS, MEMBERS, { anno: "2026" }).map((p) => p.id)).toEqual(["p2", "p4", "p1"]);
    expect(filterPaymentsForList(PAYMENTS, MEMBERS, { anno: "2025" }).map((p) => p.id)).toEqual(["p3"]);
    expect(filterPaymentsForList(PAYMENTS, MEMBERS, { tipo: "membership" }).map((p) => p.id)).toEqual(["p4", "p1"]);
    expect(filterPaymentsForList(PAYMENTS, MEMBERS, { metodo: "CONTANTI" }).map((p) => p.id)).toEqual(["p2"]);
    expect(filterPaymentsForList(PAYMENTS, MEMBERS, { q: "rossi" }).map((p) => p.id)).toEqual(["p1"]);
    expect(filterPaymentsForList(PAYMENTS, MEMBERS, { q: "r-003" }).map((p) => p.id)).toEqual(["p3"]);
    expect(filterPaymentsForList(PAYMENTS, MEMBERS, { q: "cro123" }).map((p) => p.id)).toEqual(["p1"]);
    expect(filterPaymentsForList(PAYMENTS, MEMBERS, { anno: "2026", tipo: "membership", metodo: "bonifico" }).map((p) => p.id)).toEqual(["p1"]);
  });

  it("esporta i pagamenti con data, socio, causale, importo, metodo e ricevuta", () => {
    expect(PAYMENT_COLUMNS.map((c) => c.header)).toEqual(["Data", "Socio", "Causale", "Importo", "Metodo", "Numero ricevuta"]);
    const rows = buildPaymentsExport(PAYMENTS, MEMBERS);
    expect(rows.map((r) => r.member)).toEqual(["Anna Bianchi", "Socio non trovato", "Mario Rossi", "Luca Verdi"]);
    expect(rows[2]).toMatchObject({
      paidOn: "15/01/2026",
      member: "Mario Rossi",
      reason: "Quota tesseramento",
      amount: 50,
      method: "bonifico",
      receiptNo: "R-001",
    });
    expect(rows[0]).toMatchObject({ paidOn: "02/03/2026", reason: "Ordine vestiario", amount: 70, receiptNo: "" });
    expect(buildPaymentsExport(PAYMENTS, MEMBERS, { anno: "2025" }).map((r) => r.member)).toEqual(["Luca Verdi"]);
  });

  it("scrive più sezioni CSV con titolo, intestazioni e righe", () => {
    const csv = toSectionedCsv([
      { title: "Anagrafica", columns: [{ header: "Campo", key: "field" }, { header: "Valore", key: "value" }], rows: [{ field: "Nome", value: "Mario" }] },
      { title: "Quote", columns: PAYMENT_COLUMNS, rows: buildPaymentsExport(PAYMENTS, MEMBERS, { q: "mario" }) },
    ]);
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe("Anagrafica");
    expect(lines[1]).toBe("Campo;Valore");
    expect(lines[2]).toBe("Nome;Mario");
    expect(lines[3]).toBe("");
    expect(lines[4]).toBe("Quote");
    expect(lines[5]).toBe("Data;Socio;Causale;Importo;Metodo;Numero ricevuta");
    expect(lines[6]).toContain("15/01/2026;Mario Rossi;Quota tesseramento;50,00;bonifico;R-001");
  });

  it("compone la scheda socio con anagrafica, certificati, tesseramenti, quote e ordini", () => {
    const orders = [
      { id: "o1", orderNumber: "PB-2026-1", submittedAt: "2026-03-02T10:00:00Z", status: "pronto_ritiro" },
    ];
    const items = [
      { id: "i1", orderId: "o1", nameSnapshot: "Maglia estiva", variantLabel: "L · Blu", quantity: 2, unitPriceCents: 3500, lineTotalCents: 7000 },
    ];
    const certificates = [
      { id: "c1", memberId: "m1", certType: "agonistico", issuedOn: "2025-01-10", expiresOn: "2099-12-31", reviewStatus: "approvato", uploadedAt: "2025-01-12" },
    ];
    const sections = buildMemberCardExport({
      member: { ...MEMBERS[0], birthDate: "1985-01-01", joinedOn: "2020-02-01", phone: "3331234567" },
      certificates,
      memberships: MEMBERSHIPS.filter((ms) => ms.memberId === "m1"),
      payments: PAYMENTS.filter((p) => p.memberId === "m1"),
      orders,
      orderItems: items,
    });
    expect(sections.map((s) => s.title)).toEqual(["Anagrafica", "Certificati", "Tesseramenti", "Quote", "Ordini"]);
    const anagrafica = sections[0].rows;
    expect(anagrafica.find((r) => r.field === "Nome")?.value).toBe("Mario");
    expect(anagrafica.find((r) => r.field === "Data di nascita")?.value).toBe("01/01/1985");
    expect(anagrafica.find((r) => r.field === "Iscritto dal")?.value).toBe("01/02/2020");
    expect(sections[1].rows).toHaveLength(1);
    expect(sections[1].rows[0]).toMatchObject({ type: "agonistico", status: "Valido", expiresOn: "31/12/2099" });
    expect(sections[2].rows).toHaveLength(1);
    expect(sections[2].rows[0]).toMatchObject({ member: "Mario Rossi", seasonYear: 2026, payment: "Pagato" });
    expect(sections[3].rows).toHaveLength(1);
    expect(sections[3].rows[0]).toMatchObject({ member: "Mario Rossi", amount: 50, receiptNo: "R-001" });
    expect(sections[4].rows).toHaveLength(1);
    expect(sections[4].rows[0]).toMatchObject({ orderNumber: "PB-2026-1", garment: "Maglia estiva", quantity: 2, lineTotal: 70 });
  });

  it("genera un XLSX con un foglio per sezione della scheda socio", async () => {
    const sections = buildMemberCardExport({
      member: { ...MEMBERS[0], birthDate: "1985-01-01" },
      certificates: [{ id: "c1", memberId: "m1", certType: "agonistico", expiresOn: "2099-12-31", reviewStatus: "approvato" }],
      memberships: MEMBERSHIPS.filter((ms) => ms.memberId === "m1"),
      payments: PAYMENTS.filter((p) => p.memberId === "m1"),
      orders: [{ id: "o1", orderNumber: "PB-2026-1", submittedAt: "2026-03-02T10:00:00Z", status: "pronto_ritiro" }],
      orderItems: [{ id: "i1", orderId: "o1", nameSnapshot: "Maglia estiva", quantity: 1, unitPriceCents: 3500, lineTotalCents: 3500 }],
    });
    const buffer = await buildXlsxWorkbook(
      sections.map((section) => ({ name: section.title, columns: section.columns, rows: section.rows })),
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    expect(wb.worksheets.map((ws) => ws.name)).toEqual(["Anagrafica", "Certificati", "Tesseramenti", "Quote", "Ordini"]);
    expect(wb.getWorksheet("Anagrafica")!.getRow(2).getCell(1).value).toBe("Codice socio");
    expect(wb.getWorksheet("Quote")!.getRow(2).getCell(4).value).toBe(50);
    expect(wb.getWorksheet("Quote")!.getRow(2).getCell(4).numFmt).toBe("€ #,##0.00");
    expect(wb.getWorksheet("Ordini")!.getRow(2).getCell(4).value).toBe("Maglia estiva");
  });
});

describe("export presenze agli eventi", () => {
  const ATTENDANCE_REGISTRATIONS = [
    { id: "r4", eventId: "e1", memberId: "m3", status: "lista_attesa", registeredAt: "2026-06-02T09:00:00Z" },
    { id: "r2", eventId: "e1", memberId: "m2", status: "confermata", registeredAt: "2026-06-01T10:00:00Z", checkedInAt: "2026-06-15T09:05:00Z", addedManually: true },
    { id: "r1", eventId: "e1", memberId: "m1", status: "confermata", registeredAt: "2026-06-01T09:00:00Z", checkedInAt: "2026-06-15T08:30:00Z" },
    { id: "r5", eventId: "e1", memberId: "mancante", status: "confermata", registeredAt: "2026-06-03T09:00:00Z" },
    { id: "r3", eventId: "e1", memberId: "m1", status: "annullata", registeredAt: "2026-06-01T11:00:00Z" },
  ];

  it("esporta socio, email, stato, ora di check-in e aggiunto a mano", () => {
    expect(ATTENDANCE_COLUMNS.map((c) => c.header)).toEqual([
      "Socio",
      "Email",
      "Stato iscrizione",
      "Ora check-in",
      "Aggiunto a mano",
    ]);
    const rows = buildAttendanceExport(ATTENDANCE_REGISTRATIONS, MEMBERS);
    expect(rows).toEqual([
      { member: "Mario Rossi", email: "mario@example.it", status: "Confermata", checkinTime: "10:30", addedManually: "No" },
      { member: "Anna Bianchi", email: "anna@example.it", status: "Confermata", checkinTime: "11:05", addedManually: "Sì" },
      { member: "Socio non trovato", email: "", status: "Confermata", checkinTime: "", addedManually: "No" },
      { member: "Luca Verdi", email: "", status: "Lista d'attesa", checkinTime: "", addedManually: "No" },
      { member: "Mario Rossi", email: "mario@example.it", status: "Annullata", checkinTime: "", addedManually: "No" },
    ]);
    const csv = toCsv(ATTENDANCE_COLUMNS, rows).split("\r\n");
    expect(csv[0]).toBe("Socio;Email;Stato iscrizione;Ora check-in;Aggiunto a mano");
    expect(csv[1]).toBe("Mario Rossi;mario@example.it;Confermata;10:30;No");
    expect(csv[2]).toBe("Anna Bianchi;anna@example.it;Confermata;11:05;Sì");
  });

  it("registra l'elenco presenze con permesso eventi e filtro per evento", () => {
    expect(EXPORT_LISTS.presenze.permission).toBe("events.manage");
    expect(exportUrl("presenze", "csv", { evento: "e1" })).toBe("/api/export/presenze?formato=csv&evento=e1");
    expect(exportFilename("presenze", "xlsx", "giro-colline", "2026-12-24")).toBe("presenze-giro-colline-2026-12-24.xlsx");
  });
});

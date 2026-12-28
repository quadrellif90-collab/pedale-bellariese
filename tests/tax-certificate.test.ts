import { describe, expect, it } from "vitest";
import {
  CERTIFICATE_730_COLUMNS,
  buildTaxCertificate,
  buildTaxCertificateExportRows,
  isMinorForYear,
  isTraceablePaymentMethod,
  taxCertificateMethodLabel,
} from "../src/lib/tax-certificate";

const YEAR = "2026";

const MEMBERS = [
  { id: "m1", firstName: "Anna", lastName: "Bianchi", fiscalCode: "BNCNNA90A01H294Y", birthDate: "1990-01-01" },
  {
    id: "m2",
    firstName: "Luca",
    lastName: "Verdi",
    fiscalCode: "VRDLCU14M01H294Z",
    birthDate: "2014-05-10",
    guardianName: "Giulia Verdi",
    guardianFiscalCode: "VRDGLU85M41H294X",
  },
  { id: "m3", firstName: "Mario", lastName: "Rossi", fiscalCode: "RSSMRA08H01H294X", birthDate: "2008-06-01", guardianName: "Paolo Rossi", guardianFiscalCode: "RSSPLO75M01H294Y" },
];

const PAYMENTS = [
  { id: "p1", memberId: "m1", paidOn: "2026-03-01", method: "bonifico", amountCents: 5000, receiptNo: "PB-2026-0001", reason: "Quota 2026 – rata 1" },
  { id: "p2", memberId: "m1", targetType: "membership", paidOn: "2026-04-01", method: "pos", amountCents: 3000, receiptNo: "PB-2026-0002" },
  { id: "p3", memberId: "m2", paidOn: "2026-05-01", method: "carta", amountCents: 4000, receiptNo: "PB-2026-0003", reason: "Quota 2026 – rata 1" },
  { id: "p4", memberId: "m2", paidOn: "2026-02-01", method: "assegno", amountCents: 2500, receiptNo: "PB-2026-0004" },
  { id: "p5", memberId: "m1", paidOn: "2026-06-01", method: "contanti", amountCents: 7000, receiptNo: "PB-2026-0005" },
  { id: "p6", memberId: "m1", paidOn: "2026-06-02", method: "altro", amountCents: 1000, receiptNo: "PB-2026-0006" },
  { id: "p7", memberId: "m1", paidOn: "2025-12-31", method: "bonifico", amountCents: 9000, receiptNo: "PB-2025-0099" },
  { id: "p8", memberId: "m1", paidOn: "2026-07-01", method: "bonifico", amountCents: 0, receiptNo: "PB-2026-0007" },
];

describe("certificazione annuale delle quote per il 730", () => {
  it("riconosce i metodi tracciabili ed esclude i contanti", () => {
    for (const method of ["bonifico", "POS", "Carta", "assegno"]) {
      expect(isTraceablePaymentMethod(method)).toBe(true);
    }
    for (const method of ["contanti", "altro", "", null]) {
      expect(isTraceablePaymentMethod(method)).toBe(false);
    }
    expect(taxCertificateMethodLabel("bonifico")).toBe("Bonifico");
    expect(taxCertificateMethodLabel("pos")).toBe("POS");
    expect(taxCertificateMethodLabel("carta")).toBe("Carta");
    expect(taxCertificateMethodLabel("assegno")).toBe("Assegno");
    expect(taxCertificateMethodLabel("")).toBe("—");
  });

  it("considera minorenne chi non ha ancora 18 anni al 31 dicembre dell'anno", () => {
    expect(isMinorForYear({ birthDate: "2014-05-10" }, YEAR)).toBe(true);
    expect(isMinorForYear({ birthDate: "2009-01-01" }, YEAR)).toBe(true);
    expect(isMinorForYear({ birthDate: "2008-06-01" }, YEAR)).toBe(false);
    expect(isMinorForYear({ birthDate: "" }, YEAR)).toBe(false);
    expect(isMinorForYear({ birth_date: "2010-12-31" }, YEAR)).toBe(true);
  });

  it("raggruppa per socio i soli pagamenti tracciati dell'anno, con totali e tutore per i minorenni", () => {
    const certificate = buildTaxCertificate({ payments: PAYMENTS, members: MEMBERS, year: YEAR, clubName: "Club Test", today: "2026-12-26" });
    expect(certificate.year).toBe(YEAR);
    expect(certificate.clubName).toBe("Club Test");
    expect(certificate.members.map((member) => member.memberName)).toEqual(["Anna Bianchi", "Luca Verdi"]);
    expect(certificate.paymentCount).toBe(4);
    expect(certificate.totalCents).toBe(14500);
    expect(certificate.totalLabel).toContain("145,00");

    const anna = certificate.members[0];
    expect(anna.isMinor).toBe(false);
    expect(anna.fiscalCode).toBe("BNCNNA90A01H294Y");
    expect(anna.payments.map((row) => row.paymentId)).toEqual(["p1", "p2"]);
    expect(anna.payments.map((row) => row.methodLabel)).toEqual(["Bonifico", "POS"]);
    expect(anna.payments[0].reason).toBe("Quota 2026 – rata 1");
    expect(anna.payments[1].reason).toBe("Quota tesseramento");
    expect(anna.totalCents).toBe(8000);

    const luca = certificate.members[1];
    expect(luca.isMinor).toBe(true);
    expect(luca.guardianName).toBe("Giulia Verdi");
    expect(luca.guardianFiscalCode).toBe("VRDGLU85M41H294X");
    expect(luca.payments.map((row) => row.paymentId)).toEqual(["p4", "p3"]);
    expect(luca.payments.map((row) => row.dateLabel)).toEqual(["01/02/2026", "01/05/2026"]);
    expect(luca.totalCents).toBe(6500);
  });

  it("esclude chi ha solo pagamenti non tracciati o di altri anni e gestisce anni non validi", () => {
    const certificate = buildTaxCertificate({ payments: PAYMENTS, members: MEMBERS, year: "2025", today: "2026-12-26" });
    expect(certificate.members.map((member) => member.memberName)).toEqual(["Anna Bianchi"]);
    expect(certificate.members[0].payments.map((row) => row.paymentId)).toEqual(["p7"]);
    expect(certificate.members[0].totalCents).toBe(9000);

    const empty = buildTaxCertificate({ payments: [], members: MEMBERS, year: "2024" });
    expect(empty.members).toEqual([]);
    expect(empty.totalCents).toBe(0);
    expect(empty.totalLabel).toContain("0,00");

    const fallback = buildTaxCertificate({ payments: PAYMENTS, members: MEMBERS, year: "26", today: "2026-12-26" });
    expect(fallback.year).toBe("2026");
  });

  it("usa il tutore principale dell'elenco guardians nella certificazione", () => {
    const member = {
      id: "m9",
      firstName: "Pietro",
      lastName: "Verdi",
      fiscalCode: "VRDPTR12A01H294X",
      birthDate: "2012-01-01",
      guardians: [
        { id: "g1", name: "Giulia Verdi", fiscalCode: "VRDGLU85M41H294X" },
        { id: "g2", name: "Marco Verdi", fiscalCode: "VRDMRC80A01H294Y", primary: true },
      ],
    };
    const certificate = buildTaxCertificate({
      payments: [
        {
          id: "p9",
          memberId: "m9",
          paidOn: "2026-03-01",
          method: "bonifico",
          amountCents: 2500,
          receiptNo: "PB-2026-0009",
        },
      ],
      members: [member],
      year: YEAR,
      today: "2026-12-26",
    });
    expect(certificate.members[0]).toMatchObject({
      memberName: "Pietro Verdi",
      isMinor: true,
      guardianName: "Marco Verdi",
      guardianFiscalCode: "VRDMRC80A01H294Y",
    });
  });

  it("esporta una riga per pagamento con i dati del tutore solo per i minorenni", () => {
    const certificate = buildTaxCertificate({ payments: PAYMENTS, members: MEMBERS, year: YEAR, today: "2026-12-26" });
    const rows = buildTaxCertificateExportRows(certificate);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({
      member: "Anna Bianchi",
      fiscalCode: "BNCNNA90A01H294Y",
      guardianName: "",
      guardianFiscalCode: "",
      date: "01/03/2026",
      receiptNo: "PB-2026-0001",
      reason: "Quota 2026 – rata 1",
      amount: 50,
      method: "Bonifico",
    });
    expect(rows[2]).toMatchObject({ member: "Luca Verdi", guardianName: "Giulia Verdi", guardianFiscalCode: "VRDGLU85M41H294X", amount: 25 });
    expect(CERTIFICATE_730_COLUMNS.map((column) => column.header)).toEqual([
      "Socio", "Codice fiscale", "Tutore", "Codice fiscale tutore", "Data", "Ricevuta", "Causale", "Importo", "Metodo",
    ]);
  });
});

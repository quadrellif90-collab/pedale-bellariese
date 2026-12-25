import { describe, expect, it } from "vitest";
import { buildPaymentReceipt, paymentBelongsToMember, paymentMethodLabel } from "../src/lib/payment-receipt";

const MEMBER = { id: "m1", firstName: "Mario", lastName: "Rossi", fiscalCode: "RSSMRA90A01A944X" };
const PAYMENT = {
  id: "p1",
  memberId: "m1",
  targetType: "membership",
  targetId: "ms1",
  amountCents: 2500,
  method: "bonifico",
  paidOn: "2026-03-15",
  reference: "CRO 12345",
  receiptNo: "0042",
};

function rowValue(receipt: ReturnType<typeof buildPaymentReceipt>, label: string): string {
  const row = receipt.rows.find((item) => item.label === label);
  if (!row) throw new Error(`riga ${label} mancante`);
  return row.value;
}

describe("ricevuta di pagamento", () => {
  it("compone intestazione, righe, firma e nota per un pagamento completo", () => {
    const receipt = buildPaymentReceipt({ payment: PAYMENT, member: MEMBER, clubName: "Pedale Bellariese" });
    expect(receipt.paymentId).toBe("p1");
    expect(receipt.clubName).toBe("Pedale Bellariese");
    expect(receipt.receiptNumber).toBe("0042");
    expect(receipt.dateLabel).toBe("15/03/2026");
    expect(receipt.rows.map((row) => row.label)).toEqual([
      "Socio",
      "Codice fiscale",
      "Causale",
      "Importo",
      "Metodo",
      "Riferimento",
    ]);
    expect(rowValue(receipt, "Socio")).toBe("Mario Rossi");
    expect(rowValue(receipt, "Codice fiscale")).toBe("RSSMRA90A01A944X");
    expect(rowValue(receipt, "Causale")).toBe("Quota tesseramento");
    expect(rowValue(receipt, "Importo")).toContain("25,00");
    expect(rowValue(receipt, "Importo")).toContain("€");
    expect(rowValue(receipt, "Metodo")).toBe("Bonifico");
    expect(rowValue(receipt, "Riferimento")).toBe("CRO 12345");
    expect(receipt.signatureLabel).toBe("Firma di chi incassa");
    expect(receipt.documentNote).toBe("Documento non fiscale");
  });

  it("usa il nome predefinito e segna i dati mancanti con un trattino", () => {
    const receipt = buildPaymentReceipt({
      payment: { id: "p2", targetType: "clothing_order", amountCents: 1550, method: "pos" },
      member: null,
    });
    expect(receipt.clubName).toBe("Pedale Bellariese");
    expect(receipt.memberName).toBe("Socio non trovato");
    expect(receipt.fiscalCode).toBe("—");
    expect(receipt.receiptNumber).toBe("—");
    expect(receipt.dateLabel).toBe("—");
    expect(receipt.reference).toBe("—");
    expect(receipt.reason).toBe("Ordine vestiario");
    expect(receipt.amountLabel).toContain("15,50");
    expect(receipt.methodLabel).toBe("POS");
    expect(rowValue(receipt, "Socio")).toBe("Socio non trovato");
  });

  it("legge i campi legacy in grafia snake_case e le causali esplicite", () => {
    const receipt = buildPaymentReceipt({
      payment: {
        id: "p3",
        target_type: "event_registration",
        causale: "Iscrizione Gran Fondo",
        amountCents: 3000,
        method: "contanti",
        paidOn: "2026-06-01",
        receiptNo: "007",
      },
      member: { id: "m2", first_name: "Luca", last_name: "Bianchi", fiscalCode: "BNCLCU85B02A944Z" },
      clubName: "Club Test",
    });
    expect(receipt.clubName).toBe("Club Test");
    expect(receipt.reason).toBe("Iscrizione Gran Fondo");
    expect(receipt.methodLabel).toBe("Contanti");
    expect(rowValue(receipt, "Socio")).toBe("Luca Bianchi");
    expect(receipt.fiscalCode).toBe("BNCLCU85B02A944Z");
  });
});

describe("metodo di pagamento della ricevuta", () => {
  it("traduce i metodi noti e lascia leggibile l'altro", () => {
    expect(paymentMethodLabel("bonifico")).toBe("Bonifico");
    expect(paymentMethodLabel("CONTANTI")).toBe("Contanti");
    expect(paymentMethodLabel("pos")).toBe("POS");
    expect(paymentMethodLabel("altro")).toBe("Altro");
    expect(paymentMethodLabel("assegno")).toBe("assegno");
    expect(paymentMethodLabel("")).toBe("—");
    expect(paymentMethodLabel(null)).toBe("—");
  });
});

describe("appartenenza della ricevuta al socio", () => {
  it("riconosce il pagamento del socio collegato all'account", () => {
    expect(paymentBelongsToMember({ memberId: "m1" }, "m1")).toBe(true);
    expect(paymentBelongsToMember({ memberId: " m1 " }, "m1")).toBe(true);
    expect(paymentBelongsToMember({ member_id: "m1" }, "m1")).toBe(true);
  });

  it("rifiuta pagamenti di altri soci o senza socio", () => {
    expect(paymentBelongsToMember({ memberId: "m2" }, "m1")).toBe(false);
    expect(paymentBelongsToMember({ member_id: "m2" }, "m1")).toBe(false);
    expect(paymentBelongsToMember({ memberId: "" }, "m1")).toBe(false);
    expect(paymentBelongsToMember({}, "m1")).toBe(false);
    expect(paymentBelongsToMember(null, "m1")).toBe(false);
    expect(paymentBelongsToMember({ memberId: "m1" }, "")).toBe(false);
    expect(paymentBelongsToMember({ memberId: "m1" }, null)).toBe(false);
  });
});

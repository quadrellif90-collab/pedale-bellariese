import { describe, expect, it } from "vitest";
import { buildWelcomeLetter } from "../src/lib/welcome-letter";

const MEMBER = {
  id: "m1",
  firstName: "Mario",
  lastName: "Rossi",
  address: "Via Roma 1",
  postalCode: "47814",
  city: "Bellaria-Igea Marina",
  province: "rn",
  country: "Italia",
  joinedOn: "2026-03-15",
};

const SETTINGS = {
  club_name: "Pedale Bellariese",
  city: "Bellaria-Igea Marina (RN)",
  address: "Via del Mare 10",
  email: "info@pedalebellariese.it",
  phone: "+39 333 1234567",
  iban: "IT60 X054 2811 1010 0000 0123 456",
  iban_holder: "ASD Pedale Bellariese",
  payment_instructions: "Bonifico con causale: nome, cognome e quota associativa.",
  membership_note: "Quota associativa annuale",
};

describe("lettera di benvenuto del socio", () => {
  it("compone intestazione, destinatario, testo, istruzioni, pagamenti e firma", () => {
    const letter = buildWelcomeLetter({ member: MEMBER, settings: SETTINGS, today: "2026-12-25" });
    expect(letter.clubName).toBe("Pedale Bellariese");
    expect(letter.clubKicker).toBe("Lettera di benvenuto");
    expect(letter.clubSede).toBe("Via del Mare 10 · Bellaria-Igea Marina (RN)");
    expect(letter.clubEmail).toBe("info@pedalebellariese.it");
    expect(letter.clubPhone).toBe("+39 333 1234567");
    expect(letter.clubContactLines).toEqual([
      "Via del Mare 10 · Bellaria-Igea Marina (RN)",
      "info@pedalebellariese.it",
      "+39 333 1234567",
    ]);
    expect(letter.dateLabel).toBe("25/12/2026");
    expect(letter.placeLabel).toBe("Bellaria-Igea Marina (RN)");
    expect(letter.datePlaceLabel).toBe("Bellaria-Igea Marina (RN), 25/12/2026");
    expect(letter.recipientName).toBe("Mario Rossi");
    expect(letter.recipientLines).toEqual(["Via Roma 1", "47814 Bellaria-Igea Marina (RN)"]);
    expect(letter.salutation).toBe("Ciao Mario,");
    expect(letter.bodyParagraphs.join(" ")).toContain("Pedale Bellariese");
    expect(letter.memberRows).toEqual([
      { label: "Codice socio", value: "m1" },
      { label: "Socio dal", value: "15/03/2026" },
    ]);
    expect(letter.instructions.map((step) => step.title)).toEqual([
      "Completa la tua scheda",
      "Carica il certificato medico",
    ]);
    expect(letter.instructions[0].text).toContain("info@pedalebellariese.it");
    expect(letter.instructions[1].text).toContain("certificato medico");
    expect(letter.paymentRows).toEqual([
      { label: "IBAN", value: "IT60 X054 2811 1010 0000 0123 456" },
      { label: "Intestatario", value: "ASD Pedale Bellariese" },
    ]);
    expect(letter.paymentNote).toContain("Bonifico con causale");
    expect(letter.membershipNote).toBe("Quota associativa annuale");
    expect(letter.hasPaymentInfo).toBe(true);
    expect(letter.signatureLabel).toBe("Il consiglio direttivo");
    expect(letter.signatureClub).toBe("Pedale Bellariese");
  });

  it("lascia fuori indirizzo, dati socio e pagamenti quando mancano", () => {
    const letter = buildWelcomeLetter({
      member: { firstName: "Luca", lastName: "Bianchi" },
      settings: {},
      today: "2026-12-25",
    });
    expect(letter.clubName).toBe("Pedale Bellariese");
    expect(letter.recipientName).toBe("Luca Bianchi");
    expect(letter.recipientLines).toEqual([]);
    expect(letter.salutation).toBe("Ciao Luca,");
    expect(letter.datePlaceLabel).toBe("25/12/2026");
    expect(letter.clubSede).toBe("");
    expect(letter.clubContactLines).toEqual([]);
    expect(letter.memberRows).toEqual([]);
    expect(letter.paymentRows).toEqual([]);
    expect(letter.paymentNote).toBe("");
    expect(letter.hasPaymentInfo).toBe(false);
    expect(letter.signatureClub).toBe("Pedale Bellariese");
    expect(letter.instructions[0].text).not.toContain("undefined");
    expect(letter.instructions[0].text).toContain("segreteria");
  });

  it("legge i campi legacy in grafia snake_case e include la nazione estera", () => {
    const letter = buildWelcomeLetter({
      member: {
        id: "m2",
        first_name: "Ada",
        last_name: "Verdi",
        address: "Rue du Vélo 3",
        postal_code: "1201",
        city: "Ginevra",
        province: "ge",
        country: "Svizzera",
        joined_on: "2026-01-10",
      },
      settings: { iban: "CH93 0076 2011 6238 5295 7", club_name: "Club Test" },
      today: "2026-12-25",
    });
    expect(letter.recipientName).toBe("Ada Verdi");
    expect(letter.recipientLines).toEqual(["Rue du Vélo 3", "1201 Ginevra (GE)", "Svizzera"]);
    expect(letter.memberRows).toEqual([
      { label: "Codice socio", value: "m2" },
      { label: "Socio dal", value: "10/01/2026" },
    ]);
    expect(letter.paymentRows).toEqual([{ label: "IBAN", value: "CH93 0076 2011 6238 5295 7" }]);
    expect(letter.hasPaymentInfo).toBe(true);
    expect(letter.signatureClub).toBe("Club Test");
  });

  it("usa riserve leggibili senza socio e con impostazioni parziali", () => {
    const letter = buildWelcomeLetter({ member: {}, settings: { name: "ignorato" } as any, today: "2026-12-25" });
    expect(letter.recipientName).toBe("Socio");
    expect(letter.salutation).toBe("Ciao socio,");
    expect(letter.clubName).toBe("Pedale Bellariese");
    expect(letter.datePlaceLabel).toBe("25/12/2026");
    expect(letter.recipientLines).toEqual([]);
    expect(letter.paymentRows).toEqual([]);
    expect(letter.hasPaymentInfo).toBe(false);
    expect(letter.bodyParagraphs.join(" ")).not.toContain("undefined");
  });

  it("mostra solo le istruzioni per i pagamenti quando l'IBAN non c'è", () => {
    const letter = buildWelcomeLetter({
      member: MEMBER,
      settings: { payment_instructions: "Pagamento in contanti in sede." },
      today: "2026-12-25",
    });
    expect(letter.paymentRows).toEqual([]);
    expect(letter.paymentNote).toBe("Pagamento in contanti in sede.");
    expect(letter.hasPaymentInfo).toBe(true);
  });
});

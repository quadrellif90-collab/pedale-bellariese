import { describe, expect, it } from "vitest";
import { memberGuardianRecipients, memberRecipients } from "../src/lib/notifications";

const MINOR = {
  id: "m1",
  firstName: "Pietro",
  lastName: "Verdi",
  email: "pietro@example.it",
  birthDate: "2012-01-01",
  guardians: [
    { id: "g1", name: "Giulia Verdi", email: "giulia@example.it", primary: false },
    { id: "g2", name: "Marco Verdi", email: "marco@example.it", primary: true },
  ],
};

const TODAY = "2026-06-01";

describe("destinatari tutori dei soci minorenni", () => {
  it("crea destinatari guardian solo email per i minorenni con email valida", () => {
    expect(memberGuardianRecipients(MINOR, TODAY)).toEqual([
      { type: "guardian", id: "m1:g1", name: "Giulia Verdi", email: "giulia@example.it" },
      { type: "guardian", id: "m1:g2", name: "Marco Verdi", email: "marco@example.it" },
    ]);
  });

  it("non crea destinatari tutori per i maggiorenni", () => {
    expect(memberGuardianRecipients({ ...MINOR, birthDate: "1990-01-01" }, TODAY)).toEqual([]);
  });

  it("unisce socio e tutori deduplicando per email e mantenendo il socio per primo", () => {
    const list = memberRecipients(
      {
        ...MINOR,
        guardians: [
          { id: "g1", name: "Giulia Verdi", email: "pietro@example.it", primary: true },
          { id: "g2", name: "Marco Verdi", email: "marco@example.it" },
        ],
      },
      TODAY,
    );
    expect(list.map((recipient) => [recipient.type, recipient.email])).toEqual([
      ["member", "pietro@example.it"],
      ["guardian", "marco@example.it"],
    ]);
  });

  it("include i tutori del minore anche se il socio non ha email propria", () => {
    const list = memberRecipients({ ...MINOR, email: "", userId: "" }, TODAY);
    expect(list.map((recipient) => [recipient.type, recipient.email])).toEqual([
      ["guardian", "giulia@example.it"],
      ["guardian", "marco@example.it"],
    ]);
  });
});

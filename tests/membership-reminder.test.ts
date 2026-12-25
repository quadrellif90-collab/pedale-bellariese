import { describe, expect, it } from "vitest";
import { buildMembershipReminder } from "../src/lib/membership-reminder";

describe("sollecito quota tesseramento", () => {
  const member = { firstName: "Mario", lastName: "Rossi", email: "mario@example.it" };
  const membership = { seasonYear: 2026, membershipTypeName: "Senior", feeCents: 5000, validUntil: "2026-03-15" };

  it("compone titolo, oggetto e testo con stagione, tipo tessera, importo e scadenza", () => {
    const reminder = buildMembershipReminder({ member, membership });
    expect(reminder.title).toBe("Sollecito quota 2026");
    expect(reminder.subject).toBe("Sollecito quota 2026 · Pedale Bellariese");
    expect(reminder.memberName).toBe("Mario Rossi");
    expect(reminder.season).toBe("2026");
    expect(reminder.membershipType).toBe("Senior");
    expect(reminder.amountLabel).toContain("50,00");
    expect(reminder.amountLabel).toContain("€");
    expect(reminder.dueDateLabel).toBe("15/03/2026");
    expect(reminder.bodyMd).toContain("Ciao Mario");
    expect(reminder.bodyMd).toContain("Stagione**: 2026");
    expect(reminder.bodyMd).toContain("Tipo tessera**: Senior");
    expect(reminder.bodyMd).toContain("50,00");
    expect(reminder.bodyMd).toContain("15/03/2026");
    expect(reminder.bodyMd).toContain("Pedale Bellariese");
  });

  it("usa valori di riserva quando mancano tipo, importo o scadenza", () => {
    const reminder = buildMembershipReminder({
      member: { first_name: "Luca", last_name: "Bianchi" },
      membership: { seasonYear: 2025 },
      clubName: "Club Test",
    });
    expect(reminder.title).toBe("Sollecito quota 2025");
    expect(reminder.subject).toBe("Sollecito quota 2025 · Club Test");
    expect(reminder.memberName).toBe("Luca Bianchi");
    expect(reminder.membershipType).toBe("Tesseramento");
    expect(reminder.amountLabel).toBe("—");
    expect(reminder.dueDateLabel).toBe("non indicata");
    expect(reminder.bodyMd).toContain("Ciao Luca");
    expect(reminder.bodyMd).toContain("Club Test");
    expect(reminder.bodyMd).not.toContain("undefined");
  });

  it("gestisce socio e importo a zero senza campi vuoti", () => {
    const reminder = buildMembershipReminder({ membership: { seasonYear: 2026, feeCents: 0 } });
    expect(reminder.memberName).toBe("—");
    expect(reminder.season).toBe("2026");
    expect(reminder.amountLabel).toContain("0,00");
    expect(reminder.bodyMd).not.toContain("undefined");
  });
});

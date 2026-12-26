import { describe, expect, it } from "vitest";
import { buildMembershipCard, buildStaffMembershipCard, currentSeasonYear } from "../src/lib/membership-card";

const TODAY = "2026-12-24";
const MEMBER = { id: "m1", firstName: "Mario", lastName: "Rossi", status: "attivo" };

describe("tessera socio", () => {
  it("compone i dati per un socio attivo con tessera e certificato valido", () => {
    const card = buildMembershipCard({
      member: MEMBER,
      certificates: [{ memberId: "m1", reviewStatus: "approvato", expiresOn: "2027-06-30" }],
      memberships: [{ seasonYear: 2026, cardNumber: "12345", federation: "FCI", membershipTypeName: "Senior", validUntil: "2026-12-31" }],
      year: 2026,
      today: TODAY,
      qrLink: "https://esempio.it/gestione/check-in?socio=m1.abc",
      clubName: "Pedale Bellariese",
    });
    expect(card.fullName).toBe("Mario Rossi");
    expect(card.season).toBe("2026");
    expect(card.cardNumber).toBe("12345");
    expect(card.cardNumberLabel).toBe("Tessera FCI 12345");
    expect(card.memberActive).toBe(true);
    expect(card.certificate.code).toBe("valido");
    expect(card.certificate.label).toBe("Valido");
    expect(card.validUntil).toBe("2026-12-31");
    expect(card.qrLink).toBe("https://esempio.it/gestione/check-in?socio=m1.abc");
    expect(card.clubName).toBe("Pedale Bellariese");
    expect(card.warnings).toEqual([]);
  });

  it("usa il codice socio quando manca il numero di tessera", () => {
    const card = buildMembershipCard({ member: MEMBER, today: TODAY, year: 2026 });
    expect(card.cardNumber).toBe("m1");
    expect(card.cardNumberLabel).toBe("Codice socio m1");
    expect(card.membershipType).toBe("");
    expect(card.validUntil).toBe("");
    expect(card.certificate.code).toBe("assente");
  });

  it("avvisa per i soci non attivi", () => {
    const pending = buildMembershipCard({
      member: { ...MEMBER, status: "in_attesa" },
      certificates: [{ memberId: "m1", reviewStatus: "approvato", expiresOn: "2027-06-30" }],
      today: TODAY,
      year: 2026,
    });
    expect(pending.memberActive).toBe(false);
    expect(pending.memberStatusLabel).toBe("In attesa");
    expect(pending.warnings).toHaveLength(1);
    expect(pending.warnings[0].tone).toBe("warn");
    expect(pending.warnings[0].text).toContain("attesa di approvazione");

    const suspended = buildMembershipCard({ member: { ...MEMBER, status: "sospeso" }, today: TODAY, year: 2026 });
    expect(suspended.memberActive).toBe(false);
    expect(suspended.warnings[0].text).toContain("non attivo");
  });

  it("avvisa per il certificato scaduto", () => {
    const card = buildMembershipCard({
      member: MEMBER,
      certificates: [{ memberId: "m1", reviewStatus: "approvato", expiresOn: "2026-01-31" }],
      today: TODAY,
      year: 2026,
    });
    expect(card.certificate.code).toBe("scaduto");
    expect(card.certificateExpiresOn).toBe("2026-01-31");
    expect(card.warnings.some((w) => w.tone === "error" && w.text.includes("scaduto"))).toBe(true);
  });

  it("sceglie il certificato approvato con la scadenza più lontana", () => {
    const card = buildMembershipCard({
      member: MEMBER,
      certificates: [
        { memberId: "m1", reviewStatus: "in_attesa", expiresOn: "2028-01-01" },
        { memberId: "m1", reviewStatus: "approvato", expiresOn: "2027-06-30" },
        { memberId: "m1", reviewStatus: "approvato", expiresOn: "2027-01-31" },
      ],
      today: TODAY,
      year: 2026,
    });
    expect(card.certificate.code).toBe("valido");
    expect(card.certificateExpiresOn).toBe("2027-06-30");
  });

  it("sceglie il tesseramento dell'anno corrente e altrimenti il più recente", () => {
    const memberships = [
      { seasonYear: 2025, cardNumber: "OLD", federation: "FCI" },
      { seasonYear: 2026, cardNumber: "NEW", federation: "FCI" },
    ];
    const card = buildMembershipCard({ member: MEMBER, memberships, year: 2026, today: TODAY });
    expect(card.season).toBe("2026");
    expect(card.cardNumberLabel).toBe("Tessera FCI NEW");
    const oldOnly = buildMembershipCard({ member: MEMBER, memberships, year: 2027, today: "2027-01-10" });
    expect(oldOnly.season).toBe("2027");
    expect(oldOnly.cardNumberLabel).toBe("Tessera FCI NEW");
  });

  it("calcola la stagione dall'anno in Italia", () => {
    expect(currentSeasonYear("2026-12-24")).toBe(2026);
    expect(currentSeasonYear("")).toBe(new Date().getFullYear());
  });

  it("per il gestionale restituisce null se il socio non esiste", () => {
    expect(buildStaffMembershipCard({ member: null, today: TODAY })).toBeNull();
    expect(buildStaffMembershipCard({ member: {}, today: TODAY })).toBeNull();
    expect(buildStaffMembershipCard({ member: { id: "  " }, today: TODAY })).toBeNull();
  });

  it("per il gestionale compone la tessera del socio esistente con QR, dati e avvisi", () => {
    const card = buildStaffMembershipCard({
      member: MEMBER,
      certificates: [{ memberId: "m1", reviewStatus: "approvato", expiresOn: "2027-06-30" }],
      memberships: [{ seasonYear: 2026, cardNumber: "12345", federation: "FCI", membershipTypeName: "Senior", validUntil: "2026-12-31" }],
      year: 2026,
      today: TODAY,
      qrLink: "https://esempio.it/gestione/check-in?socio=m1.abc",
      clubName: "Pedale Bellariese",
    });
    expect(card).not.toBeNull();
    expect(card?.fullName).toBe("Mario Rossi");
    expect(card?.season).toBe("2026");
    expect(card?.cardNumberLabel).toBe("Tessera FCI 12345");
    expect(card?.certificate.label).toBe("Valido");
    expect(card?.qrLink).toBe("https://esempio.it/gestione/check-in?socio=m1.abc");
    expect(card?.warnings).toEqual([]);

    const expired = buildStaffMembershipCard({
      member: { ...MEMBER, status: "sospeso" },
      certificates: [{ memberId: "m1", reviewStatus: "approvato", expiresOn: "2026-01-31" }],
      today: TODAY,
      year: 2026,
    });
    expect(expired?.warnings.length).toBe(2);
    expect(expired?.warnings.some((w) => w.tone === "error")).toBe(true);
  });
});

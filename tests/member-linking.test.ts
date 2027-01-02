import { describe, expect, it } from "vitest";
import { activationIdentityDecision, canApproveMemberLink, duplicateIdentityConflicts, identityMatch, suggestedMemberMatches } from "../src/lib/member-linking";

const member = { id: "m1", firstName: "Mario", lastName: "Rossi", email: "mario@example.it", phone: "3331234567", fiscalCode: "RSSMRA80A01H501U", birthDate: "1980-01-01", cardNumber: "7914001" };
const memberships = [{ memberId: "m1", cardNumber: "7914001" }];

describe("collegamento socio sicuro", () => {
  it("nome e telefono non suggeriscono né collegano", () => {
    expect(suggestedMemberMatches([member], { firstName: "Mario", lastName: "Rossi", phone: "3331234567" }, memberships)[0].reasons).toEqual(["telefono-solo-suggerimento"]);
    expect(identityMatch(member, { phone: "3331234567" }, memberships).ok).toBe(false);
  });
  it("CF esatto e tessera+data nascita sono identità forte", () => {
    expect(identityMatch(member, { fiscalCode: "rssmra80a01h501u" }).ok).toBe(true);
    expect(identityMatch(member, { cardNumber: "7914001", birthDate: "1980-01-01" }, memberships).ok).toBe(true);
    expect(identityMatch(member, { cardNumber: "7914001", birthDate: "1981-01-01" }, memberships).ok).toBe(false);
  });
  it("email diversa senza identità forte non approvabile", () => {
    const req = { userId: "u1", email: "altro@example.it", phone: member.phone };
    expect(canApproveMemberLink({ request: req, target: member, emailVerified: true, memberships }).ok).toBe(false);
  });
  it("email diversa con CF e email verificata approvabile admin", () => {
    const req = { userId: "u1", email: "altro@example.it", fiscalCode: member.fiscalCode };
    expect(canApproveMemberLink({ request: req, target: member, emailVerified: true, memberships }).ok).toBe(true);
    expect(canApproveMemberLink({ request: req, target: member, emailVerified: false, memberships }).ok).toBe(false);
  });
  it("mismatch CF blocca anche email uguale", () => {
    const req = { userId: "u1", email: member.email, fiscalCode: "VRDLGI80A01H501X" };
    expect(canApproveMemberLink({ request: req, target: member, emailVerified: true, memberships }).ok).toBe(false);
  });
  it("attivazione invito: tessera+data nascita senza CF richiede identità forte; scheda senza dati verificabili usa token personale", () => {
    const noCf = { ...member, fiscalCode: "" };
    expect(activationIdentityDecision(noCf, {}, memberships).ok).toBe(false);
    expect(activationIdentityDecision(noCf, { cardNumber: "7914001", birthDate: "1980-01-01" }, memberships).ok).toBe(true);
    expect(activationIdentityDecision({ id: "m9", email: "x@example.it" }, {}, []).ok).toBe(true);
    expect(activationIdentityDecision(member, { fiscalCode: "VRDLGI80A01H501X" }, memberships).ok).toBe(false);
  });
  it("scheda già collegata e doppioni email/CF segnalati", () => {
    expect(canApproveMemberLink({ request: { userId: "u2", email: member.email }, target: { ...member, userId: "u1" }, emailVerified: true }).ok).toBe(false);
    expect(duplicateIdentityConflicts([member, { id: "m2", email: member.email }], member)).toHaveLength(1);
  });
});

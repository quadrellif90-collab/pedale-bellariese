import { describe, expect, it } from "vitest";
import {
  createPhoneChallenge, normalizeIdentitySettings, normalizePhone, phoneIsVerified,
  validateFiscalCode, verifyPhoneChallenge,
} from "../src/lib/identity-validation";
import { activationIdentityDecision, canApproveMemberLink } from "../src/lib/member-linking";

describe("validazione identità", () => {
  it("normalizza cellulari italiani/internazionali e rifiuta fissi/formati errati", () => {
    expect(normalizePhone("333 123 4567")).toBe("+393331234567");
    expect(normalizePhone("0039 3331234567")).toBe("+393331234567");
    expect(normalizePhone("+44 7700 900123")).toBe("+447700900123");
    expect(normalizePhone("0541 123456")).toBe("");
    expect(normalizePhone("123")).toBe("");
  });
  it("CF checksum e coerenza nascita/sesso", () => {
    expect(validateFiscalCode("RSSMRA80A01H501U", "1980-01-01", "M").ok).toBe(true);
    expect(validateFiscalCode("RSSMRA80A01H501A", "1980-01-01", "M").ok).toBe(false);
    expect(validateFiscalCode("RSSMRA80A01H501U", "1980-01-02", "M").ok).toBe(false);
    expect(validateFiscalCode("RSSMRA80A41H501Y", "1980-01-01", "F").ok).toBe(true);
  });
  it("codice telefono hash, scadenza, numero e tentativi", () => {
    const { code, record } = createPhoneChallenge("m1", "3331234567", "email", 1000);
    expect(record.codeHash).not.toContain(code);
    expect(verifyPhoneChallenge("m1", record, "+393331234567", code, 2000).ok).toBe(true);
    expect(verifyPhoneChallenge("m1", record, "3401234567", code, 2000).ok).toBe(false);
    expect(verifyPhoneChallenge("m1", record, "3331234567", code, 1000 + 11 * 60 * 1000).ok).toBe(false);
    expect(verifyPhoneChallenge("m1", { ...record, attempts: 5 }, "3331234567", code, 2000).ok).toBe(false);
    expect(verifyPhoneChallenge("m2", record, "3331234567", code, 2000).ok).toBe(false);
  });
  it("telefono obbligatorio blocca collegamento anche con email/CF verificati", () => {
    const target = { id:"m1", email:"mario@example.it", fiscalCode:"RSSMRA80A01H501U", birthDate:"1980-01-01" };
    const request = { userId:"u1", email:"altro@example.it", fiscalCode:target.fiscalCode, phone:"3331234567" };
    expect(canApproveMemberLink({ request, target, emailVerified:true, phoneRequired:true }).ok).toBe(false);
    const verified = { ...request, phoneVerifiedAt:new Date().toISOString(), phoneVerifiedNumber:"+393331234567" };
    expect(phoneIsVerified(verified)).toBe(true);
    expect(canApproveMemberLink({ request:verified, target, emailVerified:true, phoneRequired:true }).ok).toBe(true);
  });
  it("CF inventato/checksum errato blocca attivazione impersonata", () => {
    const member = { id:"m1", email:"mario@example.it", fiscalCode:"RSSMRA80A01H501U", birthDate:"1980-01-01" };
    expect(activationIdentityDecision(member, { fiscalCode:"RSSMRA80A01H501A", birthDate:"1980-01-01" }).ok).toBe(false);
  });
  it("default verifica telefono facoltativa, non finge SMS", () => {
    expect(normalizeIdentitySettings({}).phone_verification_mode).toBe("optional");
    expect(normalizeIdentitySettings({ phone_verification_mode:"required" }).phone_verification_mode).toBe("required");
  });
});

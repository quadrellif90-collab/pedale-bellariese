import { describe, expect, it } from "vitest";
import {
  buildConsentLogRows,
  buildEnrollmentForm,
  consentIdFromText,
  decodeSignatureDataUrl,
  enrollmentRequestNumber,
  isMinorOn,
  normalizeEnrollmentSlug,
  parseEnrollmentConsents,
  serializeEnrollmentConsents,
  uniqueEnrollmentSlug,
  validateEnrollmentConsents,
  validateEnrollmentSubmission,
} from "../src/lib/enrollment-forms";

// PNG 1×1 valido, con byte in coda per superare la dimensione minima della firma.
const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const PNG_PADDED = Buffer.concat([Buffer.from(PNG_BASE64, "base64"), Buffer.alloc(200)]).toString("base64");
const SIGNATURE = `data:image/png;base64,${PNG_PADDED}`;

const CONSENTS = [
  { id: "privacy", text: "Acconsento al trattamento dei dati personali.", version: "1.0", required: true },
  { id: "foto", text: "Acconsento alle foto durante le uscite.", version: "2.1", required: false },
];

const CUSTOM_FIELDS = [
  { id: "taglia", label: "Taglia maglia", type: "select" as const, required: true, order: 1, options: ["S", "M", "L"] },
];

function adultData(overrides: Record<string, unknown> = {}) {
  return {
    firstName: "Mario",
    lastName: "Rossi",
    email: "mario.rossi@example.it",
    fiscalCode: "RSSMRA80A01H294T",
    birthDate: "1980-01-01",
    consents: { privacy: "on" },
    signature: SIGNATURE,
    ...overrides,
  };
}

describe("moduli di iscrizione pubblica", () => {
  it("normalizza e rende univoco lo slug", () => {
    expect(normalizeEnrollmentSlug("Iscrizione Stagione 2026!")).toBe("iscrizione-stagione-2026");
    expect(normalizeEnrollmentSlug("")).toBe("iscrizione");
    expect(uniqueEnrollmentSlug("iscrizione-2026", [])).toBe("iscrizione-2026");
    expect(uniqueEnrollmentSlug("iscrizione-2026", ["iscrizione-2026"])).toBe("iscrizione-2026-2");
    expect(uniqueEnrollmentSlug("iscrizione-2026", ["iscrizione-2026", "iscrizione-2026-2"])).toBe("iscrizione-2026-3");
  });

  it("legge i consensi con versione predefinita e identificativi univoci", () => {
    const parsed = parseEnrollmentConsents([
      { text: "Consenso privacy", required: true },
      { text: "Consenso privacy", version: "2.0" },
      { text: "   " },
    ]);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({ id: "consenso-privacy", text: "Consenso privacy", version: "1.0", required: true });
    expect(parsed[1].id).toBe("consenso-privacy-2");
    expect(parsed[1].version).toBe("2.0");
    expect(parseEnrollmentConsents(serializeEnrollmentConsents(CONSENTS))).toEqual(CONSENTS);
    expect(consentIdFromText("Consenso foto", ["consenso-foto"])).toBe("consenso-foto-2");
  });

  it("valida lo schema del modulo e serializza i campi personalizzati", () => {
    const built = buildEnrollmentForm({
      title: "Iscrizione stagione 2026",
      seasonYear: 2026,
      consents: JSON.stringify(CONSENTS),
      customFields: JSON.stringify(CUSTOM_FIELDS),
      active: "on",
    });
    expect(built.ok).toBe(true);
    if (built.ok === false) return;
    expect(built.data.slug).toBe("iscrizione-stagione-2026");
    expect(built.data.seasonYear).toBe(2026);
    expect(built.data.consents).toEqual(CONSENTS);
    expect(JSON.parse(built.data.customFields)[0].id).toBe("taglia");
    expect(built.data.active).toBe(true);

    expect(buildEnrollmentForm({ title: "", seasonYear: 2026, consents: CONSENTS }).ok).toBe(false);
    expect(buildEnrollmentForm({ title: "Modulo", seasonYear: 2026, consents: [] }).ok).toBe(false);
    expect(buildEnrollmentForm({ title: "Modulo", seasonYear: 1800, consents: CONSENTS }).ok).toBe(false);
    expect(buildEnrollmentForm({ title: "Modulo", consents: CONSENTS, defaultSeasonYear: 2026 })).toMatchObject({
      ok: true,
      data: { seasonYear: 2026 },
    });
  });

  it("genera il numero di richiesta progressivo", () => {
    expect(enrollmentRequestNumber(2026, 1)).toBe("IS-2026-0001");
    expect(enrollmentRequestNumber("2026", 42)).toBe("IS-2026-0042");
    expect(enrollmentRequestNumber("", 0)).toMatch(/^IS-\d{4}-0001$/);
  });

  it("riconosce i minorenni alla data di riferimento", () => {
    expect(isMinorOn("2010-05-10", "2026-05-09")).toBe(true);
    expect(isMinorOn("2008-05-10", "2026-05-10")).toBe(false);
    expect(isMinorOn("2008-05-10", "2026-05-09")).toBe(true);
    expect(isMinorOn("data-non-valida", "2026-05-09")).toBe(false);
  });

  it("verifica i consensi obbligatori e registra le risposte", () => {
    const missing = validateEnrollmentConsents(CONSENTS, { foto: "on" });
    expect(missing.ok).toBe(false);
    const ok = validateEnrollmentConsents(CONSENTS, { privacy: "on" });
    expect(ok.ok).toBe(true);
    if (ok.ok === false) return;
    expect(ok.responses).toEqual([
      { ...CONSENTS[0], accepted: true },
      { ...CONSENTS[1], accepted: false },
    ]);
  });

  it("decodifica la firma PNG e rifiuta i dati non validi", () => {
    const decoded = decodeSignatureDataUrl(SIGNATURE);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.contentType).toBe("image/png");
      expect(decoded.extension).toBe("png");
      expect(decoded.bytes[0]).toBe(0x89);
    }
    expect(decodeSignatureDataUrl("").ok).toBe(false);
    expect(decodeSignatureDataUrl("data:image/jpeg;base64,AAAA").ok).toBe(false);
    expect(decodeSignatureDataUrl("data:image/png;base64,AAAA").ok).toBe(false);
    const notPng = Buffer.from("non-una-immagine-png-" + "x".repeat(200)).toString("base64");
    expect(decodeSignatureDataUrl(`data:image/png;base64,${notPng}`).ok).toBe(false);
  });

  it("valida una richiesta adulta completa", () => {
    const result = validateEnrollmentSubmission({
      consents: CONSENTS,
      customFields: CUSTOM_FIELDS,
      referenceDate: "2026-06-01",
      data: adultData({ answers: { taglia: "M" }, phone: "333 1234567", province: "rn" }),
    });
    expect(result.ok).toBe(true);
    if (result.ok === false) return;
    expect(result.value.firstName).toBe("Mario");
    expect(result.value.fiscalCode).toBe("RSSMRA80A01H294T");
    expect(result.value.isMinor).toBe(false);
    expect(result.value.province).toBe("RN");
    expect(result.value.answers).toEqual({ taglia: "M" });
    expect(result.value.signature.contentType).toBe("image/png");
  });

  it("richiede i dati del tutore per i minorenni", () => {
    const missingGuardian = validateEnrollmentSubmission({
      consents: CONSENTS,
      customFields: [],
      referenceDate: "2026-06-01",
      data: adultData({ birthDate: "2012-03-04", consents: { privacy: "on" } }),
    });
    expect(missingGuardian.ok).toBe(false);
    if (missingGuardian.ok === false) expect(missingGuardian.error).toMatch(/tutore/i);
    const complete = validateEnrollmentSubmission({
      consents: CONSENTS,
      customFields: [],
      referenceDate: "2026-06-01",
      data: adultData({
        birthDate: "2012-03-04",
        guardianName: "Luisa Bianchi",
        guardianEmail: "luisa.bianchi@example.it",
        guardianFiscalCode: "bncls80a01h294t",
      }),
    });
    expect(complete.ok).toBe(true);
    if (complete.ok) {
      expect(complete.value.isMinor).toBe(true);
      expect(complete.value.guardianName).toBe("Luisa Bianchi");
      expect(complete.value.guardianFiscalCode).toBe("BNCLS80A01H294T");
    }
  });

  it("accetta più tutori per i minorenni e allinea i campi legacy al tutore principale", () => {
    const result = validateEnrollmentSubmission({
      consents: CONSENTS,
      customFields: [],
      referenceDate: "2026-06-01",
      data: adultData({
        birthDate: "2012-03-04",
        guardians: JSON.stringify([
          { name: "Luisa Bianchi", relation: "Madre", phone: "3331111111", email: "luisa@example.it" },
          {
            name: "Marco Bianchi",
            relation: "Padre",
            email: "marco@example.it",
            fiscalCode: "bncmrc80a01h294t",
            primary: true,
          },
        ]),
      }),
    });
    expect(result.ok).toBe(true);
    if (result.ok === false) return;
    expect(result.value.guardians).toHaveLength(2);
    expect(result.value.guardians.filter((guardian) => guardian.primary)).toHaveLength(1);
    expect(result.value.guardians.find((guardian) => guardian.primary)?.name).toBe("Marco Bianchi");
    expect(result.value.guardians[1].fiscalCode).toBe("BNCMRC80A01H294T");
    expect(result.value.guardianName).toBe("Marco Bianchi");
    expect(result.value.guardianEmail).toBe("marco@example.it");
    expect(result.value.guardianPhone).toBe("");
    expect(result.value.guardianFiscalCode).toBe("BNCMRC80A01H294T");

    const noPrimaryEmail = validateEnrollmentSubmission({
      consents: CONSENTS,
      customFields: [],
      referenceDate: "2026-06-01",
      data: adultData({
        birthDate: "2012-03-04",
        guardians: JSON.stringify([{ name: "Luisa Bianchi", phone: "3331111111" }]),
      }),
    });
    expect(noPrimaryEmail.ok).toBe(false);
    if (noPrimaryEmail.ok === false) expect(noPrimaryEmail.error).toMatch(/tutore/i);
  });

  it("rifiuta richieste con dati, consensi, risposte o firma mancanti", () => {
    const run = (data: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
      validateEnrollmentSubmission({ consents: CONSENTS, customFields: CUSTOM_FIELDS, referenceDate: "2026-06-01", data, ...extra });
    expect(run(adultData({ email: "non-valida" })).ok).toBe(false);
    expect(run(adultData({ fiscalCode: "123" })).ok).toBe(false);
    expect(run(adultData({ birthDate: "" })).ok).toBe(false);
    expect(run(adultData({ birthDate: "2030-01-01" })).ok).toBe(false);
    expect(run(adultData({ consents: {} })).ok).toBe(false);
    expect(run(adultData({ answers: {} })).ok).toBe(false);
    expect(run(adultData({ signature: "", answers: { taglia: "M" } })).ok).toBe(false);
  });

  it("compone le righe del registro consensi con data, ora e IP", () => {
    const responses = validateEnrollmentConsents(CONSENTS, { privacy: "on", foto: "on" });
    expect(responses.ok).toBe(true);
    if (responses.ok === false) return;
    const rows = buildConsentLogRows({
      responses: responses.responses,
      memberId: "m1",
      submissionId: "s1",
      formId: "f1",
      formSlug: "iscrizione-2026",
      ip: "203.0.113.10",
      acceptedAt: "2026-06-01T10:00:00.000Z",
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      memberId: "m1",
      submissionId: "s1",
      formId: "f1",
      formSlug: "iscrizione-2026",
      consentKey: "privacy",
      text: CONSENTS[0].text,
      version: "1.0",
      required: true,
      accepted: true,
      acceptedAt: "2026-06-01T10:00:00.000Z",
      ip: "203.0.113.10",
    });
    expect(rows[1]).toMatchObject({ consentKey: "foto", version: "2.1", required: false, accepted: true });
  });
});

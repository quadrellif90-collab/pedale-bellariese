import { describe, expect, it } from "vitest";
import {
  GUARDIANS_MAX,
  guardianEmails,
  guardianFamilyLabel,
  isMinorMember,
  isMinorOn,
  legacyGuardianFields,
  memberGuardians,
  minorGuardians,
  normalizeGuardians,
  parseGuardiansInput,
  parseYmd,
  primaryGuardian,
  validateGuardiansForMinor,
} from "../src/lib/guardians";

describe("tutori dei soci minorenni", () => {
  it("normalizza l'elenco con un solo tutore principale e identificativi univoci", () => {
    const list = normalizeGuardians([
      { name: "Giulia Verdi", relation: "Madre", email: "GIULIA@example.it", primary: true },
      { name: "Marco Verdi", relation: "Padre", phone: "3332222222", primary: true },
      { id: "gx", name: "Tutore Legale" },
      { id: "gx", name: "Altro Tutore" },
    ]);
    expect(list).toHaveLength(4);
    expect(list.map((guardian) => guardian.primary)).toEqual([true, false, false, false]);
    expect(list[0].email).toBe("giulia@example.it");
    expect(new Set(list.map((guardian) => guardian.id)).size).toBe(4);
    expect(list.every((guardian) => guardian.id.length > 0)).toBe(true);
    expect(primaryGuardian(list)?.name).toBe("Giulia Verdi");
  });

  it("limita a GUARDIANS_MAX tutori e sceglie il primo se nessuno è principale", () => {
    const many = normalizeGuardians(
      Array.from({ length: GUARDIANS_MAX + 3 }, (_, index) => ({ name: `Tutore ${index}` })),
    );
    expect(many).toHaveLength(GUARDIANS_MAX);
    expect(many[0].primary).toBe(true);
    expect(many.slice(1).every((guardian) => !guardian.primary)).toBe(true);
  });

  it("ricade sui campi legacy quando manca l'elenco guardians", () => {
    const legacy = {
      guardianName: "Luisa Bianchi",
      guardianEmail: "LUISA@example.it",
      guardianPhone: "3331111111",
      guardianFiscalCode: "bncls80a01h294t",
    };
    const fallback = normalizeGuardians(undefined, legacy);
    expect(fallback).toEqual([
      {
        id: "g1",
        name: "Luisa Bianchi",
        relation: "",
        phone: "3331111111",
        email: "luisa@example.it",
        fiscalCode: "BNCLS80A01H294T",
        primary: true,
      },
    ]);
    expect(memberGuardians(legacy)).toEqual(fallback);
  });

  it("preferisce l'elenco guardians ai campi legacy e normalizza i nomi alternativi", () => {
    const member = {
      id: "m1",
      birthDate: "2012-01-01",
      guardianName: "Vecchio Tutore",
      guardians: [
        { id: "g1", nome: "Nuovo Tutore", relazione: "Padre", telefono: "333", principale: true },
        { name: "Secondo Tutore", email: "secondo@example.it" },
      ],
    };
    const list = memberGuardians(member);
    expect(list).toHaveLength(2);
    expect(primaryGuardian(list)?.name).toBe("Nuovo Tutore");
    expect(list[0].relation).toBe("Padre");
    expect(list[0].phone).toBe("333");
    expect(list[1].email).toBe("secondo@example.it");
  });

  it("valida l'elenco tutori da modulo, saltando le righe vuote", () => {
    const parsed = parseGuardiansInput(
      JSON.stringify([
        { name: "Luisa Bianchi", relation: "Madre", phone: "3331111111", email: "luisa@example.it" },
        { name: "  ", email: "", phone: "" },
        { name: "Marco Bianchi", relation: "Padre", email: "marco@example.it", primary: true },
      ]),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok === false) return;
    expect(parsed.guardians).toHaveLength(2);
    expect(parsed.guardians.filter((guardian) => guardian.primary)).toHaveLength(1);
    expect(parsed.guardians.find((guardian) => guardian.primary)?.name).toBe("Marco Bianchi");

    const legacy = parseGuardiansInput(undefined, {
      guardianName: "Luisa Bianchi",
      guardianEmail: "luisa@example.it",
    });
    expect(legacy).toMatchObject({ ok: true });
    if (legacy.ok) expect(legacy.guardians).toHaveLength(1);

    const empty = parseGuardiansInput("[]");
    expect(empty).toEqual({ ok: true, guardians: [] });
  });

  it("rifiuta elenchi non validi, tutori senza nome o contatto, email errate e troppi tutori", () => {
    expect(parseGuardiansInput("{")).toEqual({ ok: false, error: "Elenco tutori non valido." });
    expect(parseGuardiansInput("[1]")).toEqual({ ok: false, error: "Elenco tutori non valido." });
    expect(parseGuardiansInput([{ email: "a@example.it" }])).toEqual({
      ok: false,
      error: "Indica il nome di ogni tutore.",
    });
    expect(parseGuardiansInput([{ name: "Luisa", email: "non-valida" }])).toEqual({
      ok: false,
      error: "Email del tutore non valida.",
    });
    expect(parseGuardiansInput([{ name: "Luisa", relation: "Madre" }])).toEqual({
      ok: false,
      error: "Indica email o telefono per ogni tutore.",
    });
    expect(parseGuardiansInput([{ name: "Luisa", phone: "333" }])).toMatchObject({ ok: true });
    const tooMany = Array.from({ length: GUARDIANS_MAX + 1 }, (_, index) => ({
      name: `Tutore ${index}`,
      phone: "333",
    }));
    expect(parseGuardiansInput(tooMany)).toEqual({
      ok: false,
      error: `Puoi inserire al massimo ${GUARDIANS_MAX} tutori.`,
    });
  });

  it("richiede nome ed email del tutore principale per i minorenni", () => {
    expect(validateGuardiansForMinor([], false)).toEqual({ ok: true });
    expect(validateGuardiansForMinor([], true)).toEqual({
      ok: false,
      error: "Il socio è minorenne: inserisci il nome del tutore.",
    });
    expect(validateGuardiansForMinor([{ name: "Luisa", phone: "333" }], true)).toEqual({
      ok: false,
      error: "Il socio è minorenne: inserisci un'email valida del tutore.",
    });
    expect(
      validateGuardiansForMinor(
        [
          { name: "Luisa", phone: "333", email: "luisa@example.it" },
          { name: "Marco", email: "marco@example.it", primary: true },
        ],
        true,
      ),
    ).toEqual({ ok: true });
  });

  it("calcola la minore età con date valide", () => {
    expect(parseYmd("2026-06-01")).toEqual({ y: 2026, m: 6, d: 1 });
    expect(parseYmd("2026-02-30")).toBeNull();
    expect(parseYmd("data")).toBeNull();
    expect(isMinorOn("2012-03-04", "2030-03-03")).toBe(true);
    expect(isMinorOn("2012-03-04", "2030-03-04")).toBe(false);
    expect(isMinorOn("", "2030-03-04")).toBe(false);
    expect(isMinorOn("2012-03-04", "non-valida")).toBe(false);
    expect(isMinorMember({ birthDate: "2012-03-04" }, "2030-03-03")).toBe(true);
  });

  it("restituisce i tutori con email valida solo per i soci minorenni", () => {
    const minor = {
      id: "m1",
      birthDate: "2012-01-01",
      guardians: [
        { id: "g1", name: "Giulia", email: "giulia@example.it", primary: true },
        { id: "g2", name: "Marco", email: "GIULIA@example.it" },
        { id: "g3", name: "Senza Email", phone: "333" },
        { id: "g4", name: "Email Errata", email: "non-valida" },
      ],
    };
    expect(guardianEmails(minor, "2026-06-01")).toEqual(["giulia@example.it"]);
    expect(minorGuardians(minor, "2026-06-01")).toHaveLength(4);
    expect(guardianEmails({ ...minor, birthDate: "1990-01-01" }, "2026-06-01")).toEqual([]);
    expect(guardianEmails(minor, "2026-06-01").includes("marco@example.it")).toBe(false);
  });

  it("compone l'etichetta del nucleo familiare e i campi legacy del tutore principale", () => {
    expect(
      guardianFamilyLabel([
        { name: "Giulia Verdi", relation: "Madre" },
        { name: "Marco Verdi" },
        { name: "  ", relation: "Padre" },
      ]),
    ).toBe("Giulia Verdi (Madre), Marco Verdi");
    expect(guardianFamilyLabel([])).toBe("");
    expect(
      legacyGuardianFields([
        { name: "Giulia", email: "giulia@example.it", phone: "333", fiscalCode: "VRD", primary: false },
        { name: "Marco", email: "marco@example.it", phone: "444", fiscalCode: "RSS", primary: true },
      ]),
    ).toEqual({
      guardianName: "Marco",
      guardianFiscalCode: "RSS",
      guardianPhone: "444",
      guardianEmail: "marco@example.it",
    });
  });
});

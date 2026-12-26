import { describe, expect, it } from "vitest";
import {
  IMPORT_PRESETS,
  IMPORT_PRESET_IDS,
  IMPORT_PRESET_OPTIONS,
  detectImportPreset,
  importFieldLabel,
  importPresetLabel,
  mapImportHeaders,
  normalizeImportPreset,
  resolveImportHeaders,
  simulateImportCounts,
} from "../src/lib/import-presets";

describe("preset di importazione soci", () => {
  it("normalizza il formato scelto e le etichette", () => {
    expect([...IMPORT_PRESET_IDS]).toEqual(["auto", "golee", "assofacile", "teamsystem", "generic"]);
    expect(normalizeImportPreset(" GOLEE ")).toBe("golee");
    expect(normalizeImportPreset("AssoFacile")).toBe("assofacile");
    expect(normalizeImportPreset("sconosciuto")).toBe("auto");
    expect(normalizeImportPreset(undefined)).toBe("auto");
    expect(importPresetLabel("auto")).toBe("Riconoscimento automatico");
    expect(importPresetLabel("teamsystem")).toBe("TeamSystem");
    expect(importFieldLabel("guardian_name")).toBe("Tutore");
    expect(importFieldLabel("card_number")).toBe("Numero tessera");
    expect(IMPORT_PRESET_OPTIONS.map((option) => option.id)).toEqual([...IMPORT_PRESET_IDS]);
    expect(IMPORT_PRESETS.golee.label).toBe("Golee");
  });

  it("riconosce automaticamente Golee, AssoFacile e TeamSystem dalle colonne distintive", () => {
    expect(
      detectImportPreset([
        "Nome atleta",
        "Cognome atleta",
        "Data nascita atleta",
        "Email atleta",
        "Telefono atleta",
        "Gruppo atleta",
        "Contatto genitore",
        "Scadenza visita medica",
        "Tessera federale",
      ]),
    ).toBe("golee");
    expect(
      detectImportPreset([
        "Nome associato",
        "Cognome associato",
        "Tessera associativa",
        "Anno associativo",
        "Legale rappresentante",
        "Data associazione",
        "Anno sociale",
        "Email associato",
      ]),
    ).toBe("assofacile");
    expect(
      detectImportPreset([
        "Nome tesserato",
        "Cognome tesserato",
        "Codice fiscale tesserato",
        "Data tesseramento",
        "Anno agonistico",
        "Gruppo sportivo",
        "Responsabile",
        "Telefono tesserato",
      ]),
    ).toBe("teamsystem");
    expect(detectImportPreset(["Nome", "Cognome", "Email"])).toBe("generic");
    expect(detectImportPreset([])).toBe("generic");
  });

  it("con «auto» risolve il preset e abbina tutte le colonne richieste", () => {
    const headers = [
      "Nome atleta",
      "Cognome atleta",
      "Codice fiscale atleta",
      "Data di nascita",
      "Email atleta",
      "Telefono atleta",
      "Tutore",
      "Scadenza certificato medico",
      "Numero tessera",
      "Gruppo atleta",
      "Stagione sportiva",
      "Colonna interna",
    ];
    const resolved = resolveImportHeaders(headers, "auto");
    expect(resolved.preset).toBe("golee");
    expect(resolved.detected).toBe(true);
    expect(resolved.label).toBe("Golee");
    expect(resolved.map.first_name).toBe("Nome atleta");
    expect(resolved.map.last_name).toBe("Cognome atleta");
    expect(resolved.map.fiscal_code).toBe("Codice fiscale atleta");
    expect(resolved.map.birth_date).toBe("Data di nascita");
    expect(resolved.map.email).toBe("Email atleta");
    expect(resolved.map.phone).toBe("Telefono atleta");
    expect(resolved.map.guardian_name).toBe("Tutore");
    expect(resolved.map.cert_expires).toBe("Scadenza certificato medico");
    expect(resolved.map.card_number).toBe("Numero tessera");
    expect(resolved.map.group).toBe("Gruppo atleta");
    expect(resolved.map.season).toBe("Stagione sportiva");
    expect(resolved.missingRequired).toEqual([]);
    expect(resolved.mappedHeaders.map((column) => column.label)).toContain("Numero tessera");
    expect(resolved.unmappedHeaders).toEqual(["Colonna interna"]);
  });

  it("usa il preset scelto esplicitamente anche senza colonne distintive", () => {
    const headers = [
      "Nome",
      "Cognome",
      "Codice fiscale",
      "Data di nascita",
      "Email",
      "Telefono",
      "Tutore",
      "Scadenza certificato",
      "Numero tessera",
      "Stagione",
    ];
    const assofacile = resolveImportHeaders(headers, "assofacile");
    expect(assofacile.preset).toBe("assofacile");
    expect(assofacile.detected).toBe(false);
    expect(assofacile.label).toBe("AssoFacile");
    expect(assofacile.map.guardian_name).toBe("Tutore");
    expect(assofacile.map.cert_expires).toBe("Scadenza certificato");
    expect(assofacile.map.card_number).toBe("Numero tessera");
    expect(assofacile.map.season).toBe("Stagione");

    const teamSystem = resolveImportHeaders(
      [
        "Nome tesserato",
        "Cognome tesserato",
        "Codice fiscale tutore",
        "Responsabile",
        "Gruppo sportivo",
        "Anno agonistico",
        "Scadenza visita",
      ],
      "teamsystem",
    );
    expect(teamSystem.preset).toBe("teamsystem");
    expect(teamSystem.map.guardian_fiscal_code).toBe("Codice fiscale tutore");
    expect(teamSystem.map.guardian_name).toBe("Responsabile");
    expect(teamSystem.map.group).toBe("Gruppo sportivo");
    expect(teamSystem.map.season).toBe("Anno agonistico");
    expect(teamSystem.map.cert_expires).toBe("Scadenza visita");
    expect(teamSystem.missingRequired).toEqual([]);
  });

  it("riconosce le colonne generiche per sinonimi e segnala quelle mancanti", () => {
    const map = mapImportHeaders(
      [
        "Nome",
        "Cognome",
        "Codice Fiscale",
        "Data di Nascita",
        "E-mail",
        "Cellulare",
        "Tutore",
        "Scadenza certificato medico",
        "N. Tessera",
        "Gruppo",
        "Stagione",
      ],
      "generic",
    );
    expect(map).toMatchObject({
      first_name: "Nome",
      last_name: "Cognome",
      fiscal_code: "Codice Fiscale",
      birth_date: "Data di Nascita",
      email: "E-mail",
      phone: "Cellulare",
      guardian_name: "Tutore",
      cert_expires: "Scadenza certificato medico",
      card_number: "N. Tessera",
      group: "Gruppo",
      season: "Stagione",
    });
    const incomplete = resolveImportHeaders(["Email", "Telefono"], "auto");
    expect(incomplete.preset).toBe("generic");
    expect(incomplete.detected).toBe(false);
    expect(incomplete.missingRequired).toEqual(["first_name", "last_name"]);
  });

  it("simula i conteggi dell'anteprima tra creati, aggiornati e saltati", () => {
    const existing = [
      { fiscalCode: "RSSMRA80A01H294T", email: "mario@example.it" },
      { fiscalCode: "", email: "anna@example.it" },
    ];
    const rows = [
      { fiscalCode: "rssmra80a01h294t", email: "mario@example.it" },
      { fiscalCode: "", email: "ANNA@EXAMPLE.IT" },
      { fiscalCode: "BNCLGU90B02H294X", email: "luigi@example.it" },
      { fiscalCode: "BNCLGU90B02H294X", email: "luigi@example.it" },
    ];
    expect(simulateImportCounts(rows, existing, true)).toEqual({ created: 1, updated: 3, skipped: 0 });
    expect(simulateImportCounts(rows, existing, false)).toEqual({ created: 1, updated: 0, skipped: 3 });
    expect(simulateImportCounts(rows.slice(0, 1), [], true)).toEqual({ created: 1, updated: 0, skipped: 0 });
    expect(simulateImportCounts([], existing, true)).toEqual({ created: 0, updated: 0, skipped: 0 });
  });
});

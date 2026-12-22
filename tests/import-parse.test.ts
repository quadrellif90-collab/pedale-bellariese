import { zipSync, strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { extractFiles, mapHeaders, pickFile } from "../src/lib/import-parse";

describe("mapHeaders", () => {
  it("riconosce le intestazioni del template", () => {
    const map = mapHeaders(["nome", "cognome", "codice_fiscale", "data_nascita", "email"]);
    expect(map.first_name).toBe("nome");
    expect(map.last_name).toBe("cognome");
    expect(map.fiscal_code).toBe("codice_fiscale");
    expect(map.birth_date).toBe("data_nascita");
    expect(map.email).toBe("email");
  });

  it("accetta sinonimi con accenti, maiuscole e spazi", () => {
    const map = mapHeaders(["Cognome", "Nome", "Città", "Data di Nascita", "E-mail"]);
    expect(map.last_name).toBe("Cognome");
    expect(map.first_name).toBe("Nome");
    expect(map.city).toBe("Città");
    expect(map.birth_date).toBe("Data di Nascita");
    expect(map.email).toBe("E-mail");
  });

  it("non inventa campi per colonne sconosciute", () => {
    const map = mapHeaders(["colonna a caso", "altro"]);
    expect(map.first_name).toBeUndefined();
    expect(map.cert_expires).toBeUndefined();
    expect(Object.keys(map)).toHaveLength(0);
  });
});

describe("extractFiles", () => {
  it("indicizza i file di uno ZIP ignorando cartelle e metadati macOS", () => {
    const zip = zipSync({
      "certificati/Rossi_cert.pdf": strToU8("pdf"),
      "documenti/Mario.docx": strToU8("doc"),
      "__MACOSX/._Rossi_cert.pdf": strToU8("meta"),
      "documenti/": new Uint8Array(),
    });
    const { files, isZip } = extractFiles(Buffer.from(zip), "allegati.zip");
    expect(isZip).toBe(true);
    expect([...files.keys()].sort()).toEqual(["mario.docx", "rossi_cert.pdf"]);
  });

  it("tratta un singolo file come archivio di un elemento", () => {
    const { files, isZip } = extractFiles(Buffer.from("contenuto"), "socio/certificato.pdf");
    expect(isZip).toBe(false);
    expect([...files.keys()]).toEqual(["certificato.pdf"]);
  });

  it("rifiuta uno ZIP troppo grande da decomprimere", () => {
    const big = new Uint8Array(81 * 1024 * 1024);
    const zip = zipSync({ "grande.pdf": big });
    expect(() => extractFiles(Buffer.from(zip), "grande.zip")).toThrow(/troppo grande/i);
  }, 30_000);
});

describe("pickFile", () => {
  const files = new Map([["rossi_cert.pdf", { name: "Rossi_cert.pdf", data: Buffer.from("x") }]]);

  it("trova il file ignorando maiuscole e percorso", () => {
    expect(pickFile(files, "Rossi_Cert.PDF")?.name).toBe("Rossi_cert.pdf");
    expect(pickFile(files, "certificati/rossi_cert.pdf")?.name).toBe("Rossi_cert.pdf");
  });

  it("restituisce null per riferimenti vuoti o assenti", () => {
    expect(pickFile(files, "")).toBeNull();
    expect(pickFile(files, "mancante.pdf")).toBeNull();
  });
});

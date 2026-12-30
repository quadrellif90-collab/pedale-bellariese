import { describe, expect, it } from "vitest";
import {
  EXPENSE_RECEIPT_ACCEPT,
  EXPENSE_RECEIPT_MAX_BYTES,
  buildExpenseReceiptFileName,
  validateExpenseReceiptFile,
} from "../src/lib/expense-receipt";

describe("ricevute spese: validazione di tipo e dimensione", () => {
  it("accetta PDF, JPG e PNG con MIME coerente o assente", () => {
    expect(EXPENSE_RECEIPT_ACCEPT).toContain(".pdf");
    expect(validateExpenseReceiptFile({ name: "fattura.pdf", type: "application/pdf", size: 1024 })).toEqual({
      ok: true,
      error: "",
      mime: "application/pdf",
      extension: "pdf",
    });
    expect(validateExpenseReceiptFile({ name: "Fattura.JPEG", type: "image/jpeg", size: 2048 })).toMatchObject({
      ok: true,
      mime: "image/jpeg",
      extension: "jpg",
    });
    expect(validateExpenseReceiptFile({ name: "scontrino.png", type: "image/png", size: 512 })).toEqual({
      ok: true,
      error: "",
      mime: "image/png",
      extension: "png",
    });
    expect(validateExpenseReceiptFile({ name: "fattura.pdf", type: "", size: 100 })).toMatchObject({
      ok: true,
      mime: "application/pdf",
    });
    expect(validateExpenseReceiptFile({ name: "foto.jpg", type: "application/octet-stream", size: 100 })).toMatchObject({
      ok: true,
      mime: "image/jpeg",
    });
    expect(validateExpenseReceiptFile({ name: "foto.jpg", type: "image/jpg", size: 100 })).toMatchObject({
      ok: true,
      mime: "image/jpeg",
    });
    expect(
      validateExpenseReceiptFile({ name: "bordo.pdf", type: "application/pdf", size: EXPENSE_RECEIPT_MAX_BYTES }),
    ).toMatchObject({ ok: true });
  });

  it("rifiuta formati non supportati, MIME incoerenti, file vuoti e troppo grandi", () => {
    expect(validateExpenseReceiptFile({ name: "documento.docx", type: "application/msword", size: 100 })).toEqual({
      ok: false,
      error: "Formato non supportato: carica un PDF, JPG o PNG.",
      mime: "",
      extension: "",
    });
    expect(validateExpenseReceiptFile({ name: "foto.webp", type: "image/webp", size: 100 })).toMatchObject({
      ok: false,
      error: "Formato non supportato: carica un PDF, JPG o PNG.",
    });
    expect(validateExpenseReceiptFile({ name: "senza-estensione", size: 100 })).toMatchObject({ ok: false });
    expect(validateExpenseReceiptFile({ name: "fattura.pdf", type: "image/png", size: 100 })).toEqual({
      ok: false,
      error: "Il tipo di file non corrisponde all'estensione.",
      mime: "",
      extension: "",
    });
    expect(validateExpenseReceiptFile({ name: "fattura.pdf", type: "text/plain", size: 100 })).toMatchObject({
      ok: false,
      error: "Formato non supportato: carica un PDF, JPG o PNG.",
    });
    expect(validateExpenseReceiptFile({ name: "fattura.pdf", type: "application/pdf", size: 0 })).toMatchObject({
      ok: false,
      error: "Il file è vuoto.",
    });
    expect(validateExpenseReceiptFile({ name: "fattura.pdf", type: "application/pdf" })).toMatchObject({
      ok: false,
      error: "Il file è vuoto.",
    });
    expect(
      validateExpenseReceiptFile({ name: "fattura.pdf", type: "application/pdf", size: EXPENSE_RECEIPT_MAX_BYTES + 1 }),
    ).toMatchObject({ ok: false, error: "Il file supera il limite di 10 MB." });
  });
});

describe("ricevute spese: composizione del nome file", () => {
  it("compone un nome leggibile con data, descrizione ed estensione normalizzata", () => {
    expect(
      buildExpenseReceiptFileName({
        date: "2026-03-10",
        description: "Quota federale 2026",
        originalName: "Fattura PDF.PDF",
      }),
    ).toBe("ricevuta-2026-03-10-quota-federale-2026.pdf");
    expect(
      buildExpenseReceiptFileName({
        date: "2026-01-05",
        description: "Assicurazione & Città!",
        originalName: "polizza.JPEG",
      }),
    ).toBe("ricevuta-2026-01-05-assicurazione-citta.jpg");
    expect(
      buildExpenseReceiptFileName({
        date: "2026-02-01",
        description: "   ",
        originalName: "Scansione Fattura 12.JPG",
      }),
    ).toBe("ricevuta-2026-02-01-scansione-fattura-12.jpg");
  });

  it("gestisce dati mancanti o non validi e nomi sempre sicuri", () => {
    expect(buildExpenseReceiptFileName({ originalName: "x.png" })).toBe("ricevuta-x.png");
    expect(buildExpenseReceiptFileName({ date: "non-valida", originalName: ".pdf" })).toBe("ricevuta-spesa.pdf");
    expect(buildExpenseReceiptFileName({ description: "Solo descrizione", originalName: "file.pdf" })).toBe(
      "ricevuta-solo-descrizione.pdf",
    );
    expect(buildExpenseReceiptFileName({ description: "Spesa", originalName: "file.docx" })).toBe("");
    expect(buildExpenseReceiptFileName({ description: "Spesa", originalName: "senza-estensione" })).toBe("");
    expect(buildExpenseReceiptFileName()).toBe("");
    const longName = buildExpenseReceiptFileName({
      date: "2026-03-10",
      description: "Descrizione molto lunga con caratteri accentati e simboli vari § à è ì ò ù " + "x".repeat(150),
      originalName: "fattura.pdf",
    });
    expect(longName).toMatch(/^[a-z0-9.-]+\.pdf$/);
    expect(longName.length).toBeLessThanOrEqual(125);
  });
});

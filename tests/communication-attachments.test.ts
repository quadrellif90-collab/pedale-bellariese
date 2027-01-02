import { describe, expect, it } from "vitest";
import {
  COMMUNICATION_ATTACHMENT_MAX_BYTES,
  COMMUNICATION_ATTACHMENT_MAX_COUNT,
  cleanAttachmentName,
  communicationAttachmentSizeLabel,
  communicationAttachmentUrl,
  emailAttachmentsHtml,
  emailAttachmentsText,
  normalizeCommunicationAttachmentIds,
  normalizeCommunicationAttachmentRefs,
  orphanCommunicationAttachments,
  validateCommunicationAttachmentFile,
} from "../src/lib/communication-attachments";
import { emailContent, emailLayout } from "../src/lib/notifications";

const KEY_A = "media/1766200000000-123e4567-e89b-42d3-a456-426614174000-avviso-soci.pdf";
const KEY_B = "media/1766200000001-123e4567-e89b-42d3-a456-426614174000-modulo.pdf";
const KEY_C = "media/1766200000002-123e4567-e89b-42d3-a456-426614174000-calendario.pdf";

describe("allegati PDF delle comunicazioni: validazione", () => {
  it("accetta un PDF entro 10 MB e normalizza nome, tipo e dimensione", () => {
    const result = validateCommunicationAttachmentFile({
      name: "avviso-soci.pdf",
      type: "application/pdf",
      size: 2 * 1024 * 1024,
    });
    expect(result).toEqual({
      ok: true,
      error: "",
      mime: "application/pdf",
      name: "avviso-soci.pdf",
      sizeBytes: 2 * 1024 * 1024,
    });
    expect(validateCommunicationAttachmentFile({ name: "Avviso.PDF", type: "", size: 1024 }).ok).toBe(true);
    expect(validateCommunicationAttachmentFile({ name: "Avviso.pdf", type: "application/octet-stream", size: 1024 }).ok).toBe(true);
    expect(validateCommunicationAttachmentFile({ name: "Avviso.pdf", type: "application/pdf; charset=binary", size: 10.7 }).sizeBytes).toBe(10);
    expect(COMMUNICATION_ATTACHMENT_MAX_COUNT).toBe(3);
    expect(COMMUNICATION_ATTACHMENT_MAX_BYTES).toBe(10 * 1024 * 1024);
  });

  it("rifiuta formati diversi, MIME incoerenti, file vuoti e oltre 10 MB", () => {
    expect(validateCommunicationAttachmentFile({ name: "foto.jpg", type: "image/jpeg", size: 1000 }).ok).toBe(false);
    expect(validateCommunicationAttachmentFile({ name: "documento.pdf", type: "image/png", size: 1000 }).error).toContain("PDF");
    expect(validateCommunicationAttachmentFile({ name: "documento.pdf", type: "application/pdf", size: 0 }).error).toBe("Il file è vuoto.");
    expect(validateCommunicationAttachmentFile({ name: "documento.pdf", type: "application/pdf" }).ok).toBe(false);
    const tooBig = validateCommunicationAttachmentFile({
      name: "documento.pdf",
      type: "application/pdf",
      size: COMMUNICATION_ATTACHMENT_MAX_BYTES + 1,
    });
    expect(tooBig.ok).toBe(false);
    expect(tooBig.error).toBe("Il documento supera il limite di 10 MB.");
    expect(validateCommunicationAttachmentFile({}).ok).toBe(false);
  });

  it("pulisce il nome del documento senza cartelle, virgolette né caratteri di controllo", () => {
    expect(cleanAttachmentName("C:\\Users\\club\\avviso \"soci\"\n.pdf")).toBe("avviso soci .pdf");
    expect(cleanAttachmentName("")).toBe("documento.pdf");
    expect(cleanAttachmentName(`${"a".repeat(200)}.pdf`)).toHaveLength(140);
    expect(cleanAttachmentName(`${"a".repeat(200)}.pdf`).endsWith(".pdf")).toBe(true);
  });
});

describe("allegati PDF delle comunicazioni: riferimenti e link", () => {
  it("costruisce il link di download da /api/media con baseUrl assoluto o relativo", () => {
    expect(communicationAttachmentUrl("https://esempio.it/", KEY_A)).toBe(
      "https://esempio.it/api/media?fileId=media%2F1766200000000-123e4567-e89b-42d3-a456-426614174000-avviso-soci.pdf",
    );
    expect(communicationAttachmentUrl("", KEY_A)).toBe(
      "/api/media?fileId=media%2F1766200000000-123e4567-e89b-42d3-a456-426614174000-avviso-soci.pdf",
    );
    expect(communicationAttachmentUrl("https://esempio.it", "documents/1766200000000-123e4567-e89b-42d3-a456-426614174000-avviso.pdf")).toBe("");
    expect(communicationAttachmentUrl("", "")).toBe("");
  });

  it("normalizza i riferimenti salvati sulla comunicazione: massimo tre, unici, privati documents/ o legacy media/", () => {
    const refs = normalizeCommunicationAttachmentRefs([
      { fileId: KEY_A, name: "Avviso soci.pdf", sizeBytes: 1200 },
      { fileId: KEY_A, name: "Duplicato.pdf", sizeBytes: 999 },
      { fileId: "documents/1766200000000-123e4567-e89b-42d3-a456-426614174000-privato.pdf", name: "Privato.pdf", sizeBytes: 500 },
      { fileId: KEY_B, name: "Modulo.pdf", sizeBytes: "2300" },
      { fileId: KEY_C, name: "Calendario.pdf", sizeBytes: 3400 },
      { fileId: " media/1766200000003-123e4567-e89b-42d3-a456-426614174000-quarto.pdf ", name: "Quarto.pdf", sizeBytes: 4500 },
    ]);
    expect(refs).toEqual([
      { fileId: KEY_A, name: "Avviso soci.pdf", sizeBytes: 1200 },
      { fileId: "documents/1766200000000-123e4567-e89b-42d3-a456-426614174000-privato.pdf", name: "Privato.pdf", sizeBytes: 500 },
      { fileId: KEY_B, name: "Modulo.pdf", sizeBytes: 2300 },
    ]);
    expect(normalizeCommunicationAttachmentRefs(null)).toEqual([]);
    expect(normalizeCommunicationAttachmentRefs("non-array")).toEqual([]);
  });

  it("normalizza gli id degli allegati selezionati senza duplicati", () => {
    expect(normalizeCommunicationAttachmentIds(["a", " b ", "a", "", null, "c"])).toEqual(["a", "b", "c"]);
    expect(normalizeCommunicationAttachmentIds("unico")).toEqual(["unico"]);
    expect(normalizeCommunicationAttachmentIds(undefined)).toEqual([]);
  });

  it("individua gli allegati orfani, non referenziati dalle comunicazioni", () => {
    const attachments = [
      { id: "a", fileId: KEY_A },
      { id: "b", fileId: KEY_B },
      { id: "c", fileId: KEY_C },
      { id: "d", fileId: "" },
    ];
    const messages = [
      { id: "m1", attachments: [{ fileId: KEY_A, name: "Avviso.pdf", sizeBytes: 100 }] },
      { id: "m2", attachments: JSON.stringify([{ fileId: KEY_B, name: "Modulo.pdf", sizeBytes: 200 }]) },
    ];
    expect(orphanCommunicationAttachments(attachments, messages).map((item) => item.id)).toEqual(["c"]);
    expect(orphanCommunicationAttachments(attachments, []).map((item) => item.id)).toEqual(["a", "b", "c"]);
    expect(orphanCommunicationAttachments(attachments, [{ attachments: "non-json" }]).map((item) => item.id)).toEqual(["a", "b", "c"]);
  });

  it("formatta la dimensione del documento", () => {
    expect(communicationAttachmentSizeLabel(1024)).toBe("1 kB");
    expect(communicationAttachmentSizeLabel(2.5 * 1024 * 1024)).toBe("2.5 MB");
    expect(communicationAttachmentSizeLabel(0)).toBe("");
  });
});

describe("allegati PDF delle comunicazioni: email e anteprima", () => {
  it("compone il blocco HTML con nome escapato, dimensione e link di download", () => {
    const html = emailAttachmentsHtml(
      [
        { fileId: KEY_A, name: "Avviso <soci> & amici.pdf", sizeBytes: 2048 },
        { fileId: KEY_B, name: "Modulo.pdf", sizeBytes: 1200 },
      ],
      "https://esempio.it",
    );
    expect(html).toContain("Documenti allegati");
    expect(html).toContain('href="https://esempio.it/api/media?fileId=media%2F1766200000000-123e4567-e89b-42d3-a456-426614174000-avviso-soci.pdf"');
    expect(html).toContain("Avviso &lt;soci&gt; &amp; amici.pdf");
    expect(html).toContain("2 kB");
    expect(html).toContain("Modulo.pdf");
    expect(emailAttachmentsHtml([], "https://esempio.it")).toBe("");
  });

  it("compone il testo semplice degli allegati", () => {
    const text = emailAttachmentsText([{ fileId: KEY_A, name: "Avviso.pdf", sizeBytes: 100 }], "https://esempio.it");
    expect(text).toContain("Documenti allegati:");
    expect(text).toContain("- Avviso.pdf: https://esempio.it/api/media?fileId=");
    expect(emailAttachmentsText([], "https://esempio.it")).toBe("");
  });

  it("emailContent ed emailLayout mostrano gli allegati solo quando presenti", () => {
    const attachments = [{ fileId: KEY_A, name: "Avviso soci.pdf", sizeBytes: 2048 }];
    const content = emailContent({ title: "Avviso", bodyMd: "Ciao a tutti", baseUrl: "https://esempio.it", attachments });
    expect(content).toContain("Documenti allegati");
    expect(content).toContain("Avviso soci.pdf");
    expect(content).toContain("https://esempio.it/api/media?fileId=");
    const layout = emailLayout({ title: "Avviso", bodyMd: "Ciao", baseUrl: "https://esempio.it/", attachments });
    expect(layout).toContain("Documenti allegati");
    const plain = emailContent({ title: "Avviso", bodyMd: "Ciao a tutti" });
    expect(plain).not.toContain("Documenti allegati");
  });
});

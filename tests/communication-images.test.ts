import { describe, expect, it } from "vitest";
import {
  EMAIL_IMAGE_MAX_SIDE,
  EMAIL_IMAGE_TARGET_BYTES,
  cleanImageAlt,
  communicationImageMarkdown,
  imageMarkdown,
  orphanCommunicationImages,
  scaledImageSize,
} from "../src/lib/communication-images";
import { emailContent, emailLayout } from "../src/lib/notifications";
import { markdownToText, renderMarkdown } from "../src/lib/utils";

describe("immagini nelle comunicazioni: ridimensionamento", () => {
  it("scala mantenendo le proporzioni e il lato massimo", () => {
    expect(scaledImageSize(2400, 1600)).toEqual({ width: 1200, height: 800 });
    expect(scaledImageSize(800, 2000)).toEqual({ width: 480, height: 1200 });
    expect(scaledImageSize(600, 400)).toEqual({ width: 600, height: 400 });
    expect(scaledImageSize(2000, 1000, 800)).toEqual({ width: 800, height: 400 });
    expect(scaledImageSize(0, 100)).toEqual({ width: 0, height: 0 });
    expect(EMAIL_IMAGE_MAX_SIDE).toBe(1200);
    expect(EMAIL_IMAGE_TARGET_BYTES).toBeLessThan(1024 * 1024);
  });
});

describe("immagini nelle comunicazioni: Markdown e testi", () => {
  it("pulisce il testo alternativo e prepara il Markdown dell'immagine", () => {
    expect(cleanImageAlt("  Maglia [nuova]\n del club ")).toBe("Maglia nuova del club");
    expect(cleanImageAlt("")).toBe("Immagine");
    expect(cleanImageAlt("x".repeat(200))).toHaveLength(140);
    expect(imageMarkdown("Maglia [blu]", "https://esempio.it/a.jpg")).toBe("![Maglia blu](https://esempio.it/a.jpg)");
  });

  it("costruisce il Markdown con URL assoluto di /api/media", () => {
    expect(communicationImageMarkdown("Foto", "https://esempio.it/", "media/123-abc-foto.jpg")).toBe(
      "![Foto](https://esempio.it/api/media?fileId=media%2F123-abc-foto.jpg)",
    );
    expect(communicationImageMarkdown("Foto", "", "media/123-foto.jpg")).toBe("![Foto](/api/media?fileId=media%2F123-foto.jpg)");
    expect(communicationImageMarkdown("Foto", "https://esempio.it", "")).toBe("");
  });

  it("individua le immagini orfane, non citate in comunicazioni o template", () => {
    const images = [
      { id: "a", fileId: "media/1-aaa-maglia.jpg" },
      { id: "b", fileId: "media/2-bbb-pantalone.jpg" },
      { id: "c", fileId: "media/3-ccc-orfana.jpg" },
      { id: "d", fileId: "" },
    ];
    const bodies = [
      "Ciao ![Maglia](https://esempio.it/api/media?fileId=media%2F1-aaa-maglia.jpg)",
      "![Pantalone](/api/media?fileId=media/2-bbb-pantalone.jpg)",
    ];
    expect(orphanCommunicationImages(images, bodies).map((img) => img.id)).toEqual(["c"]);
    expect(orphanCommunicationImages(images, []).map((img) => img.id)).toEqual(["a", "b", "c"]);
  });
});

describe("Markdown con immagini e link assoluti", () => {
  it("rende le immagini con testo alternativo e i link relativi", () => {
    const html = renderMarkdown("Ciao\n\n![Maglia ufficiale](/api/media?fileId=media%2F1-aaa.jpg)\n\n[Vedi evento](/eventi)");
    expect(html).toContain('<img src="/api/media?fileId=media%2F1-aaa.jpg" alt="Maglia ufficiale">');
    expect(html).toContain('<a href="/eventi">Vedi evento</a>');
  });

  it("con baseUrl rende assoluti immagini e link per l'email", () => {
    const html = renderMarkdown("![Maglia](/api/media?fileId=media%2F1-aaa.jpg) e [link](/eventi)\n\n![Esterna](https://cdn.example.it/a.jpg)", {
      baseUrl: "https://esempio.it/",
    });
    expect(html).toContain('<img src="https://esempio.it/api/media?fileId=media%2F1-aaa.jpg" alt="Maglia"');
    expect(html).toContain('href="https://esempio.it/eventi"');
    expect(html).toContain('src="https://cdn.example.it/a.jpg"');
    expect(html).toContain("max-width:100%");
  });

  it("mette un testo alternativo anche se manca e scarta sorgenti non sicure", () => {
    expect(renderMarkdown("![](/api/media?fileId=x)")).toContain('alt="Immagine"');
    expect(renderMarkdown("![x](javascript:foo)")).toBe("<p>x</p>");
  });

  it("nel testo semplice l'immagine diventa testo alternativo e URL", () => {
    expect(markdownToText("![Maglia](https://esempio.it/api/media?fileId=a)")).toBe("Maglia (https://esempio.it/api/media?fileId=a)");
  });
});

describe("anteprima e layout dell'email con immagini", () => {
  const bodyMd = "Ciao soci,\n\n![Maglia del club](/api/media?fileId=media%2F1-aaa.jpg)\n\n[Iscriviti](/eventi)";

  it("emailLayout include il documento completo con immagini e link assoluti", () => {
    const html = emailLayout({ title: "Nuova maglia", bodyMd, baseUrl: "https://esempio.it" });
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('<img src="https://esempio.it/api/media?fileId=media%2F1-aaa.jpg" alt="Maglia del club"');
    expect(html).toContain('href="https://esempio.it/eventi"');
  });

  it("emailContent è il frammento mostrato nell'anteprima del composer", () => {
    const content = emailContent({ title: "Nuova maglia", bodyMd, baseUrl: "https://esempio.it/" });
    expect(content.startsWith("<table")).toBe(true);
    expect(content).toContain("Nuova maglia");
    expect(content).toContain('src="https://esempio.it/api/media?fileId=media%2F1-aaa.jpg"');
    expect(content).not.toContain("<!doctype html>");
  });

  it("mostra il link di disiscrizione solo quando serve", () => {
    expect(emailContent({ title: "T", bodyMd: "Testo", unsubscribeUrl: "https://esempio.it/disiscrizione" })).toContain("Disiscriviti");
    expect(emailContent({ title: "T", bodyMd: "Testo" })).not.toContain("Disiscriviti");
  });
});

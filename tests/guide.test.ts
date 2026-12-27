import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  GUIDE_DEFAULT_TITLE,
  GUIDE_MAX_LENGTH,
  buildLlmsTxt,
  parseGuideMarkdown,
  validateGuideMarkdown,
} from "../src/lib/guide";

const SAMPLE = `# Guida del gestionale

Introduzione con **grassetto** e un link [al sito](https://esempio.it).

## Soci

Istruzioni per i soci.

### Coda di approvazione

- Approva e attiva.

## Certificati

Istruzioni per i certificati.

## Soci

Seconda sezione con lo stesso titolo.`;

describe("guida del gestionale", () => {
  it("legge titolo, introduzione e sezioni con id univoci", () => {
    const guide = parseGuideMarkdown(SAMPLE);
    expect(guide.title).toBe("Guida del gestionale");
    expect(guide.intro).toContain("Introduzione con **grassetto**");
    expect(guide.sections.map((section) => section.title)).toEqual(["Soci", "Certificati", "Soci"]);
    expect(guide.sections.map((section) => section.id)).toEqual(["soci", "certificati", "soci-2"]);
    expect(guide.sections[0].markdown).toContain("### Coda di approvazione");
    expect(guide.sections[0].markdown).toContain("- Approva e attiva.");
    expect(guide.sections[1].markdown).toBe("Istruzioni per i certificati.");
  });

  it("usa il titolo predefinito con Markdown vuoto o senza titolo", () => {
    expect(parseGuideMarkdown("")).toEqual({ title: GUIDE_DEFAULT_TITLE, intro: "", sections: [] });
    const noTitle = parseGuideMarkdown("Testo introduttivo\n\n## Eventi\nContenuto eventi");
    expect(noTitle.title).toBe(GUIDE_DEFAULT_TITLE);
    expect(noTitle.intro).toBe("Testo introduttivo");
    expect(noTitle.sections).toEqual([{ id: "eventi", title: "Eventi", markdown: "Contenuto eventi" }]);
  });

  it("valida il Markdown prima del salvataggio", () => {
    expect(validateGuideMarkdown("")).toEqual({ ok: false, error: "Testo della guida mancante." });
    expect(validateGuideMarkdown("Solo introduzione")).toMatchObject({ ok: false });
    expect(validateGuideMarkdown("x".repeat(GUIDE_MAX_LENGTH + 1))).toMatchObject({ ok: false });
    const valid = validateGuideMarkdown("# Guida\r\n\r\n## Soci\r\nTesto soci.\r\n");
    expect(valid).toEqual({ ok: true, markdown: "# Guida\n\n## Soci\nTesto soci." });
  });

  it("compone llms.txt con sezioni e link in testo semplice", () => {
    const guide = parseGuideMarkdown(SAMPLE);
    const llms = buildLlmsTxt({ guide, baseUrl: "https://club.example/", clubName: "Club Test" });
    expect(llms).toContain("# Club Test – Guida del gestionale");
    expect(llms).toContain("Introduzione con grassetto");
    expect(llms).toContain("## Sezioni");
    expect(llms).toContain("- Soci: https://club.example/guida#soci");
    expect(llms).toContain("- Certificati: https://club.example/guida#certificati");
    expect(llms).toContain("- Soci: https://club.example/guida#soci-2");
    expect(llms).toContain("- Guida completa: https://club.example/guida");
    expect(llms).toContain("- Sito del club: https://club.example");
    expect(llms).toContain("- Area soci: https://club.example/login");
    expect(llms).toContain("- Gestionale: https://club.example/gestione");
    expect(llms.endsWith("\n")).toBe(true);

    const empty = buildLlmsTxt({ baseUrl: "https://club.example" });
    expect(empty).toContain("- Guida completa: https://club.example/guida");
    const relative = buildLlmsTxt({ guide });
    expect(relative).toContain("- Soci: /guida#soci");
    expect(relative).toContain("- Sito del club: /");
  });

  it("il file content/guida.md copre soci, certificati, quote, eventi, vestiario e comunicazioni", () => {
    const markdown = readFileSync(path.join(process.cwd(), "content", "guida.md"), "utf8");
    const guide = parseGuideMarkdown(markdown);
    expect(guide.title).toBe("Guida del gestionale");
    expect(guide.intro).toContain("Pedale Bellariese");
    expect(guide.sections.map((section) => section.id)).toEqual([
      "soci",
      "certificati",
      "quote",
      "eventi",
      "vestiario",
      "comunicazioni",
    ]);
    expect(guide.sections.every((section) => section.markdown.length > 40)).toBe(true);
    expect(validateGuideMarkdown(markdown)).toMatchObject({ ok: true });
  });
});

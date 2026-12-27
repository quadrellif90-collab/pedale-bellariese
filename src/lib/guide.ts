/**
 * Guida pubblica del gestionale e file /llms.txt: funzioni pure per leggere il
 * Markdown della guida (titolo, introduzione e sezioni con id per l'indice),
 * validare il testo prima del salvataggio e comporre llms.txt con l'elenco di
 * sezioni e link in testo semplice. Nessun accesso a file o Firestore.
 */

import { markdownToText, slugify } from "./utils";

export const GUIDE_DEFAULT_TITLE = "Guida del gestionale";
export const GUIDE_MAX_LENGTH = 200000;

export type GuideSection = {
  id: string;
  title: string;
  markdown: string;
};

export type GuideDocument = {
  title: string;
  intro: string;
  sections: GuideSection[];
};

/** Scompone il Markdown della guida in titolo, introduzione e sezioni (##). */
export function parseGuideMarkdown(markdown: any): GuideDocument {
  const lines = String(markdown ?? "").replace(/\r\n?/g, "\n").split("\n");
  let title = "";
  const introLines: string[] = [];
  const rawSections: Array<{ title: string; lines: string[] }> = [];
  let current: { title: string; lines: string[] } | null = null;

  for (const rawLine of lines) {
    const line = rawLine;
    const trimmed = line.trim();
    if (!title && !current && rawSections.length === 0 && /^#\s+/.test(trimmed)) {
      title = trimmed.replace(/^#\s+/, "").trim();
      continue;
    }
    const heading = trimmed.match(/^##\s+(.+)$/);
    if (heading) {
      if (current) rawSections.push(current);
      current = { title: heading[1].trim(), lines: [] };
      continue;
    }
    if (current) current.lines.push(line);
    else introLines.push(line);
  }
  if (current) rawSections.push(current);

  const used = new Set<string>();
  const sections: GuideSection[] = rawSections.map((section, index) => {
    const sectionTitle = section.title || `Sezione ${index + 1}`;
    const base = slugify(sectionTitle) || `sezione-${index + 1}`;
    let id = base;
    let suffix = 2;
    while (used.has(id)) {
      id = `${base}-${suffix}`;
      suffix += 1;
    }
    used.add(id);
    return { id, title: sectionTitle, markdown: section.lines.join("\n").trim() };
  });

  return {
    title: title || GUIDE_DEFAULT_TITLE,
    intro: introLines.join("\n").trim(),
    sections,
  };
}

export type GuideValidationResult =
  | { ok: true; markdown: string }
  | { ok: false; error: string };

/** Normalizza e valida il Markdown della guida prima del salvataggio. */
export function validateGuideMarkdown(input: any): GuideValidationResult {
  const markdown = String(input ?? "").replace(/\r\n?/g, "\n").trim();
  if (!markdown) return { ok: false, error: "Testo della guida mancante." };
  if (markdown.length > GUIDE_MAX_LENGTH) {
    return { ok: false, error: `La guida è troppo lunga (massimo ${GUIDE_MAX_LENGTH} caratteri).` };
  }
  const document = parseGuideMarkdown(markdown);
  if (!document.sections.length) {
    return { ok: false, error: "Aggiungi almeno una sezione con un titolo ## (per esempio ## Soci)." };
  }
  return { ok: true, markdown };
}

export type LlmsTxtInput = {
  guide?: GuideDocument;
  baseUrl?: string;
  clubName?: string;
};

/** Compone /llms.txt: elenco in testo semplice delle sezioni della guida e dei link utili. */
export function buildLlmsTxt(input: LlmsTxtInput = {}): string {
  const guide = input.guide || { title: GUIDE_DEFAULT_TITLE, intro: "", sections: [] };
  const base = String(input.baseUrl ?? "").trim().replace(/\/+$/, "");
  const clubName = String(input.clubName ?? "").trim() || "Pedale Bellariese";
  const guideUrl = (anchor = "") => `${base}/guida${anchor ? `#${anchor}` : ""}`;
  const lines: string[] = [`# ${clubName} – ${guide.title}`, ""];
  const intro = markdownToText(guide.intro)
    .split("\n")
    .map((line) => line.trim())
    .find(Boolean);
  if (intro) {
    lines.push(intro, "");
  }
  lines.push("## Sezioni");
  if (guide.sections.length) {
    for (const section of guide.sections) {
      lines.push(`- ${section.title}: ${guideUrl(section.id)}`);
    }
  } else {
    lines.push(`- Guida completa: ${guideUrl()}`);
  }
  lines.push(
    "",
    "## Link utili",
    `- Guida completa: ${guideUrl()}`,
    `- Sito del club: ${base || "/"}`,
    `- Area soci: ${base}/login`,
    `- Gestionale: ${base}/gestione`,
  );
  return `${lines.join("\n").trimEnd()}\n`;
}

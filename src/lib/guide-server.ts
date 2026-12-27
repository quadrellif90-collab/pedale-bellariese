import "server-only";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  parseGuideMarkdown,
  validateGuideMarkdown,
  type GuideDocument,
} from "./guide";

/** Unico file Markdown della guida, letto e salvato lato server. */
const GUIDE_PATH = path.join(process.cwd(), "content", "guida.md");

export async function readGuideMarkdown(): Promise<string> {
  try {
    return await readFile(GUIDE_PATH, "utf8");
  } catch {
    return "";
  }
}

export async function loadGuideDocument(): Promise<GuideDocument> {
  return parseGuideMarkdown(await readGuideMarkdown());
}

export type SaveGuideResult =
  | { ok: true; markdown: string; document: GuideDocument }
  | { ok: false; error: string };

export async function saveGuideMarkdown(input: any): Promise<SaveGuideResult> {
  const validated = validateGuideMarkdown(input);
  if (validated.ok === false) return validated;
  await writeFile(GUIDE_PATH, `${validated.markdown}\n`, "utf8");
  return { ok: true, markdown: validated.markdown, document: parseGuideMarkdown(validated.markdown) };
}

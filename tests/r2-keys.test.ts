import { describe, expect, it } from "vitest";
import {
  isR2DocumentKey,
  isR2MediaKey,
  mediaUrlForR2Key,
  safeR2Filename,
} from "../src/lib/r2-keys";

const MEDIA_KEY = "media/1766200000000-123e4567-e89b-42d3-a456-426614174000-cover.jpg";
const DOCUMENT_KEY = "documents/1766200000000-123e4567-e89b-42d3-a456-426614174000-certificato.pdf";

describe("R2 object keys", () => {
  it("accetta solo chiavi media generate nel namespace pubblico", () => {
    expect(isR2MediaKey(MEDIA_KEY)).toBe(true);
    expect(isR2MediaKey(DOCUMENT_KEY)).toBe(false);
    expect(isR2MediaKey("media/../../documents/certificato.pdf")).toBe(false);
    expect(isR2MediaKey("old-firebase-object-id")).toBe(false);
  });

  it("accetta solo chiavi documento generate nel namespace privato", () => {
    expect(isR2DocumentKey(DOCUMENT_KEY)).toBe(true);
    expect(isR2DocumentKey(MEDIA_KEY)).toBe(false);
    expect(isR2DocumentKey("documents/../../media/cover.png")).toBe(false);
  });

  it("genera un URL same-origin solo per chiavi media valide", () => {
    expect(mediaUrlForR2Key(MEDIA_KEY)).toBe(`/api/media?fileId=${encodeURIComponent(MEDIA_KEY)}`);
    expect(mediaUrlForR2Key(DOCUMENT_KEY)).toBe("");
  });

  it("rimuove i percorsi e i caratteri non ammessi dai nomi file", () => {
    expect(safeR2Filename("../../documento riservato.pdf")).toBe("documento riservato.pdf");
  });
});

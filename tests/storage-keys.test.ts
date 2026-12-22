import { describe, expect, it } from "vitest";
import {
  isStoredDocumentKey,
  isStoredMediaKey,
  mediaUrlForKey,
  safeStoredFilename,
} from "../src/lib/storage-keys";

const MEDIA_KEY = "media/1766200000000-123e4567-e89b-42d3-a456-426614174000-cover.jpg";
const DOCUMENT_KEY = "documents/1766200000000-123e4567-e89b-42d3-a456-426614174000-certificato.pdf";

describe("chiavi degli oggetti", () => {
  it("accetta solo chiavi media generate nel namespace pubblico", () => {
    expect(isStoredMediaKey(MEDIA_KEY)).toBe(true);
    expect(isStoredMediaKey(DOCUMENT_KEY)).toBe(false);
    expect(isStoredMediaKey("media/../../documents/certificato.pdf")).toBe(false);
    expect(isStoredMediaKey("old-firebase-object-id")).toBe(false);
  });

  it("accetta solo chiavi documento generate nel namespace privato", () => {
    expect(isStoredDocumentKey(DOCUMENT_KEY)).toBe(true);
    expect(isStoredDocumentKey(MEDIA_KEY)).toBe(false);
    expect(isStoredDocumentKey("documents/../../media/cover.png")).toBe(false);
  });

  it("genera un URL same-origin solo per chiavi media valide", () => {
    expect(mediaUrlForKey(MEDIA_KEY)).toBe(`/api/media?fileId=${encodeURIComponent(MEDIA_KEY)}`);
    expect(mediaUrlForKey(DOCUMENT_KEY)).toBe("");
  });

  it("rimuove i percorsi e i caratteri non ammessi dai nomi file", () => {
    expect(safeStoredFilename("../../documento riservato.pdf")).toBe("documento riservato.pdf");
  });
});

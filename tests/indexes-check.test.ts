import { describe, expect, it } from "vitest";
import { compareIndexes, indexSignature, parseWantedIndexes } from "../src/lib/indexes-check";

const SAMPLE = JSON.stringify({
  indexes: [
    { collectionGroup: "members", queryScope: "COLLECTION", fields: [{ fieldPath: "email", order: "ASCENDING" }] },
    {
      collectionGroup: "members",
      queryScope: "COLLECTION",
      fields: [
        { fieldPath: "status", order: "ASCENDING" },
        { fieldPath: "createdAt", order: "DESCENDING" },
      ],
    },
    {
      collectionGroup: "events",
      queryScope: "COLLECTION",
      fields: [
        { fieldPath: "status", order: "ASCENDING" },
        { fieldPath: "startAt", order: "ASCENDING" },
      ],
    },
  ],
});

describe("parseWantedIndexes", () => {
  it("tiene solo gli indici composti (i campi singoli li crea Firestore da solo)", () => {
    const { wanted, error } = parseWantedIndexes(SAMPLE);
    expect(error).toBe("");
    expect(wanted).toHaveLength(2);
    expect(wanted[0].label).toBe("members (status+createdAt)");
    expect(wanted[1].label).toBe("events (status+startAt)");
  });

  it("segnala un file non valido o non leggibile", () => {
    expect(parseWantedIndexes("{").error).toContain("JSON");
    expect(parseWantedIndexes(undefined).error).toContain("non leggibile");
    expect(parseWantedIndexes("{}").wanted).toEqual([]);
  });
});

describe("compareIndexes", () => {
  const { wanted } = parseWantedIndexes(SAMPLE);

  it("conta pronti solo gli indici READY e segnala gli altri", () => {
    const result = compareIndexes(wanted, [
      {
        collectionGroup: "members",
        signature: indexSignature({
          queryScope: "COLLECTION",
          fields: [
            { fieldPath: "status", order: "ASCENDING" },
            { fieldPath: "createdAt", order: "DESCENDING" },
          ],
        }),
        ready: true,
      },
      {
        collectionGroup: "events",
        signature: indexSignature({
          queryScope: "COLLECTION",
          fields: [
            { fieldPath: "status", order: "ASCENDING" },
            { fieldPath: "startAt", order: "ASCENDING" },
          ],
        }),
        ready: false,
      },
    ]);
    expect(result.expected).toBe(2);
    expect(result.ready).toBe(1);
    expect(result.pending).toEqual(["events (status+startAt)"]);
  });

  it("ignora il campo __name__ che Firestore aggiunge alla fine", () => {
    const result = compareIndexes(wanted, [
      {
        collectionGroup: "members",
        signature: indexSignature({
          queryScope: "COLLECTION",
          fields: [
            { fieldPath: "status", order: "ASCENDING" },
            { fieldPath: "createdAt", order: "DESCENDING" },
            { fieldPath: "__name__", order: "DESCENDING" },
          ],
        }),
        ready: true,
      },
    ]);
    expect(result.ready).toBe(1);
    expect(result.pending).toEqual(["events (status+startAt)"]);
  });

  it("riconosce come diverso un indice con ordine cambiato", () => {
    const result = compareIndexes(wanted, [
      {
        collectionGroup: "members",
        signature: indexSignature({
          queryScope: "COLLECTION",
          fields: [
            { fieldPath: "status", order: "ASCENDING" },
            { fieldPath: "createdAt", order: "ASCENDING" },
          ],
        }),
        ready: true,
      },
    ]);
    expect(result.ready).toBe(0);
    expect(result.pending).toHaveLength(2);
  });
});

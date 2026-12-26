import { describe, expect, it } from "vitest";
import {
  DEFAULT_RECEIPT_NUMBERING,
  formatReceiptNumber,
  nextReceiptNumber,
  normalizeReceiptNumbering,
  parseReceiptSequence,
  receiptNumberBase,
} from "../src/lib/receipt-numbering";

describe("numerazione automatica delle ricevute", () => {
  it("normalizza prefisso, numero iniziale e azzeramento annuale", () => {
    expect(normalizeReceiptNumbering({})).toEqual(DEFAULT_RECEIPT_NUMBERING);
    expect(normalizeReceiptNumbering({ prefix: "  PB- ", startNumber: "7", yearlyReset: false })).toEqual({
      prefix: "PB-",
      startNumber: 7,
      yearlyReset: false,
    });
    expect(normalizeReceiptNumbering({ start_number: "-3", yearly_reset: "on" })).toEqual({
      prefix: "",
      startNumber: 1,
      yearlyReset: true,
    });
    expect(normalizeReceiptNumbering({ startNumber: 5000000, yearlyReset: "false" })).toEqual({
      prefix: "",
      startNumber: 999999,
      yearlyReset: false,
    });
  });

  it("forma il numero con prefisso, anno e progressivo a 4 cifre", () => {
    const annual = { prefix: "PB-", startNumber: 1, yearlyReset: true };
    expect(receiptNumberBase(annual, 2026)).toBe("PB-2026-");
    expect(formatReceiptNumber(annual, 2026, 1)).toBe("PB-2026-0001");
    expect(formatReceiptNumber(annual, 2026, 12345)).toBe("PB-2026-12345");
    expect(parseReceiptSequence("PB-2026-0042", annual, 2026)).toBe(42);
    expect(parseReceiptSequence("PB-2025-0042", annual, 2026)).toBeNull();
    expect(parseReceiptSequence("PB-2026-ABC", annual, 2026)).toBeNull();

    const continuous = { prefix: "Ricevuta ", startNumber: 10, yearlyReset: false };
    expect(receiptNumberBase(continuous, 2026)).toBe("Ricevuta ");
    expect(formatReceiptNumber(continuous, 2026, 10)).toBe("Ricevuta 0010");
    expect(parseReceiptSequence("Ricevuta 0010", continuous, 2026)).toBe(10);
  });

  it("calcola il prossimo numero dall'ultimo esistente e dal numero iniziale", () => {
    expect(
      nextReceiptNumber({
        prefix: "PB-",
        year: 2026,
        lastNumbers: ["PB-2026-0001", "PB-2026-0007", "PB-2025-0099", "altra"],
      }),
    ).toEqual({ ok: true, number: 8, receiptNo: "PB-2026-0008", year: "2026" });
    expect(nextReceiptNumber({ prefix: "PB-", year: 2026, startNumber: 1 })).toEqual({
      ok: true,
      number: 1,
      receiptNo: "PB-2026-0001",
      year: "2026",
    });
    expect(nextReceiptNumber({ prefix: "PB-", year: 2026, startNumber: 50, lastNumbers: [12] })).toEqual({
      ok: true,
      number: 50,
      receiptNo: "PB-2026-0050",
      year: "2026",
    });
    expect(nextReceiptNumber({ prefix: "PB-", year: 2026, startNumber: 50, lastNumbers: [50] })).toEqual({
      ok: true,
      number: 51,
      receiptNo: "PB-2026-0051",
      year: "2026",
    });
  });

  it("riparte dal numero iniziale a ogni anno con azzeramento e continua senza azzeramento", () => {
    expect(
      nextReceiptNumber({ prefix: "PB-", year: 2026, yearlyReset: true, lastNumbers: ["PB-2025-0012", "PB-2025-0013"] }),
    ).toEqual({ ok: true, number: 1, receiptNo: "PB-2026-0001", year: "2026" });
    expect(
      nextReceiptNumber({ prefix: "PB-", year: 2026, yearlyReset: true, lastNumbers: ["PB-2026-0004", 42] }),
    ).toEqual({ ok: true, number: 43, receiptNo: "PB-2026-0043", year: "2026" });
    expect(
      nextReceiptNumber({
        prefix: "PB-",
        year: 2026,
        startNumber: 1,
        yearlyReset: false,
        lastNumbers: ["PB-0012", "PB-0013", 13],
      }),
    ).toEqual({ ok: true, number: 14, receiptNo: "PB-0014", year: "2026" });
  });

  it("rifiuta anni non validi senza numeri di riserva inventati", () => {
    expect(nextReceiptNumber({ year: "" }).ok).toBe(false);
    expect(nextReceiptNumber({ year: "26" }).ok).toBe(false);
    expect(nextReceiptNumber({ year: 2026, lastNumbers: [null, undefined, "", "x", 0, -4] })).toEqual({
      ok: true,
      number: 1,
      receiptNo: "2026-0001",
      year: "2026",
    });
  });
});

import { describe, expect, it } from "vitest";
import {
  DEFAULT_RECEIPT_NUMBERING,
  formatReceiptNumber,
  nextReceiptNumber,
  normalizeReceiptNumbering,
  parseReceiptSequence,
  planReceiptNumber,
  receiptNumberBase,
  receiptRegistryKey,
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

    const continuous = { prefix: "RR-", startNumber: 10, yearlyReset: false };
    expect(receiptNumberBase(continuous, 2026)).toBe("RR-");
    expect(formatReceiptNumber(continuous, 2026, 10)).toBe("RR-0010");
    expect(parseReceiptSequence("RR-0010", continuous, 2026)).toBe(10);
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

  it("pianifica numeri sequenziali e aggiorna il contatore", () => {
    const settings = { prefix: "PB-", startNumber: 1, yearlyReset: true };
    const first = planReceiptNumber({ settings, year: "2026", counterValue: {} });
    expect(first).toMatchObject({ ok: true, receiptNo: "PB-2026-0001", assigned: true, number: 1 });
    if (first.ok === false) return;
    expect(first.nextCounter).toMatchObject({ byYear: { "2026": 1 } });
    const second = planReceiptNumber({
      settings,
      year: "2026",
      counterValue: first.nextCounter,
      existingNumbers: ["PB-2026-0001"],
    });
    expect(second).toMatchObject({ ok: true, receiptNo: "PB-2026-0002", assigned: true, number: 2 });

    const manual = planReceiptNumber({
      settings,
      year: "2026",
      providedReceiptNo: "PB-2026-0010",
      counterValue: first.nextCounter,
      existingNumbers: ["PB-2026-0001"],
    });
    expect(manual).toMatchObject({ ok: true, receiptNo: "PB-2026-0010", assigned: false, nextCounter: { byYear: { "2026": 10 } } });
  });

  it("salta i numeri in collisione e rifiuta una ricevuta già emessa", () => {
    const settings = { prefix: "PB-", startNumber: 1, yearlyReset: true };
    const afterCollision = planReceiptNumber({
      settings,
      year: "2026",
      counterValue: { byYear: { "2026": 1 } },
      existingNumbers: ["PB-2026-0002"],
      takenNumbers: ["PB-2026-0003", "PB-2026-0004"],
    });
    expect(afterCollision).toMatchObject({ ok: true, receiptNo: "PB-2026-0005", number: 5, assigned: true });
    if (afterCollision.ok === false) return;
    expect(afterCollision.nextCounter).toMatchObject({ byYear: { "2026": 5 } });

    const duplicateExisting = planReceiptNumber({
      settings,
      year: "2026",
      providedReceiptNo: "PB-2026-0002",
      existingNumbers: ["PB-2026-0002"],
      counterValue: { byYear: { "2026": 5 } },
    });
    expect(duplicateExisting.ok).toBe(false);
    const duplicateRegistry = planReceiptNumber({
      settings,
      year: "2026",
      providedReceiptNo: "PB-2026-0002",
      takenNumbers: ["PB-2026-0002"],
      counterValue: { byYear: { "2026": 5 } },
    });
    expect(duplicateRegistry.ok).toBe(false);

    const registry = planReceiptNumber({
      settings,
      year: "2026",
      providedReceiptNo: "PB-2026-0006",
      takenNumbers: ["PB-2026-0006"],
      counterValue: { byYear: { "2026": 5 } },
    });
    expect(registry.ok).toBe(false);
  });

  it("due assegnazioni concorrenti rivalutano il numero preso e restano uniche", () => {
    const settings = { prefix: "PB-", startNumber: 1, yearlyReset: false };
    const first = planReceiptNumber({ settings, year: "2026", counterValue: { globalLast: 0 } });
    expect(first).toMatchObject({ ok: true, receiptNo: "PB-0001", assigned: true });
    if (first.ok === false) return;
    const second = planReceiptNumber({
      settings,
      year: "2026",
      counterValue: { globalLast: 0 },
      takenNumbers: [first.receiptNo],
    });
    expect(second).toMatchObject({ ok: true, receiptNo: "PB-0002", number: 2 });
    expect(receiptRegistryKey("PB-0001")).not.toBe(receiptRegistryKey("PB-0002"));
    expect(receiptRegistryKey(" PB-0001 ")).toBe(receiptRegistryKey("PB-0001"));
    expect(receiptRegistryKey("")).toBe("");
    expect(receiptRegistryKey("PB/2026")).toContain("PB%2F2026");
  });
});

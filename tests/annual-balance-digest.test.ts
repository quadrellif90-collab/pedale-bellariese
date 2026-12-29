import { describe, expect, it } from "vitest";
import {
  annualBalanceDigestDue,
  buildAnnualBalanceDigest,
  buildAnnualBalanceDigestMessage,
  normalizeAnnualBalanceDigestSettings,
  previousYearKey,
  resolveAnnualBalanceDigestRecipients,
} from "../src/lib/annual-balance-digest";

const ROWS = [
  { date: "2025-01-15", grossCents: 100000, season: "2025" },
  { date: "2025-03-10", grossCents: 50000, season: "2025" },
  { date: "2024-12-20", grossCents: 80000, season: "2024" },
  { date: "non-valida", grossCents: 9999, season: "2025" },
];

const EXPENSES = [
  { id: "x1", date: "2025-01-20", category: "quota_federale", amountCents: 40000 },
  { id: "x2", date: "2025-02-05", category: "quota_federale", amountCents: 10000 },
  { id: "x3", date: "2025-02-10", category: "materiale", amountCents: 20000 },
  { id: "x4", date: "2024-11-01", category: "eventi", amountCents: 30000 },
  { id: "x5", date: "non-valida", category: "altro", amountCents: 700 },
];

describe("bilancio annuale: impostazioni e calendario", () => {
  it("normalizza l'opzione con default spento", () => {
    expect(normalizeAnnualBalanceDigestSettings()).toEqual({ enabled: false });
    expect(normalizeAnnualBalanceDigestSettings({})).toEqual({ enabled: false });
    expect(normalizeAnnualBalanceDigestSettings({ annual_balance_digest: true })).toEqual({ enabled: true });
    expect(normalizeAnnualBalanceDigestSettings({ annual_balance_digest: "on" })).toEqual({ enabled: true });
    expect(normalizeAnnualBalanceDigestSettings({ enabled: "1" })).toEqual({ enabled: true });
    expect(normalizeAnnualBalanceDigestSettings({ annual_balance_digest: false })).toEqual({ enabled: false });
    expect(normalizeAnnualBalanceDigestSettings({ annual_balance_digest: "off" })).toEqual({ enabled: false });
  });

  it("considera dovuto il bilancio solo il primo gennaio con opzione attiva", () => {
    expect(annualBalanceDigestDue({ enabled: false }, "2026-01-01")).toBe(false);
    expect(annualBalanceDigestDue({ enabled: true }, "2026-01-01")).toBe(true);
    expect(annualBalanceDigestDue({ enabled: true }, "2026-01-02")).toBe(false);
    expect(annualBalanceDigestDue({ enabled: true }, "2025-12-31")).toBe(false);
    expect(annualBalanceDigestDue({ enabled: true }, "non-valida")).toBe(false);
  });

  it("calcola l'anno precedente da riepilogare", () => {
    expect(previousYearKey("2026-01-01")).toBe("2025");
    expect(previousYearKey("2025-01-01")).toBe("2024");
    expect(previousYearKey("non-valida")).toBe("");
  });
});

describe("bilancio annuale: dati e messaggio", () => {
  it("riusa il calcolo del bilancio annuale per incassi, spese, categorie e confronto", () => {
    const balance = buildAnnualBalanceDigest({
      year: "2025",
      primaNotaRows: ROWS,
      expenses: EXPENSES,
      today: "2026-01-01",
    });
    expect(balance.year).toBe("2025");
    expect(balance.previousYear).toBe("2024");
    expect(balance.incomeCents).toBe(150000);
    expect(balance.expenseCents).toBe(70000);
    expect(balance.balanceCents).toBe(80000);
    expect(balance.expenseCategories.map((row) => ({ category: row.category, totalCents: row.totalCents }))).toEqual([
      { category: "quota_federale", totalCents: 50000 },
      { category: "materiale", totalCents: 20000 },
    ]);
    expect(balance.previous).toEqual({ year: "2024", incomeCents: 80000, expenseCents: 30000, balanceCents: 50000 });
    expect(balance.comparison).toMatchObject({
      incomeDeltaCents: 70000,
      expenseDeltaCents: 40000,
      balanceDeltaCents: 30000,
      incomeDeltaPercent: 88,
      expenseDeltaPercent: 133,
      balanceDeltaPercent: 60,
    });
  });

  it("compone oggetto e testo con totale, categorie e confronto con l'anno precedente", () => {
    const balance = buildAnnualBalanceDigest({ year: "2025", primaNotaRows: ROWS, expenses: EXPENSES });
    const message = buildAnnualBalanceDigestMessage({ balance });
    expect(message.title).toBe("Bilancio annuale");
    expect(message.subject).toBe("Pedale Bellariese · bilancio annuale 2025");
    expect(message.year).toBe("2025");
    expect(message.incomeCents).toBe(150000);
    expect(message.expenseCents).toBe(70000);
    expect(message.balanceCents).toBe(80000);
    expect(message.bodyMd).toContain("bilancio annuale di **2025**");
    expect(message.bodyMd).toContain("Incassato:**");
    expect(message.bodyMd).toContain("Spese:**");
    expect(message.bodyMd).toContain("Saldo:**");
    expect(message.bodyMd).toContain("1.500,00");
    expect(message.bodyMd).toContain("700,00");
    expect(message.bodyMd).toContain("## Spese per categoria");
    expect(message.bodyMd).toContain("**Quota federale**");
    expect(message.bodyMd).toContain("500,00");
    expect(message.bodyMd).toContain("(2 movimenti)");
    expect(message.bodyMd).toContain("**Materiale**");
    expect(message.bodyMd).toContain("## Confronto con il 2024");
    expect(message.bodyMd).toContain("800,00");
    expect(message.bodyMd).toContain("+700,00");
    expect(message.bodyMd).toContain("+88%");
    expect(message.bodyMd).toContain("[Apri Bilancio](/gestione/pagamenti/bilancio)");
  });

  it("con anno senza dati mostra categorie vuote e percentuali non calcolabili", () => {
    const balance = buildAnnualBalanceDigest({ year: "2025", primaNotaRows: [], expenses: [], today: "2026-01-01" });
    const message = buildAnnualBalanceDigestMessage({ balance });
    expect(message.incomeCents).toBe(0);
    expect(message.expenseCents).toBe(0);
    expect(message.balanceCents).toBe(0);
    expect(message.bodyMd).toContain("Nessuna spesa registrata nel 2025.");
    expect(message.bodyMd).toContain("## Confronto con il 2024");
    expect(message.bodyMd).toContain("—");
  });
});

describe("bilancio annuale: destinatari con permesso impostazioni", () => {
  it("riusa i destinatari del riepilogo spese con permesso settings.manage", () => {
    const recipients = resolveAnnualBalanceDigestRecipients({
      userRoles: [
        { userId: "u1", roleId: "admin", userEmail: "admin@example.it", userName: "Admin" },
        { userId: "u2", roleId: "sistema", userEmail: "sistema@example.it", userName: "Sistema" },
        { userId: "u3", roleId: "segreteria", userEmail: "segreteria@example.it", userName: "Segreteria" },
      ],
      roleDefinitions: [{ id: "admin" }, { id: "sistema" }, { id: "segreteria" }],
      rolePermissionRows: [
        { roleId: "admin", permission: "admin.access" },
        { roleId: "sistema", permission: "settings.manage" },
        { roleId: "segreteria", permission: "payments.manage" },
      ],
      bootstrapExpected: true,
    });
    expect(recipients.map((recipient) => recipient.email)).toEqual(["admin@example.it", "sistema@example.it"]);
  });
});

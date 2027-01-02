import { describe, expect, it } from "vitest";
import {
  buildExpenseBudgetAlertMessage,
  detectExpenseBudgetAlert,
  expenseBudgetAlertDueKey,
  resolveExpenseBudgetAlertRecipients,
} from "../src/lib/expense-budget-alert";

const EXPENSES = [
  { id: "e1", date: "2026-12-03", category: "materiale", amountCents: 30000 },
  { id: "e2", date: "2026-12-10", category: "materiale", amountCents: 25000 },
  { id: "e3", date: "2026-12-15", category: "quota_federale", amountCents: 99999 },
  { id: "e4", date: "2026-11-30", category: "materiale", amountCents: 99999 },
  { id: "e5", date: "2026-12-20", category: "sconosciuta", amountCents: 5000 },
  { id: "e6", date: "non-valida", category: "materiale", amountCents: 7000 },
];

describe("avviso budget spese: chiave e calcolo del superamento", () => {
  it("compone la chiave di deduplica per mese e categoria", () => {
    expect(expenseBudgetAlertDueKey("2026-12", "materiale")).toBe("2026-12:materiale");
    expect(expenseBudgetAlertDueKey("2026-12-03", "quota_federale")).toBe("2026-12:quota_federale");
    expect(expenseBudgetAlertDueKey("2026-13", "materiale")).toBe("");
    expect(expenseBudgetAlertDueKey("2026-12", "sconosciuta")).toBe("");
    expect(expenseBudgetAlertDueKey("", "materiale")).toBe("");
  });

  it("segnala il superamento con budget, speso e importo oltre il budget", () => {
    const alert = detectExpenseBudgetAlert({
      budgets: { materiale: 50000, quota_federale: 200000 },
      expenses: EXPENSES,
      monthKey: "2026-12",
      category: "materiale",
    });
    expect(alert).toEqual({
      category: "materiale",
      label: "Materiale",
      monthKey: "2026-12",
      monthLabel: "Dicembre 2026",
      dueKey: "2026-12:materiale",
      budgetCents: 50000,
      spentCents: 55000,
      overCents: 5000,
      percentUsed: 110,
    });
  });

  it("non segnala nulla entro il budget, senza budget o con dati non validi", () => {
    expect(
      detectExpenseBudgetAlert({
        budgets: { quota_federale: 100000 },
        expenses: EXPENSES,
        monthKey: "2026-12",
        category: "quota_federale",
      }),
    ).toBeNull();
    expect(
      detectExpenseBudgetAlert({
        budgets: { materiale: 55000 },
        expenses: EXPENSES,
        monthKey: "2026-12",
        category: "materiale",
      }),
    ).toBeNull();
    expect(
      detectExpenseBudgetAlert({
        budgets: {},
        expenses: EXPENSES,
        monthKey: "2026-12",
        category: "materiale",
      }),
    ).toBeNull();
    expect(
      detectExpenseBudgetAlert({
        budgets: { materiale: 1000 },
        expenses: EXPENSES,
        monthKey: "2026-13",
        category: "materiale",
      }),
    ).toBeNull();
    expect(
      detectExpenseBudgetAlert({
        budgets: { materiale: 1000 },
        expenses: EXPENSES,
        monthKey: "2026-12",
        category: "sconosciuta",
      }),
    ).toBeNull();
  });

  it("conta le categorie sconosciute come Altro, come il riepilogo budget", () => {
    const alert = detectExpenseBudgetAlert({
      budgets: { altro: 3000 },
      expenses: EXPENSES,
      monthKey: "2026-12",
      category: "altro",
    });
    expect(alert).toMatchObject({
      category: "altro",
      label: "Altro",
      budgetCents: 3000,
      spentCents: 5000,
      overCents: 2000,
      percentUsed: 167,
    });
  });
});

describe("avviso budget spese: destinatari con permesso contabilità", () => {
  const roleDefinitions = [{ id: "admin" }, { id: "amministrazione" }, { id: "segreteria" }];
  const rolePermissionRows = [
    { roleId: "admin", permission: "admin.access" },
    { roleId: "amministrazione", permission: "admin.access" },
    { roleId: "amministrazione", permission: "finance.manage" },
    { roleId: "segreteria", permission: "admin.access" },
    { roleId: "segreteria", permission: "settings.manage" },
  ];

  it("seleziona amministratore e utenti con finance.manage, deduplicati per email", () => {
    const recipients = resolveExpenseBudgetAlertRecipients({
      userRoles: [
        { userId: "u1", roleId: "admin", userEmail: "admin@example.it", userName: "Admin" },
        { userId: "u2", roleId: "amministrazione", userEmail: "ragioneria@example.it", userName: "Ragioneria" },
        { userId: "u3", roleId: "segreteria", userEmail: "segreteria@example.it", userName: "Segreteria" },
      ],
      roleDefinitions,
      rolePermissionRows,
      bootstrapExpected: true,
    });
    expect(recipients.map((recipient) => recipient.email)).toEqual(["admin@example.it", "ragioneria@example.it"]);
  });

  it("in errore di lettura non invia a nessuno (fail-closed) e usa i preset solo col bootstrap", () => {
    expect(
      resolveExpenseBudgetAlertRecipients({
        userRoles: [{ userId: "u2", roleId: "amministrazione", userEmail: "ragioneria@example.it" }],
        roleDefinitions,
        rolePermissionRows,
        bootstrapExpected: true,
        readError: "timeout",
      }),
    ).toEqual([]);

    const bootstrapInput = {
      userRoles: [{ userId: "u1", roleId: "admin", userEmail: "admin@example.it", userName: "Admin" }],
      roleDefinitions: [],
      rolePermissionRows: [],
    };
    expect(resolveExpenseBudgetAlertRecipients({ ...bootstrapInput, bootstrapExpected: true })).toEqual([
      { userId: "u1", name: "Admin", email: "admin@example.it" },
    ]);
    expect(resolveExpenseBudgetAlertRecipients({ ...bootstrapInput, bootstrapExpected: false })).toEqual([
      { userId: "u1", name: "Admin", email: "admin@example.it" },
    ]);
  });
});

describe("avviso budget spese: composizione del messaggio", () => {
  it("compone titolo, oggetto e testo con categoria, mese, budget, speso e superamento", () => {
    const alert = detectExpenseBudgetAlert({
      budgets: { materiale: 50000 },
      expenses: EXPENSES,
      monthKey: "2026-12",
      category: "materiale",
    });
    const message = buildExpenseBudgetAlertMessage({ alert });
    expect(message.title).toBe("Budget superato: Materiale");
    expect(message.subject).toBe("Pedale Bellariese · budget superato per Materiale (Dicembre 2026)");
    expect(message.category).toBe("materiale");
    expect(message.monthKey).toBe("2026-12");
    expect(message.budgetCents).toBe(50000);
    expect(message.spentCents).toBe(55000);
    expect(message.overCents).toBe(5000);
    expect(message.bodyMd).toContain("**Materiale**");
    expect(message.bodyMd).toContain("**Dicembre 2026**");
    expect(message.bodyMd).toContain("Budget:** 500,00");
    expect(message.bodyMd).toContain("Speso:** 550,00");
    expect(message.bodyMd).toContain("Superamento:** 50,00");
    expect(message.bodyMd).toContain("[Apri Spese](/gestione/spese)");
  });
});

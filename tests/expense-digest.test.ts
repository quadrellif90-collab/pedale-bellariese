import { describe, expect, it } from "vitest";
import {
  EXPENSE_DIGEST_TOP_SUPPLIERS,
  buildExpenseDigest,
  buildExpenseDigestMessage,
  expenseDigestDue,
  expenseDigestMonthLabel,
  normalizeExpenseDigestSettings,
  previousMonthKey,
  resolveExpenseDigestRecipients,
} from "../src/lib/expense-digest";

const EXPENSES = [
  { id: "e1", date: "2026-11-03", category: "quota_federale", description: "Quota", supplier: "FCI", amountCents: 8000, method: "bonifico" },
  { id: "e2", date: "2026-11-10", category: "quota_federale", description: "Quota 2", supplier: "fci", amountCents: 2000, method: "bonifico" },
  { id: "e3", date: "2026-11-15", category: "materiale", description: "Maglie", supplier: "Ciclismo Store", amountCents: 4500, method: "carta" },
  { id: "e4", date: "2026-11-20", category: "eventi", description: "Ristori", supplier: "Panificio Rossi", amountCents: 3000, method: "contanti" },
  { id: "e5", date: "2026-11-25", category: "assicurazione", description: "Polizza", supplier: "Assicurazioni", amountCents: 6000, method: "bonifico" },
  { id: "e6", date: "2026-11-26", category: "altro", description: "Varie", supplier: "Ferramenta", amountCents: 1000, method: "contanti" },
  { id: "e7", date: "2026-11-27", category: "altro", description: "Senza fornitore", supplier: "", amountCents: 500, method: "contanti" },
  { id: "e8", date: "2026-10-31", category: "materiale", description: "Ottobre", supplier: "FCI", amountCents: 9999, method: "bonifico" },
  { id: "e9", date: "2026-12-01", category: "materiale", description: "Dicembre", supplier: "FCI", amountCents: 8888, method: "bonifico" },
];

describe("riepilogo mensile spese: impostazioni e calendario", () => {
  it("normalizza l'opzione con default spento", () => {
    expect(normalizeExpenseDigestSettings()).toEqual({ enabled: false });
    expect(normalizeExpenseDigestSettings({})).toEqual({ enabled: false });
    expect(normalizeExpenseDigestSettings({ expense_monthly_digest: true })).toEqual({ enabled: true });
    expect(normalizeExpenseDigestSettings({ expense_monthly_digest: "on" })).toEqual({ enabled: true });
    expect(normalizeExpenseDigestSettings({ enabled: "1" })).toEqual({ enabled: true });
    expect(normalizeExpenseDigestSettings({ expense_monthly_digest: false })).toEqual({ enabled: false });
    expect(normalizeExpenseDigestSettings({ expense_monthly_digest: "off" })).toEqual({ enabled: false });
  });

  it("considera dovuto il riepilogo solo il primo giorno del mese con opzione attiva", () => {
    expect(expenseDigestDue({ enabled: false }, "2026-12-01")).toBe(false);
    expect(expenseDigestDue({ enabled: true }, "2026-12-01")).toBe(true);
    expect(expenseDigestDue({ enabled: true }, "2026-12-02")).toBe(false);
    expect(expenseDigestDue({ enabled: true }, "2027-01-01")).toBe(true);
    expect(expenseDigestDue({ enabled: true }, "non-valida")).toBe(false);
  });

  it("calcola mese precedente ed etichetta del mese", () => {
    expect(previousMonthKey("2027-01-01")).toBe("2026-12");
    expect(previousMonthKey("2026-12-01")).toBe("2026-11");
    expect(previousMonthKey("2026-03-15")).toBe("2026-02");
    expect(previousMonthKey("non-valida")).toBe("");
    expect(expenseDigestMonthLabel("2026-11")).toBe("Novembre 2026");
    expect(expenseDigestMonthLabel("2026-13")).toBe("");
  });
});

describe("riepilogo mensile spese: dati del mese", () => {
  it("aggrega totale, movimenti, categorie e fornitori principali del mese precedente", () => {
    const data = buildExpenseDigest({ expenses: EXPENSES, today: "2026-12-01" });
    expect(data.monthKey).toBe("2026-11");
    expect(data.monthLabel).toBe("Novembre 2026");
    expect(data.totalCents).toBe(25000);
    expect(data.count).toBe(7);
    expect(data.byCategory.map((row) => ({ category: row.category, totalCents: row.totalCents, count: row.count }))).toEqual([
      { category: "quota_federale", totalCents: 10000, count: 2 },
      { category: "assicurazione", totalCents: 6000, count: 1 },
      { category: "materiale", totalCents: 4500, count: 1 },
      { category: "eventi", totalCents: 3000, count: 1 },
      { category: "altro", totalCents: 1500, count: 2 },
    ]);
    expect(data.supplierCount).toBe(5);
    expect(data.suppliers).toEqual([
      { supplier: "FCI", totalCents: 10000, count: 2 },
      { supplier: "Assicurazioni", totalCents: 6000, count: 1 },
      { supplier: "Ciclismo Store", totalCents: 4500, count: 1 },
      { supplier: "Panificio Rossi", totalCents: 3000, count: 1 },
      { supplier: "Ferramenta", totalCents: 1000, count: 1 },
    ]);
  });

  it("accetta un mese esplicito e gestisce mese vuoto e dati mancanti", () => {
    const october = buildExpenseDigest({ expenses: EXPENSES, month: "2026-10", today: "2026-12-01" });
    expect(october.monthKey).toBe("2026-10");
    expect(october.monthLabel).toBe("Ottobre 2026");
    expect(october.totalCents).toBe(9999);
    expect(october.count).toBe(1);

    const empty = buildExpenseDigest({ expenses: EXPENSES, month: "2026-09", today: "2026-12-01" });
    expect(empty.totalCents).toBe(0);
    expect(empty.count).toBe(0);
    expect(empty.byCategory).toEqual([]);
    expect(empty.suppliers).toEqual([]);
    expect(empty.supplierCount).toBe(0);

    const none = buildExpenseDigest({ today: "2026-12-01" });
    expect(none.monthKey).toBe("2026-11");
    expect(none.totalCents).toBe(0);
    expect(none.count).toBe(0);
  });

  it("limita i fornitori principali e conta quelli restanti", () => {
    const expenses = Array.from({ length: EXPENSE_DIGEST_TOP_SUPPLIERS + 2 }, (_, index) => ({
      date: "2026-11-10",
      category: "materiale",
      supplier: `Fornitore ${index + 1}`,
      amountCents: (index + 1) * 1000,
    }));
    const data = buildExpenseDigest({ expenses, month: "2026-11" });
    expect(data.suppliers).toHaveLength(EXPENSE_DIGEST_TOP_SUPPLIERS);
    expect(data.supplierCount).toBe(EXPENSE_DIGEST_TOP_SUPPLIERS + 2);
    expect(data.suppliers[0]).toMatchObject({ supplier: "Fornitore 7", totalCents: 7000 });
  });

  it("include lo stato dei budget mensili solo per le categorie con budget impostato", () => {
    const data = buildExpenseDigest({
      expenses: EXPENSES,
      budgets: { quota_federale: 10000, materiale: 4000, eventi: 10000, assicurazione: 6000 },
      today: "2026-12-01",
    });
    expect(data.budgets.map((row) => row.category)).toEqual([
      "quota_federale",
      "materiale",
      "eventi",
      "assicurazione",
    ]);
    expect(data.budgets[0]).toMatchObject({
      category: "quota_federale",
      label: "Quota federale",
      hasBudget: true,
      budgetCents: 10000,
      spentCents: 10000,
      remainingCents: 0,
      overBudget: false,
    });
    expect(data.budgets[1]).toMatchObject({
      category: "materiale",
      budgetCents: 4000,
      spentCents: 4500,
      remainingCents: -500,
      overBudget: true,
    });
    expect(data.budgets[2]).toMatchObject({
      category: "eventi",
      budgetCents: 10000,
      spentCents: 3000,
      remainingCents: 7000,
      overBudget: false,
    });
    expect(data.budgets[3]).toMatchObject({
      category: "assicurazione",
      budgetCents: 6000,
      spentCents: 6000,
      remainingCents: 0,
      overBudget: false,
    });
    expect(data.budgets.some((row) => row.category === "altro")).toBe(false);
  });

  it("senza budget impostati lascia vuoto l'elenco dei budget", () => {
    expect(buildExpenseDigest({ expenses: EXPENSES, today: "2026-12-01" }).budgets).toEqual([]);
    expect(buildExpenseDigest({ expenses: EXPENSES, budgets: {}, month: "2026-11" }).budgets).toEqual([]);
    expect(buildExpenseDigest({ expenses: EXPENSES, budgets: { materiale: 0 }, month: "2026-11" }).budgets).toEqual([]);
  });
});

describe("riepilogo mensile spese: destinatari con permesso impostazioni", () => {
  const roleDefinitions = [{ id: "admin" }, { id: "sistema" }, { id: "segreteria" }];
  const rolePermissionRows = [
    { roleId: "admin", permission: "admin.access" },
    { roleId: "sistema", permission: "admin.access" },
    { roleId: "sistema", permission: "settings.manage" },
    { roleId: "segreteria", permission: "admin.access" },
    { roleId: "segreteria", permission: "payments.manage" },
  ];
  const userRoles = [
    { userId: "u1", roleId: "admin", userEmail: "admin@example.it", userName: "Admin" },
    { userId: "u2", roleId: "sistema", userEmail: "sistema@example.it", userName: "Sistema" },
    { userId: "u3", roleId: "segreteria", userEmail: "segreteria@example.it", userName: "Segreteria" },
    { userId: "u4", roleId: "sistema", userEmail: "senza-nome@example.it" },
  ];

  it("seleziona amministratore e utenti con settings.manage, deduplicati per email", () => {
    const recipients = resolveExpenseDigestRecipients({
      userRoles,
      roleDefinitions,
      rolePermissionRows,
      bootstrapExpected: true,
    });
    expect(recipients.map((recipient) => recipient.email)).toEqual([
      "admin@example.it",
      "senza-nome@example.it",
      "sistema@example.it",
    ]);
    expect(recipients.map((recipient) => recipient.name)).toEqual(["Admin", "senza-nome@example.it", "Sistema"]);

    const deduped = resolveExpenseDigestRecipients({
      userRoles: [
        { userId: "u1", roleId: "sistema", userEmail: "unico@example.it", userName: "Unico" },
        { userId: "u1", roleId: "segreteria", userEmail: "unico@example.it", userName: "Unico" },
      ],
      roleDefinitions,
      rolePermissionRows,
      bootstrapExpected: true,
    });
    expect(deduped).toEqual([{ userId: "u1", name: "Unico", email: "unico@example.it" }]);
  });

  it("in errore di lettura non invia a nessuno (fail-closed) e rispetta i permessi configurati", () => {
    expect(
      resolveExpenseDigestRecipients({
        userRoles,
        roleDefinitions,
        rolePermissionRows,
        bootstrapExpected: true,
        readError: "timeout",
      }),
    ).toEqual([]);
    expect(
      resolveExpenseDigestRecipients({
        userRoles: [{ userId: "u2", roleId: "sistema", userEmail: "sistema@example.it" }],
        roleDefinitions: [{ id: "sistema" }],
        rolePermissionRows: [],
        bootstrapExpected: true,
      }),
    ).toEqual([]);
    const bootstrapInput = {
      userRoles: [
        { userId: "u1", roleId: "admin", userEmail: "admin@example.it", userName: "Admin" },
        { userId: "u2", roleId: "sistema", userEmail: "sistema@example.it", userName: "Sistema" },
      ],
      roleDefinitions: [],
      rolePermissionRows: [],
    };
    expect(resolveExpenseDigestRecipients({ ...bootstrapInput, bootstrapExpected: true })).toEqual([
      { userId: "u1", name: "Admin", email: "admin@example.it" },
    ]);
    expect(resolveExpenseDigestRecipients({ ...bootstrapInput, bootstrapExpected: false })).toEqual([
      { userId: "u1", name: "Admin", email: "admin@example.it" },
    ]);
  });

  it("salta utenti senza email valida", () => {
    const recipients = resolveExpenseDigestRecipients({
      userRoles: [{ userId: "u1", roleId: "sistema", userEmail: "non-valida" }],
      users: [{ id: "u1", email: "" }],
      roleDefinitions,
      rolePermissionRows,
      bootstrapExpected: true,
    });
    expect(recipients).toEqual([]);
  });
});

describe("riepilogo mensile spese: composizione del messaggio", () => {
  it("compone oggetto e testo con totale, movimenti, categorie e fornitori", () => {
    const data = buildExpenseDigest({ expenses: EXPENSES, today: "2026-12-01" });
    const message = buildExpenseDigestMessage({ data });
    expect(message.title).toBe("Riepilogo mensile spese");
    expect(message.subject).toBe("Pedale Bellariese · riepilogo spese Novembre 2026");
    expect(message.totalCents).toBe(25000);
    expect(message.count).toBe(7);
    expect(message.bodyMd).toContain("riepilogo delle spese di **Novembre 2026**");
    expect(message.bodyMd).toContain("Totale spese:**");
    expect(message.bodyMd).toContain("250,00");
    expect(message.bodyMd).toContain("Movimenti:** 7 movimenti");
    expect(message.bodyMd).toContain("## Spese per categoria");
    expect(message.bodyMd).toContain("**Quota federale**");
    expect(message.bodyMd).toContain("100,00");
    expect(message.bodyMd).toContain("(2 movimenti)");
    expect(message.bodyMd).toContain("## Fornitori principali");
    expect(message.bodyMd).toContain("**FCI**");
    expect(message.bodyMd).toContain("**Ferramenta**");
    expect(message.bodyMd).not.toContain("## Budget mensile per categoria");
    expect(message.bodyMd).toContain("[Apri Spese](/gestione/spese)");
  });

  it("evidenzia nel messaggio le categorie con budget e quelle che lo hanno superato", () => {
    const data = buildExpenseDigest({
      expenses: EXPENSES,
      budgets: { quota_federale: 10000, materiale: 4000, eventi: 10000 },
      today: "2026-12-01",
    });
    const message = buildExpenseDigestMessage({ data });
    expect(message.bodyMd).toContain("## Budget mensile per categoria");
    expect(message.bodyMd).toContain("**Quota federale** — Budget 100,00");
    expect(message.bodyMd).toContain("Speso 100,00");
    expect(message.bodyMd).toContain("Residuo 0,00");
    expect(message.bodyMd).toContain("**Materiale** — Budget 40,00");
    expect(message.bodyMd).toContain("Speso 45,00");
    expect(message.bodyMd).toContain("Residuo -5,00");
    expect(message.bodyMd).toContain("**Budget superato di 5,00");
    expect(message.bodyMd).toContain("**Eventi** — Budget 100,00");
    expect(message.bodyMd).toContain("Speso 30,00");
    expect(message.bodyMd).toContain("Residuo 70,00");
    expect(message.bodyMd).not.toContain("**Assicurazione** — Budget");
    expect(message.bodyMd).toContain("[Apri Spese](/gestione/spese)");
  });

  it("con mese senza spese e budget impostati mostra comunque la sezione budget", () => {
    const data = buildExpenseDigest({ expenses: [], budgets: { materiale: 50000 }, month: "2026-09" });
    expect(data.count).toBe(0);
    expect(data.budgets).toHaveLength(1);
    expect(data.budgets[0]).toMatchObject({
      category: "materiale",
      budgetCents: 50000,
      spentCents: 0,
      remainingCents: 50000,
      overBudget: false,
    });
    const message = buildExpenseDigestMessage({ data });
    expect(message.bodyMd).toContain("Nessuna spesa registrata nel mese di Settembre 2026.");
    expect(message.bodyMd).toContain("## Budget mensile per categoria");
    expect(message.bodyMd).toContain("**Materiale** — Budget 500,00");
    expect(message.bodyMd).toContain("Speso 0,00");
    expect(message.bodyMd).toContain("Residuo 500,00");
    expect(message.bodyMd).toContain("[Apri Spese](/gestione/spese)");
  });

  it("indica i fornitori restanti oltre i principali", () => {
    const expenses = Array.from({ length: EXPENSE_DIGEST_TOP_SUPPLIERS + 2 }, (_, index) => ({
      date: "2026-11-10",
      category: "materiale",
      supplier: `Fornitore ${index + 1}`,
      amountCents: (index + 1) * 1000,
    }));
    const data = buildExpenseDigest({ expenses, month: "2026-11" });
    const message = buildExpenseDigestMessage({ data });
    expect(message.bodyMd).toContain("…e altri 2 fornitori");
    expect(message.bodyMd).not.toContain("Fornitore 2**");
  });

  it("con mese senza spese spiega che non ci sono movimenti", () => {
    const data = buildExpenseDigest({ expenses: [], month: "2026-09" });
    const message = buildExpenseDigestMessage({ data });
    expect(message.totalCents).toBe(0);
    expect(message.count).toBe(0);
    expect(message.bodyMd).toContain("Nessuna spesa registrata nel mese di Settembre 2026.");
    expect(message.bodyMd).toContain("[Apri Spese](/gestione/spese)");
  });
});

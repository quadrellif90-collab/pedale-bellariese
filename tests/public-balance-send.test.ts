import { describe, expect, it } from "vitest";
import {
  PUBLIC_BALANCE_SEND_RULE,
  buildPublicBalanceReportMessage,
  buildPublicBalanceSendSummary,
  planPublicBalanceReportRecipients,
  publicBalanceReportLink,
} from "../src/lib/public-balance-send";

const MEMBERS = [
  { id: "m1", firstName: "Mario", lastName: "Rossi", email: " Mario.Rossi@Esempio.it ", status: "attivo" },
  { id: "m2", firstName: "Anna", lastName: "Bianchi", email: "", status: "attivo" },
  { id: "m3", firstName: "Luca", lastName: "Verdi", email: "non-valida", status: "attivo" },
  { id: "m4", firstName: "Sara", lastName: "Neri", email: "sara@esempio.it", status: "cessato" },
  { id: "m5", firstName: "Paolo", lastName: "Gialli", email: "paolo@esempio.it", status: "attivo" },
  { id: "m6", firstName: "Elena", lastName: "Rossi", email: "mario.rossi@esempio.it", status: "attivo" },
  { id: "m7", firstName: "Giulia", lastName: "Blu", email: "giulia@esempio.it", status: "attivo" },
];

describe("rendiconto ai soci: selezione destinatari", () => {
  it("sceglie i soci attivi con email valida, salta senza email o duplicati e separa chi ha già ricevuto il rendiconto", () => {
    const plan = planPublicBalanceReportRecipients({
      year: "2026",
      members: MEMBERS,
      dispatches: [
        { ruleKey: PUBLIC_BALANCE_SEND_RULE, entityType: "member", entityId: "m5", dueKey: "2026" },
        { ruleKey: PUBLIC_BALANCE_SEND_RULE, entityType: "member", entityId: "m7", dueKey: "2025" },
        { ruleKey: "altra_regola", entityType: "member", entityId: "m1", dueKey: "2026" },
        { ruleKey: PUBLIC_BALANCE_SEND_RULE, entityType: "year", entityId: "m1", dueKey: "2026" },
      ],
    });
    expect(plan.year).toBe("2026");
    expect(plan.toSend.map((item) => item.member.id)).toEqual(["m1", "m7"]);
    expect(plan.toSend[0]).toMatchObject({ email: "mario.rossi@esempio.it", name: "Mario Rossi" });
    expect(plan.alreadySent.map((member) => member.id)).toEqual(["m5"]);
    expect(plan.skipped.map((member) => member.id)).toEqual(["m2", "m3", "m6"]);
    expect(PUBLIC_BALANCE_SEND_RULE).toBe("rendiconto_annuale_soci");
  });

  it("restituisce un piano vuoto con anno non valido e gestisce elenchi mancanti", () => {
    expect(planPublicBalanceReportRecipients({ year: "2026" })).toEqual({
      year: "2026",
      toSend: [],
      alreadySent: [],
      skipped: [],
    });
    expect(planPublicBalanceReportRecipients({ year: "non-valido", members: MEMBERS })).toEqual({
      year: "",
      toSend: [],
      alreadySent: [],
      skipped: [],
    });
    expect(planPublicBalanceReportRecipients()).toEqual({ year: "", toSend: [], alreadySent: [], skipped: [] });
  });
});

describe("rendiconto ai soci: messaggio e link", () => {
  it("costruisce il link a /trasparenza con l'anno scelto e baseUrl assoluto o relativo", () => {
    expect(publicBalanceReportLink("https://esempio.it/", "2026")).toBe("https://esempio.it/trasparenza?anno=2026");
    expect(publicBalanceReportLink("", "2025")).toBe("/trasparenza?anno=2025");
    expect(publicBalanceReportLink("https://esempio.it", "non-valido")).toBe("https://esempio.it/trasparenza");
  });

  it("compone il messaggio con riepilogo Incassato/Spese/Saldo, nota del club e link", () => {
    const message = buildPublicBalanceReportMessage({
      year: "2026",
      incomeCents: 15000,
      expenseCents: 6000,
      balanceCents: 9000,
      note: "I conti sono in ordine.",
      clubName: "Club Test",
      baseUrl: "https://esempio.it/",
    });
    expect(message.title).toBe("Rendiconto annuale 2026");
    expect(message.subject).toBe("Club Test · rendiconto annuale 2026");
    expect(message.link).toBe("https://esempio.it/trasparenza?anno=2026");
    expect(message.bodyMd).toContain("**2026**");
    expect(message.bodyMd).toContain("**Incassato:**");
    expect(message.bodyMd).toContain("150,00");
    expect(message.bodyMd).toContain("60,00");
    expect(message.bodyMd).toContain("90,00");
    expect(message.bodyMd).toContain("**Nota del club:** I conti sono in ordine.");
    expect(message.bodyMd).toContain("[Apri il rendiconto annuale](https://esempio.it/trasparenza?anno=2026)");
  });

  it("omette la nota quando è vuota e usa il nome predefinito del club", () => {
    const message = buildPublicBalanceReportMessage({
      year: "2026",
      incomeCents: 1000,
      expenseCents: 2500,
      balanceCents: -1500,
      note: "   ",
      baseUrl: "",
    });
    expect(message.subject).toContain("Pedale Bellariese");
    expect(message.bodyMd).not.toContain("Nota del club");
    expect(message.bodyMd).toContain("-15,00");
    expect(message.bodyMd).toContain("(/trasparenza?anno=2026)");
  });
});

describe("rendiconto ai soci: riepilogo dell'esito", () => {
  it("mostra inviati, già inviati e saltati con conteggi non negativi", () => {
    const summary = buildPublicBalanceSendSummary({ year: "2026", sent: 12, alreadySent: 2, skipped: 1 });
    expect(summary).toEqual({
      year: "2026",
      sent: 12,
      alreadySent: 2,
      skipped: 1,
      total: 15,
      message: "Rendiconto 2026: 12 inviati, 2 già inviati, 1 saltati.",
    });
    expect(buildPublicBalanceSendSummary({ year: "2026", sent: -1, alreadySent: "0", skipped: 3 }).message).toBe(
      "Rendiconto 2026: 0 inviati, 0 già inviati, 3 saltati.",
    );
    expect(buildPublicBalanceSendSummary({ sent: 1 }).message).toBe("Rendiconto annuale: 1 inviati, 0 già inviati, 0 saltati.");
  });
});

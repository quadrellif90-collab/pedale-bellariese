import { describe, expect, it } from "vitest";
import { CAMPAIGN_PRINT_NOTE, buildCampaignPrint } from "../src/lib/campaign-print";

const MESSAGES = [
  {
    id: "m1",
    title: "Assemblea soci",
    subject: "Convocazione assemblea",
    category: "informativa",
    channels: ["email", "push"],
    status: "inviata",
    createdAt: "2026-03-10T10:00:00Z",
    sentAt: "2026-03-10T10:05:00Z",
    stats: { sent: 120, total: 150 },
  },
  {
    id: "m2",
    title: "Giro di primavera",
    subject: "Iscrizioni aperte",
    category: "marketing",
    channels: ["email"],
    status: "programmata",
    createdAt: "2026-03-12T10:00:00Z",
    scheduledAt: "2026-03-20T08:00:00Z",
    stats: JSON.stringify({ sent: 0, total: 80 }),
  },
  {
    id: "m3",
    title: "Cena sociale",
    subject: "Menu della serata",
    category: "servizio",
    channels: "email, telegram",
    status: "in_invio",
    createdAt: "2026-03-11T10:00:00Z",
  },
  {
    id: "m4",
    title: "Promemoria quote",
    subject: "",
    status: "bozza",
    createdAt: "2026-03-09T10:00:00Z",
  },
  {
    id: "m5",
    title: "Uscita annullata",
    subject: "Uscita di domenica annullata",
    status: "annullata",
    createdAt: "2026-03-08T10:00:00Z",
  },
  {
    id: "m6",
    title: "Comunicazione senza oggetto",
    subject: "Avviso",
    category: "informativa",
    channels: ["email"],
    status: "inviata",
    createdAt: "2026-03-07T10:00:00Z",
    stats: { sent: 50, total: 60 },
  },
];

describe("stampa distinta comunicazioni: composizione del foglio", () => {
  it("compone intestazione, titolo, riepilogo, righe e nota senza filtri", () => {
    const print = buildCampaignPrint({ messages: MESSAGES, clubName: "Club Test" });
    expect(print.clubName).toBe("Club Test");
    expect(print.title).toBe("Distinta comunicazioni – tutte le comunicazioni");
    expect(print.filterLabels).toEqual([]);
    expect(print.total).toBe("6");
    expect(print.sent).toBe("2");
    expect(print.scheduled).toBe("1");
    expect(print.note).toBe(CAMPAIGN_PRINT_NOTE);
    expect(print.note).toBe("Documento gestionale non fiscale");
    expect(buildCampaignPrint({ messages: MESSAGES }).clubName).toBe("Pedale Bellariese");
  });

  it("ordina le comunicazioni dalla più recente e riporta valori normalizzati", () => {
    const print = buildCampaignPrint({ messages: MESSAGES });
    expect(print.rows.map((row) => row.id)).toEqual(["m2", "m3", "m1", "m4", "m5", "m6"]);
    expect(print.rows[0]).toMatchObject({
      id: "m2",
      title: "Giro di primavera",
      subject: "Iscrizioni aperte",
      category: "Marketing",
      channels: "email",
      status: "Programmata",
      deliveries: "0/80",
    });
    expect(print.rows[2]).toMatchObject({
      id: "m1",
      category: "Informativa",
      channels: "email, push",
      status: "Inviata",
      deliveries: "120/150",
    });
    expect(print.rows[1]).toMatchObject({
      id: "m3",
      category: "Di servizio",
      channels: "email, telegram",
      status: "In invio",
      deliveries: "0/0",
    });
    expect(print.rows[3]).toMatchObject({
      subject: "—",
      category: "—",
      channels: "—",
      status: "Bozza",
      deliveries: "0/0",
    });
    expect(print.rows[5]).toMatchObject({ id: "m6", status: "Inviata", deliveries: "50/60" });
  });

  it("mostra la data di programmazione per le programmate e invio o creazione per le altre", () => {
    const print = buildCampaignPrint({ messages: MESSAGES });
    const scheduled = print.rows.find((row) => row.id === "m2");
    expect(scheduled?.date).toContain("2026");
    expect(scheduled?.date).toMatch(/20 mar 2026/);
    const sent = print.rows.find((row) => row.id === "m1");
    expect(sent?.date).toMatch(/10 mar 2026/);
    const draft = print.rows.find((row) => row.id === "m4");
    expect(draft?.date).toMatch(/9 mar 2026/);
  });

  it("filtra per stato e testo come la pagina Comunicazioni e riporta i filtri applicati", () => {
    const status = buildCampaignPrint({ messages: MESSAGES, filters: { stato: "inviata" } });
    expect(status.title).toBe("Distinta comunicazioni – Stato Inviata");
    expect(status.filterLabels).toEqual(["Stato Inviata"]);
    expect(status.rows.map((row) => row.id)).toEqual(["m1", "m6"]);
    expect(status.total).toBe("2");
    expect(status.sent).toBe("2");
    expect(status.scheduled).toBe("0");

    const text = buildCampaignPrint({ messages: MESSAGES, filters: { testo: "  quote " } });
    expect(text.title).toBe("Distinta comunicazioni – Testo «quote»");
    expect(text.filterLabels).toEqual(["Testo «quote»"]);
    expect(text.rows.map((row) => row.id)).toEqual(["m4"]);

    const combined = buildCampaignPrint({
      messages: MESSAGES,
      filters: { stato: "inviata", testo: "assemblea" },
    });
    expect(combined.title).toBe("Distinta comunicazioni – Stato Inviata · Testo «assemblea»");
    expect(combined.filterLabels).toEqual(["Stato Inviata", "Testo «assemblea»"]);
    expect(combined.rows.map((row) => row.id)).toEqual(["m1"]);
  });

  it("filtra per periodo dal/al e riporta il periodo nei filtri e nel titolo", () => {
    const period = buildCampaignPrint({ messages: MESSAGES, filters: { dal: "2026-03-10", al: "2026-03-11" } });
    expect(period.title).toBe("Distinta comunicazioni – Periodo 10/03/2026 – 11/03/2026");
    expect(period.filterLabels).toEqual(["Periodo 10/03/2026 – 11/03/2026"]);
    expect(period.rows.map((row) => row.id)).toEqual(["m3", "m1"]);
    expect(period.total).toBe("2");
    expect(period.sent).toBe("1");
    expect(period.scheduled).toBe("0");

    const fromOnly = buildCampaignPrint({ messages: MESSAGES, filters: { dal: "2026-03-20" } });
    expect(fromOnly.title).toBe("Distinta comunicazioni – Dal 20/03/2026");
    expect(fromOnly.filterLabels).toEqual(["Dal 20/03/2026"]);
    expect(fromOnly.rows.map((row) => row.id)).toEqual(["m2"]);
    expect(fromOnly.scheduled).toBe("1");

    const toOnly = buildCampaignPrint({ messages: MESSAGES, filters: { al: "2026-03-08" } });
    expect(toOnly.title).toBe("Distinta comunicazioni – Al 08/03/2026");
    expect(toOnly.filterLabels).toEqual(["Al 08/03/2026"]);
    expect(toOnly.rows.map((row) => row.id)).toEqual(["m5", "m6"]);

    const combined = buildCampaignPrint({
      messages: MESSAGES,
      filters: { stato: "inviata", testo: "assemblea", dal: "2026-03-10", al: "2026-03-11" },
    });
    expect(combined.title).toBe(
      "Distinta comunicazioni – Stato Inviata · Testo «assemblea» · Periodo 10/03/2026 – 11/03/2026",
    );
    expect(combined.filterLabels).toEqual(["Stato Inviata", "Testo «assemblea»", "Periodo 10/03/2026 – 11/03/2026"]);
    expect(combined.rows.map((row) => row.id)).toEqual(["m1"]);

    const invalid = buildCampaignPrint({ messages: MESSAGES, filters: { dal: "2026-02-30", al: "non-valida" } });
    expect(invalid.title).toBe("Distinta comunicazioni – tutte le comunicazioni");
    expect(invalid.filterLabels).toEqual([]);
    expect(invalid.rows).toHaveLength(6);
  });

  it("gestisce elenchi vuoti e righe senza dati", () => {
    const empty = buildCampaignPrint({ messages: MESSAGES, filters: { stato: "annullata", testo: "assemblea" } });
    expect(empty.rows).toEqual([]);
    expect(empty.total).toBe("0");
    expect(empty.sent).toBe("0");
    expect(empty.scheduled).toBe("0");
    expect(empty.filterLabels).toEqual(["Stato Annullata", "Testo «assemblea»"]);

    const sparse = buildCampaignPrint({
      messages: [null, { id: "ok", title: "Solo titolo", status: "inviata", createdAt: "2026-03-01T10:00:00Z" }],
    });
    expect(sparse.rows).toHaveLength(1);
    expect(sparse.rows[0]).toMatchObject({
      id: "ok",
      title: "Solo titolo",
      subject: "—",
      category: "—",
      channels: "—",
      status: "Inviata",
      deliveries: "0/0",
    });
  });
});

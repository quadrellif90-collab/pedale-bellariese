import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_STATUSES,
  filterCampaigns,
  hasCampaignFilters,
  normalizeCampaignFilters,
} from "../src/lib/campaign-filters";

const MESSAGES = [
  {
    id: "m1",
    title: "Assemblea soci",
    subject: "Convocazione assemblea",
    bodyMd: "Ordine del giorno",
    status: "inviata",
    createdAt: "2026-03-10T10:00:00Z",
  },
  {
    id: "m2",
    title: "Giro di primavera",
    subject: "Iscrizioni aperte",
    bodyMd: "Le iscrizioni sono aperte",
    status: "programmata",
    createdAt: "2026-03-12T10:00:00Z",
  },
  {
    id: "m3",
    title: "Cena sociale",
    subject: "Menu della serata",
    bodyMd: "Cena e premiazioni",
    status: "in_invio",
    createdAt: "2026-03-11T10:00:00Z",
  },
  {
    id: "m4",
    title: "Promemoria quote",
    subject: "Quote 2026",
    bodyMd: "Ricorda di pagare la quota",
    status: "bozza",
    createdAt: "2026-03-09T10:00:00Z",
  },
  {
    id: "m5",
    title: "Uscita annullata",
    subject: "Uscita di domenica annullata",
    bodyMd: "Maltempo",
    status: "annullata",
    createdAt: "2026-03-08T10:00:00Z",
  },
  {
    id: "m6",
    title: "Comunicazione senza oggetto",
    subject: "",
    status: "inviata",
    createdAt: "2026-03-07T10:00:00Z",
  },
];

describe("filtri comunicazioni inviate: normalizzazione", () => {
  it("normalizza testo e stato in minuscolo, accettando spazi e trattini", () => {
    expect(normalizeCampaignFilters({ testo: "  Giro  ", stato: " In invio " })).toEqual({
      q: "Giro",
      status: "in_invio",
      from: "",
      to: "",
    });
    expect(normalizeCampaignFilters({ q: "assemblea", status: "PROGRAMMATA" })).toEqual({
      q: "assemblea",
      status: "programmata",
      from: "",
      to: "",
    });
    expect(normalizeCampaignFilters({ stato: "in-invio" }).status).toBe("in_invio");
    expect(normalizeCampaignFilters({ stato: "sconosciuto", testo: "" })).toEqual({
      q: "",
      status: "",
      from: "",
      to: "",
    });
    expect(normalizeCampaignFilters({})).toEqual({ q: "", status: "", from: "", to: "" });
    expect(CAMPAIGN_STATUSES.map((status) => status.value)).toEqual([
      "bozza",
      "programmata",
      "in_invio",
      "inviata",
      "annullata",
    ]);
    expect(CAMPAIGN_STATUSES.map((status) => status.label)).toEqual([
      "Bozza",
      "Programmata",
      "In invio",
      "Inviata",
      "Annullata",
    ]);
  });

  it("normalizza il periodo dal/al, scartando date vuote o non valide", () => {
    expect(normalizeCampaignFilters({ dal: " 2026-03-10 ", al: "2026-03-12" })).toEqual({
      q: "",
      status: "",
      from: "2026-03-10",
      to: "2026-03-12",
    });
    expect(normalizeCampaignFilters({ from: "2026-03-01", to: "2026-03-31" })).toEqual({
      q: "",
      status: "",
      from: "2026-03-01",
      to: "2026-03-31",
    });
    expect(normalizeCampaignFilters({ dal: "2026-02-30", al: "10/03/2026" })).toEqual({
      q: "",
      status: "",
      from: "",
      to: "",
    });
    expect(normalizeCampaignFilters({ dal: "   ", al: "sconosciuta" })).toEqual({
      q: "",
      status: "",
      from: "",
      to: "",
    });
  });

  it("dice se almeno un filtro è impostato", () => {
    expect(hasCampaignFilters({ testo: "giro" })).toBe(true);
    expect(hasCampaignFilters({ stato: "inviata" })).toBe(true);
    expect(hasCampaignFilters({ dal: "2026-03-10" })).toBe(true);
    expect(hasCampaignFilters({ al: "2026-03-10" })).toBe(true);
    expect(hasCampaignFilters({ dal: "2026-02-30" })).toBe(false);
    expect(hasCampaignFilters({ testo: "   ", stato: "" })).toBe(false);
    expect(hasCampaignFilters({})).toBe(false);
  });
});

describe("filtri comunicazioni inviate: applicazione", () => {
  it("filtra per ciascuno stato conservando l'ordine delle righe", () => {
    expect(filterCampaigns(MESSAGES, { stato: "bozza" }).map((m) => m.id)).toEqual(["m4"]);
    expect(filterCampaigns(MESSAGES, { stato: "programmata" }).map((m) => m.id)).toEqual(["m2"]);
    expect(filterCampaigns(MESSAGES, { stato: "in_invio" }).map((m) => m.id)).toEqual(["m3"]);
    expect(filterCampaigns(MESSAGES, { stato: "inviata" }).map((m) => m.id)).toEqual(["m1", "m6"]);
    expect(filterCampaigns(MESSAGES, { stato: "annullata" }).map((m) => m.id)).toEqual(["m5"]);
  });

  it("filtra per testo su titolo e oggetto senza distinzione di maiuscole", () => {
    expect(filterCampaigns(MESSAGES, { testo: "assemblea" }).map((m) => m.id)).toEqual(["m1"]);
    expect(filterCampaigns(MESSAGES, { testo: "QUOTE 2026" }).map((m) => m.id)).toEqual(["m4"]);
    expect(filterCampaigns(MESSAGES, { testo: "promemoria" }).map((m) => m.id)).toEqual(["m4"]);
    expect(filterCampaigns(MESSAGES, { testo: "premiazioni" })).toEqual([]);
  });

  it("combina stato e testo, restituisce tutto senza filtri e gestisce elenchi vuoti", () => {
    expect(filterCampaigns(MESSAGES, { stato: "inviata", testo: "assemblea" }).map((m) => m.id)).toEqual(["m1"]);
    expect(filterCampaigns(MESSAGES, { stato: "inviata", testo: "giro" })).toEqual([]);
    expect(filterCampaigns(MESSAGES).map((m) => m.id)).toEqual(["m1", "m2", "m3", "m4", "m5", "m6"]);
    expect(filterCampaigns(MESSAGES, { testo: "   ", stato: "boh" }).map((m) => m.id)).toHaveLength(6);
    expect(filterCampaigns([], { testo: "giro" })).toEqual([]);
    expect(filterCampaigns([null, { id: "ok", title: "Giro" }], { testo: "giro" }).map((m) => m.id)).toEqual(["ok"]);
  });

  it("filtra per periodo dal/al inclusivo sulla data mostrata conservando l'ordine", () => {
    expect(filterCampaigns(MESSAGES, { dal: "2026-03-10", al: "2026-03-11" }).map((m) => m.id)).toEqual(["m1", "m3"]);
    expect(filterCampaigns(MESSAGES, { dal: "2026-03-10", al: "2026-03-10" }).map((m) => m.id)).toEqual(["m1"]);
    expect(filterCampaigns(MESSAGES, { dal: "2026-03-12" }).map((m) => m.id)).toEqual(["m2"]);
    expect(filterCampaigns(MESSAGES, { al: "2026-03-07" }).map((m) => m.id)).toEqual(["m6"]);
    expect(filterCampaigns(MESSAGES, { dal: "2026-02-30", al: "non-valida" }).map((m) => m.id)).toEqual([
      "m1",
      "m2",
      "m3",
      "m4",
      "m5",
      "m6",
    ]);
    expect(filterCampaigns(MESSAGES, { dal: "2026-04-01" })).toEqual([]);
  });

  it("usa la data di programmazione per le programmate e invio o creazione per le altre", () => {
    const rows = [
      {
        id: "programmata",
        title: "Programmata",
        status: "programmata",
        createdAt: "2026-03-01T10:00:00Z",
        scheduledAt: "2026-03-20T08:00:00Z",
      },
      {
        id: "programmata-senza-data",
        title: "Programmata senza data",
        status: "programmata",
        createdAt: "2026-03-02T10:00:00Z",
      },
      {
        id: "inviata-con-programmazione",
        title: "Inviata",
        status: "inviata",
        createdAt: "2026-03-03T10:00:00Z",
        scheduledAt: "2026-03-25T08:00:00Z",
        sentAt: "2026-03-05T09:00:00Z",
      },
    ];
    expect(filterCampaigns(rows, { dal: "2026-03-20", al: "2026-03-20" }).map((m) => m.id)).toEqual(["programmata"]);
    expect(filterCampaigns(rows, { dal: "2026-03-01", al: "2026-03-01" }).map((m) => m.id)).toEqual([]);
    expect(filterCampaigns(rows, { dal: "2026-03-02", al: "2026-03-02" }).map((m) => m.id)).toEqual(["programmata-senza-data"]);
    expect(filterCampaigns(rows, { dal: "2026-03-05", al: "2026-03-05" }).map((m) => m.id)).toEqual(["inviata-con-programmazione"]);
    expect(filterCampaigns(rows, { dal: "2026-03-03", al: "2026-03-03" }).map((m) => m.id)).toEqual([]);
  });

  it("confronta il periodo con il giorno di Roma e combina con stato e testo", () => {
    const rows = [
      {
        id: "notte",
        title: "Messaggio a cavallo di mezzanotte",
        subject: "Roma",
        status: "inviata",
        createdAt: "2026-03-10T23:30:00Z",
      },
      {
        id: "giorno",
        title: "Messaggio del mattino",
        subject: "Roma",
        status: "inviata",
        createdAt: "2026-03-10T09:00:00Z",
      },
    ];
    expect(filterCampaigns(rows, { dal: "2026-03-11", al: "2026-03-11" }).map((m) => m.id)).toEqual(["notte"]);
    expect(filterCampaigns(rows, { dal: "2026-03-10", al: "2026-03-10" }).map((m) => m.id)).toEqual(["giorno"]);
    expect(
      filterCampaigns(MESSAGES, { dal: "2026-03-10", al: "2026-03-11", stato: "inviata", testo: "assemblea" }).map((m) => m.id),
    ).toEqual(["m1"]);
    expect(filterCampaigns(MESSAGES, { dal: "2026-03-10", al: "2026-03-11", stato: "bozza" })).toEqual([]);
    expect(
      filterCampaigns(MESSAGES, normalizeCampaignFilters({ dal: "2026-03-10", al: "2026-03-11", stato: "inviata" })).map(
        (m) => m.id,
      ),
    ).toEqual(["m1"]);
    expect(
      filterCampaigns(MESSAGES, { from: "2026-03-10", to: "2026-03-11", status: "inviata" }).map((m) => m.id),
    ).toEqual(["m1"]);
  });
});

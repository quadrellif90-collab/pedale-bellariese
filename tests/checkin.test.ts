import { describe, expect, it } from "vitest";
import {
  activeEventRegistration,
  buildCheckinRows,
  buildSelectedCheckinRow,
  checkinEventChoices,
  checkinLink,
  checkinSecret,
  checkinToken,
  checkinWarnings,
  eventCheckinCounts,
  pickCheckinEvent,
  romeDay,
  searchCheckinMembers,
  sortCheckinRows,
  verifyCheckinToken,
} from "../src/lib/checkin";
import { qrDataUrl, qrMatrix, qrSvg } from "../src/lib/qr";

const SECRET = "checkin_test_secret";
const EVENT_ID = "ev1";
const YEAR = 2026;

const MEMBERS = [
  { id: "m1", firstName: "Mario", lastName: "Rossi", fiscalCode: "RSSMRA85M01H294X" },
  { id: "m2", firstName: "Anna", lastName: "Bianchi", fiscalCode: "BNCNNA90A01H294Y" },
  { id: "m3", firstName: "Luca", lastName: "Verdi", fiscalCode: "VRDLCU85M01H294Z" },
  { id: "m4", firstName: "Sara", lastName: "Neri", fiscalCode: "NRESRA92A41H294W" },
];

const CERTS = [
  { id: "c1", memberId: "m1", expiresOn: "2099-12-31", reviewStatus: "approvato" },
  { id: "c2", memberId: "m2", expiresOn: "2020-01-01", reviewStatus: "approvato" },
];

const MEMBERSHIPS = [
  { id: "t1", memberId: "m1", seasonYear: 2026, paymentStatus: "pagato" },
  { id: "t2", memberId: "m2", seasonYear: 2026, paymentStatus: "da_pagare" },
];

const REGISTRATIONS = [
  { id: "r1", eventId: "ev1", memberId: "m2", status: "confermata", registeredAt: "2026-06-01T10:00:00Z" },
  { id: "r2", eventId: "ev1", memberId: "m1", status: "confermata", registeredAt: "2026-06-01T09:00:00Z", checkedInAt: "2026-06-14T07:14:00Z" },
  { id: "r3", eventId: "ev1", memberId: "m3", status: "lista_attesa", registeredAt: "2026-06-02T10:00:00Z" },
  { id: "r4", eventId: "ev1", memberId: "m4", status: "annullata", registeredAt: "2026-06-02T11:00:00Z" },
  { id: "r5", eventId: "altro", memberId: "m4", status: "confermata", registeredAt: "2026-06-02T11:00:00Z" },
];

const DATA = { eventId: EVENT_ID, registrations: REGISTRATIONS, members: MEMBERS, certs: CERTS, memberships: MEMBERSHIPS, year: YEAR };

describe("link personale del check-in", () => {
  it("firma e verifica il token del socio", () => {
    const token = checkinToken("m1", SECRET);
    expect(token.startsWith("m1.")).toBe(true);
    expect(token.split(".")[1]).toHaveLength(20);
    expect(token).not.toContain("RSSMRA");
    expect(verifyCheckinToken(token, SECRET)).toBe("m1");
    expect(verifyCheckinToken(token, "altro segreto")).toBe("");
    expect(verifyCheckinToken(token.replace(/.$/, (c) => (c === "0" ? "1" : "0")), SECRET)).toBe("");
    expect(verifyCheckinToken("m1", SECRET)).toBe("");
    expect(verifyCheckinToken("m2." + token.split(".")[1], SECRET)).toBe("");
    expect(verifyCheckinToken("m1.", SECRET)).toBe("");
    expect(verifyCheckinToken("", SECRET)).toBe("");
    expect(checkinToken("", SECRET)).toBe("");
    expect(checkinToken("m1", "")).toBe("");
  });

  it("costruisce il link che apre il check-in con il socio selezionato", () => {
    const token = checkinToken("m1", SECRET);
    expect(checkinLink("https://pedale-bellariese.onrender.com/", "m1", SECRET)).toBe(
      `https://pedale-bellariese.onrender.com/gestione/check-in?socio=${encodeURIComponent(token)}`,
    );
    expect(checkinLink("", "", SECRET)).toBe("");
  });

  it("usa checkin_secret con ripiego sul cron", () => {
    expect(checkinSecret({ checkin_secret: "abc" })).toBe("abc");
    expect(checkinSecret({ cron_secret: "cron_x" })).toBe("cron_x::checkin");
    expect(checkinSecret({})).toBe("pedale-dev::checkin");
    expect(checkinSecret(null)).toBe("pedale-dev::checkin");
  });
});

describe("evento e ricerca del check-in", () => {
  const EVENTS = [
    { id: "e1", startAt: "2026-06-14T07:00:00Z", title: "Oggi A" },
    { id: "e2", startAt: "2026-06-14T15:00:00Z", title: "Oggi B" },
    { id: "e3", startAt: "2026-06-20T07:00:00Z", title: "Prossimo" },
    { id: "e4", startAt: "2026-06-01T07:00:00Z", title: "Passato" },
  ];

  it("calcola il giorno italiano di un istante ISO", () => {
    expect(romeDay("2026-06-14T07:00:00Z")).toBe("2026-06-14");
    expect(romeDay("2026-06-14T22:30:00Z")).toBe("2026-06-15");
    expect(romeDay("non una data")).toBe("");
    expect(romeDay("")).toBe("");
  });

  it("mette in cima gli eventi di oggi e sceglie quello di oggi se è l'unico", () => {
    expect(checkinEventChoices(EVENTS, "2026-06-14").map((e) => e.id)).toEqual(["e1", "e2", "e3", "e4"]);
    expect(checkinEventChoices(EVENTS, "2026-06-12").map((e) => e.id)).toEqual(["e1", "e2", "e3", "e4"]);
    expect(pickCheckinEvent(EVENTS, "2026-06-14")).toBeNull();
    expect(pickCheckinEvent(EVENTS.filter((e) => e.id !== "e2"), "2026-06-14")?.id).toBe("e1");
    expect(pickCheckinEvent(EVENTS, "2026-06-15")).toBeNull();
  });

  it("cerca il socio per nome, cognome o codice fiscale", () => {
    expect(searchCheckinMembers(MEMBERS, "verdi").map((m) => m.id)).toEqual(["m3"]);
    expect(searchCheckinMembers(MEMBERS, "Anna").map((m) => m.id)).toEqual(["m2"]);
    expect(searchCheckinMembers(MEMBERS, "rossi mario").map((m) => m.id)).toEqual(["m1"]);
    expect(searchCheckinMembers(MEMBERS, "rssmra").map((m) => m.id)).toEqual(["m1"]);
    expect(searchCheckinMembers(MEMBERS, " ")).toEqual([]);
    expect(searchCheckinMembers(MEMBERS, "nessuno")).toEqual([]);
  });

  it("trova l'iscrizione attiva del socio: confermata prima della lista d'attesa", () => {
    expect(activeEventRegistration(REGISTRATIONS, "m1", "ev1")?.id).toBe("r2");
    expect(activeEventRegistration(REGISTRATIONS, "m3", "ev1")?.status).toBe("lista_attesa");
    expect(activeEventRegistration(REGISTRATIONS, "m4", "ev1")).toBeNull();
    expect(activeEventRegistration(REGISTRATIONS, "m4", "altro")?.id).toBe("r5");
  });
});

describe("avvisi e righe del check-in", () => {
  const valid = { registration: { status: "confermata" }, cert: { expiresOn: "2099-12-31", reviewStatus: "approvato" }, membership: { paymentStatus: "pagato" }, year: YEAR };

  it("mostra un messaggio chiaro senza bloccare la presenza", () => {
    expect(checkinWarnings(valid)).toEqual([]);
    expect(checkinWarnings({ ...valid, registration: null })).toContain("Non iscritto all'evento: con «Presente» si aggiunge a mano.");
    expect(checkinWarnings({ ...valid, registration: { status: "lista_attesa" } })).toContain("In lista d'attesa: «Presente» lo conferma e segna la presenza.");
    expect(checkinWarnings({ ...valid, cert: { expiresOn: "2020-01-01", reviewStatus: "approvato" } })).toContain("Certificato medico scaduto.");
    expect(checkinWarnings({ ...valid, cert: { expiresOn: "2099-12-31", reviewStatus: "rifiutato" } })).toContain("Certificato medico rifiutato.");
    expect(checkinWarnings({ ...valid, cert: null })).toContain("Nessun certificato medico caricato.");
    expect(checkinWarnings({ ...valid, cert: { expiresOn: "2099-12-31", reviewStatus: "in_attesa" } })).toContain("Certificato medico in attesa di verifica.");
    expect(checkinWarnings({ ...valid, membership: null })).toContain("Nessun tesseramento per il 2026.");
    expect(checkinWarnings({ ...valid, membership: { paymentStatus: "da_pagare" } })).toContain("Quota 2026 non pagata (Da pagare).");
    expect(checkinWarnings({ ...valid, membership: { paymentStatus: "esente" } })).toEqual([]);
  });

  it("elenca gli iscritti confermati: prima chi non è presente, poi i presenti in fondo", () => {
    const rows = buildCheckinRows(DATA);
    expect(rows.map((r) => r.name)).toEqual(["Anna Bianchi", "Mario Rossi"]);
    expect(rows[0]).toMatchObject({ checkedInAt: "", checkedInTime: "", certificateLabel: "Scaduto", certificateTone: "danger", feeLabel: "Da pagare", feeTone: "warn", registrationStatus: "confermata" });
    expect(rows[0].warnings).toEqual(["Certificato medico scaduto.", "Quota 2026 non pagata (Da pagare)."]);
    expect(rows[1]).toMatchObject({ checkedInAt: "2026-06-14T07:14:00.000Z", checkedInTime: "09:14", certificateLabel: "Valido", certificateTone: "ok", feeLabel: "Pagato", feeTone: "ok" });
    expect(rows[1].warnings).toEqual([]);
    expect(rows[1].fiscalCode).toBe("RSSMRA85M01H294X");
  });

  it("con la ricerca mostra anche chi non è iscritto, con l'avviso e senza iscrizione", () => {
    const rows = buildCheckinRows({ ...DATA, query: "neri" });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "Sara Neri", registrationId: "", registrationStatus: "" });
    expect(rows[0].warnings[0]).toContain("Non iscritto all'evento");
    const waitlist = buildCheckinRows({ ...DATA, query: "verdi" });
    expect(waitlist[0]).toMatchObject({ registrationId: "r3", registrationStatus: "lista_attesa" });
    expect(waitlist[0].warnings).toContain("In lista d'attesa: «Presente» lo conferma e segna la presenza.");
    expect(buildCheckinRows({ ...DATA, query: "nessuno" })).toEqual([]);
  });

  it("prepara la riga del socio selezionato dal QR e il contatore presenze", () => {
    const selected = buildSelectedCheckinRow({ ...DATA, memberId: "m3" });
    expect(selected).not.toBeNull();
    expect(selected!.name).toBe("Luca Verdi");
    expect(selected!.warnings).toContain("In lista d'attesa: «Presente» lo conferma e segna la presenza.");
    expect(buildSelectedCheckinRow({ ...DATA, memberId: "nope" })).toBeNull();
    expect(eventCheckinCounts(REGISTRATIONS, "ev1")).toEqual({ present: 1, expected: 2 });
    expect(eventCheckinCounts([], "ev1")).toEqual({ present: 0, expected: 0 });
  });

  it("ordina i presenti in fondo per ora di arrivo", () => {
    const rows = buildCheckinRows(DATA);
    expect(sortCheckinRows([...rows].reverse()).map((r) => r.name)).toEqual(["Anna Bianchi", "Mario Rossi"]);
    const sorted = sortCheckinRows([
      { ...rows[0], name: "Zeta", checkedInAt: "" },
      { ...rows[0], name: "Alfa", checkedInAt: "" },
    ]);
    expect(sorted.map((r) => r.name)).toEqual(["Alfa", "Zeta"]);
  });
});

describe("codice QR del link personale", () => {
  it("genera una matrice QR valida con i pattern di posizione", () => {
    const matrix = qrMatrix("https://pedale-bellariese.onrender.com/gestione/check-in?socio=abc");
    const n = matrix.length;
    expect(n).toBeGreaterThanOrEqual(21);
    expect((n - 17) % 4).toBe(0);
    for (const row of matrix) expect(row).toHaveLength(n);
    // Pattern di posizione in alto a sinistra: 7×7, anello scuro, anello chiaro e centro 3×3 scuro.
    expect(matrix[0][0]).toBe(true);
    expect(matrix[0][6]).toBe(true);
    expect(matrix[6][0]).toBe(true);
    expect(matrix[6][6]).toBe(true);
    expect(matrix[0][7]).toBe(false);
    expect(matrix[1][1]).toBe(false);
    expect(matrix[2][2]).toBe(true);
    expect(matrix[3][3]).toBe(true);
    expect(matrix[5][5]).toBe(false);
    // Timing pattern: riga 6 alterna scuro/chiaro dal modulo 8.
    expect(matrix[6][8]).toBe(true);
    expect(matrix[6][9]).toBe(false);
    // Modulo fisso scuro in basso a sinistra del formato.
    expect(matrix[n - 8][8]).toBe(true);
  });

  it("scrive l'SVG e la data URL per l'immagine", () => {
    const svg = qrSvg("ciao", { margin: 2 });
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('viewBox="0 0 25 25"');
    expect(svg).toContain('fill="#001319"');
    expect(svg).toContain("aria-label=\"Codice QR\"");
    const url = qrDataUrl("ciao");
    expect(url.startsWith("data:image/svg+xml;utf8,")).toBe(true);
    expect(decodeURIComponent(url.slice(url.indexOf(",") + 1))).toContain("<svg");
    expect(qrMatrix("ciao").length).toBe(21);
  });
});

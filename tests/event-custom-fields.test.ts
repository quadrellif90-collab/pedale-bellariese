import { describe, expect, it } from "vitest";
import {
  answersList,
  fieldIdFromLabel,
  parseCustomFields,
  parseAnswers,
  serializeCustomFields,
  splitFieldOptions,
  validateEventAnswers,
  type EventCustomField,
} from "../src/lib/event-custom-fields";

const FIELDS: EventCustomField[] = [
  { id: "taglia", label: "Taglia maglia", type: "select", required: true, order: 1, options: ["S", "M", "L"] },
  { id: "note", label: "Note alimentari", type: "textarea", required: false, order: 2, options: [] },
  { id: "regolamento", label: "Accetto il regolamento", type: "checkbox", required: true, order: 3, options: [] },
];

describe("schema dei campi personalizzati", () => {
  it("legge lo schema da stringa JSON o elenco e ordina per ordine", () => {
    const parsed = parseCustomFields(JSON.stringify([
      { id: "b", label: "Secondo", type: "text", order: 2 },
      { id: "a", label: "Primo", type: "textarea", required: true, order: 1 },
    ]));
    expect(parsed.map((f) => f.id)).toEqual(["a", "b"]);
    expect(parsed[0]).toMatchObject({ label: "Primo", type: "textarea", required: true, order: 1, options: [] });
    expect(parseCustomFields("non json")).toEqual([]);
    expect(parseCustomFields(null)).toEqual([]);
  });

  it("scarta le righe senza etichetta o con scelta singola senza opzioni", () => {
    const parsed = parseCustomFields([
      { label: "  ", type: "text" },
      { label: "Senza opzioni", type: "select", options: [" ", ""] },
      { label: "Valido", type: "select", options: "S, M; L\nS" },
      { label: "", type: "checkbox" },
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({ label: "Valido", type: "select", options: ["S", "M", "L"] });
  });

  it("genera identificativi stabili e univoci dall'etichetta", () => {
    expect(fieldIdFromLabel("Taglia maglia")).toBe("taglia-maglia");
    expect(fieldIdFromLabel("Perché?")).toBe("perche");
    expect(fieldIdFromLabel("Taglia maglia", ["taglia-maglia"])).toBe("taglia-maglia-2");
    expect(fieldIdFromLabel("...", [])).toBe("campo");
    const parsed = parseCustomFields([
      { label: "Taglia", type: "text", order: 1 },
      { label: "Taglia", type: "text", order: 2 },
    ]);
    expect(parsed.map((f) => f.id)).toEqual(["taglia", "taglia-2"]);
  });

  it("normalizza tipo sconosciuto, lunghezze e serializzazione", () => {
    const long = "x".repeat(200);
    const parsed = parseCustomFields([
      { label: long, type: "text", order: 1 },
      { id: "Not Valid!", label: "  Domanda?  ", type: "strano", order: "3" },
    ]);
    expect(parsed.map((f) => f.id)).toEqual(["x".repeat(40), "domanda"]);
    const second = parsed[1];
    expect(second.type).toBe("text");
    expect(second.order).toBe(3);
    expect(second.label).toBe("Domanda?");
    expect(parsed[0].label).toHaveLength(120);
    expect(JSON.parse(serializeCustomFields(parsed))).toEqual(parsed);
    expect(splitFieldOptions("a, b; c\na")).toEqual(["a", "b", "c"]);
  });
});

describe("risposte alle iscrizioni", () => {
  it("accetta risposte valide e normalizza caselle e testi", () => {
    const result = validateEventAnswers(FIELDS, {
      taglia: "M",
      note: "  Vegano  ",
      regolamento: "on",
    });
    expect(result).toEqual({
      ok: true,
      answers: { taglia: "M", note: "Vegano", regolamento: true },
    });
  });

  it("richiede i campi obbligatori (testo, scelta e casella)", () => {
    expect(validateEventAnswers(FIELDS, { regolamento: "on", taglia: "" }).ok).toBe(false);
    const missingCheck = validateEventAnswers(FIELDS, { taglia: "S" });
    expect(missingCheck.ok).toBe(false);
    expect((missingCheck as { error?: string }).error).toContain("Accetto il regolamento");
  });

  it("rifiuta scelte non presenti tra le opzioni e limita la lunghezza", () => {
    const invalid = validateEventAnswers(FIELDS, { taglia: "XXL", regolamento: "on" });
    expect(invalid.ok).toBe(false);
    expect((invalid as { error?: string }).error).toContain("Taglia maglia");
    const long = validateEventAnswers(FIELDS, { taglia: "S", note: "a".repeat(3000), regolamento: "on" });
    expect(long.ok).toBe(true);
    expect(String((long as { answers?: Record<string, unknown> }).answers?.note || "")).toHaveLength(2000);
  });

  it("le caselle facoltative valgono No quando non spuntate", () => {
    const optional: EventCustomField[] = [{ id: "ok", label: "Newsletter", type: "checkbox", required: false, order: 1, options: [] }];
    const res = validateEventAnswers(optional, {});
    expect(res).toEqual({ ok: true, answers: { ok: false } });
  });

  it("formatta le risposte per elenco iscritti ed export", () => {
    const listed = answersList(FIELDS, JSON.stringify({ taglia: "S", note: "", regolamento: true }));
    expect(listed).toEqual([
      { id: "taglia", label: "Taglia maglia", value: "S" },
      { id: "regolamento", label: "Accetto il regolamento", value: "Sì" },
    ]);
    expect(answersList(FIELDS, "")).toEqual([]);
    expect(answersList(FIELDS, JSON.stringify({ regolamento: false }))).toEqual([
      { id: "regolamento", label: "Accetto il regolamento", value: "No" },
    ]);
    expect(parseAnswers('{"taglia":"L"}')).toEqual({ taglia: "L" });
    expect(parseAnswers("rotto")).toEqual({});
  });
});

describe("export iscrizioni con i campi personalizzati", () => {
  it("aggiunge una colonna per campo e riporta le risposte", async () => {
    const { buildRegistrationsExport, registrationExportColumns } = await import("../src/lib/exports");
    const columns = registrationExportColumns(FIELDS);
    expect(columns.map((c) => c.header)).toEqual([
      "Socio",
      "Email",
      "Stato",
      "Pagamento",
      "Pettorale",
      "Iscritto il",
      "Note",
      "Taglia maglia",
      "Note alimentari",
      "Accetto il regolamento",
    ]);
    const members = [{ id: "m1", firstName: "Mario", lastName: "Rossi", email: "mario@example.it" }];
    const rows = buildRegistrationsExport(
      [{ id: "r1", memberId: "m1", status: "confermata", paymentStatus: "pagato", registeredAt: "2026-04-01T10:00:00Z", answers: JSON.stringify({ taglia: "L", regolamento: true }) }],
      members,
      FIELDS,
    );
    expect(rows[0]).toMatchObject({ member: "Mario Rossi", cf_taglia: "L", cf_note: "", cf_regolamento: "Sì" });
    const plain = buildRegistrationsExport(
      [{ id: "r1", memberId: "m1", status: "confermata", paymentStatus: "pagato", registeredAt: "2026-04-01T10:00:00Z" }],
      members,
    );
    expect(plain[0].cf_taglia).toBeUndefined();
  });
});

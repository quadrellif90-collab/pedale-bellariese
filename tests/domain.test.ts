import { describe, expect, it } from "vitest";
import {
  campaignEffectiveStatus,
  certificateStatus,
  eventRegistrationState,
  memberHasTag,
  parseOffsets,
  upcomingBirthdays,
} from "../src/lib/domain";

describe("certificateStatus", () => {
  const today = "2026-06-01";
  it("senza certificato è assente", () => {
    expect(certificateStatus(null, 30, today).code).toBe("assente");
  });
  it("in attesa resta in attesa anche se la data è passata", () => {
    expect(certificateStatus({ review_status: "in_attesa", expires_on: "2020-01-01" }, 30, today).code).toBe("in_attesa");
  });
  it("calcola scaduto, in scadenza e valido", () => {
    expect(certificateStatus({ review_status: "approvato", expires_on: "2026-05-31" }, 30, today).code).toBe("scaduto");
    expect(certificateStatus({ review_status: "approvato", expires_on: "2026-06-20" }, 30, today).code).toBe("in_scadenza");
    expect(certificateStatus({ review_status: "approvato", expires_on: "2026-12-31" }, 30, today).code).toBe("valido");
  });
  it("accetta la chiusura della finestra", () => {
    expect(certificateStatus({ review_status: "approvato", expires_on: "2026-06-15" }, 30, today).daysLeft).toBe(14);
  });
});

describe("campaignEffectiveStatus", () => {
  const now = "2026-06-10T10:00:00.000Z";
  const base = { status: "open", opens_at: "2026-06-01T00:00:00.000Z", closes_at: "2026-06-20T00:00:00.000Z" };
  it("aperta dentro la finestra", () => {
    expect(campaignEffectiveStatus(base, now)).toBe("open");
  });
  it("pianificata prima dell'apertura", () => {
    expect(campaignEffectiveStatus({ ...base, opens_at: "2026-06-15T00:00:00.000Z" }, now)).toBe("scheduled");
  });
  it("chiusa dopo la scadenza", () => {
    expect(campaignEffectiveStatus({ ...base, closes_at: "2026-06-05T00:00:00.000Z" }, now)).toBe("closed");
  });
  it("bozza resta bozza", () => {
    expect(campaignEffectiveStatus({ ...base, status: "draft" }, now)).toBe("draft");
  });
});

describe("eventRegistrationState", () => {
  const now = "2026-06-10T10:00:00.000Z";
  const event = { status: "published", reg_opens_at: "2026-06-01T00:00:00.000Z", reg_closes_at: "2026-06-20T00:00:00.000Z" };
  it("aperte nella finestra", () => {
    expect(eventRegistrationState(event, now).open).toBe(true);
  });
  it("chiuse se non pubblicato", () => {
    expect(eventRegistrationState({ ...event, status: "draft" }, now).open).toBe(false);
  });
  it("chiuse dopo la scadenza", () => {
    expect(eventRegistrationState({ ...event, reg_closes_at: "2026-06-09T00:00:00.000Z" }, now).open).toBe(false);
  });
});

describe("parseOffsets", () => {
  it("ordina, deduplica e ignora valori non validi", () => {
    expect(parseOffsets("7, 30, 7, -2, abc, 999, 0, 1")).toEqual([30, 7, 1, 0]);
  });
  it("usa il fallback se vuoto", () => {
    expect(parseOffsets("", "10, 5")).toEqual([10, 5]);
  });
});

describe("memberHasTag", () => {
  it("confronta i tag senza distinguere maiuscole e spazi", () => {
    expect(memberHasTag({ tags: ["Under23", "Agonista"] }, " under23 ")).toBe(true);
    expect(memberHasTag({ tags: "under23, agonista" }, "agonista")).toBe(true);
    expect(memberHasTag({ tags: ["under23"] }, "master")).toBe(false);
    expect(memberHasTag({ tags: ["under23"] }, "")).toBe(false);
  });
});

describe("upcomingBirthdays", () => {
  it("trova i compleanni nei prossimi 30 giorni con l'età che compiono", () => {
    const rows = upcomingBirthdays(
      [
        { $id: "1", first_name: "Mario", last_name: "Rossi", birth_date: "1990-06-15" },
        { $id: "2", first_name: "Anna", last_name: "Bianchi", birth_date: "1985-12-01" },
      ],
      30,
      "2026-06-01",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].member.first_name).toBe("Mario");
    expect(rows[0].days).toBe(14);
    expect(rows[0].turning).toBe(36);
  });
});

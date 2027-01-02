import { describe, expect, it } from "vitest";
import {
  isMemberAwaitingActivation,
  matchesMemberQueueFilter,
  memberQueueCounts,
  memberQueueKinds,
} from "@/lib/member-approval-queue";

describe("coda unica soci", () => {
  it("non tratta le schede importate in attesa come richieste di iscrizione", () => {
    const imported = { status: "in_attesa", source: "import" };
    expect(memberQueueKinds(imported)).toEqual([]);
    expect(isMemberAwaitingActivation(imported)).toBe(true);
    expect(matchesMemberQueueFilter(imported, "da-approvare")).toBe(false);
    expect(matchesMemberQueueFilter(imported, "attivazione")).toBe(true);
  });

  it("classifica iscrizione, collegamento e cambio email senza duplicare la scheda", () => {
    const members = [
      { status: "in_attesa", source: "modulo-iscrizione", enrollmentRequestNumber: "IS-2027-0001" },
      { status: "in_attesa", source: "registrazione-libera", linkSuggestedMemberId: "m1", linkRequestStatus: "pronta_admin" },
      { status: "in_attesa", emailChangeRequest: { status: "in_attesa_admin" } },
      { status: "in_attesa", source: "import" },
      { status: "attivo" },
    ];
    expect(memberQueueCounts(members)).toEqual({
      daApprovare: 3,
      iscrizione: 1,
      collegamento: 1,
      cambioEmail: 1,
      attivazione: 1,
    });
    expect(matchesMemberQueueFilter(members[1], "collegamento")).toBe(true);
    expect(matchesMemberQueueFilter(members[2], "cambio-email")).toBe(true);
  });

  it("esclude contatti senza invito e richieste già decise", () => {
    expect(isMemberAwaitingActivation({ status: "in_attesa", contactOnly: true })).toBe(false);
    expect(memberQueueKinds({ status: "in_attesa", linkSuggestedMemberId: "m1", linkRequestStatus: "rifiutata" })).toEqual([]);
    expect(memberQueueKinds({ status: "in_attesa", emailChangeRequest: { status: "in_attesa_verifica" } })).toEqual([]);
  });
});

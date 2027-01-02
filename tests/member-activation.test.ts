import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  legacyMemberInviteFingerprints,
  memberActivationClaimIsStale,
  memberActivationState,
  memberInviteFingerprint,
  memberInviteTokenHash,
  memberInviteTokenHashMatches,
} from "@/lib/member-activation";

const pending = {
  inviteStatus: "in_attesa",
  inviteNonce: "nonce-1",
  inviteEmail: "Socio@Example.it",
  inviteRoleIds: ["admin", "atleta"],
  invitePermissionOverrides: { grant: [], deny: [] },
};

describe("attivazione invito socio idempotente", () => {
  it("claim e completamento non cambiano impronta firmata", () => {
    const before = memberInviteFingerprint(pending);
    expect(memberInviteFingerprint({ ...pending, inviteStatus: "elaborazione" })).toBe(before);
    expect(memberInviteFingerprint({ ...pending, inviteStatus: "usato" })).toBe(before);
    expect(memberInviteFingerprint({ ...pending, inviteNonce: "revoked-2" })).not.toBe(before);
  });

  it("accetta impronte legacy degli inviti già emessi", () => {
    expect(legacyMemberInviteFingerprints(pending)).toEqual([
      "in_attesa|nonce-1|admin,atleta",
      "elaborazione|nonce-1|admin,atleta",
      "usato|nonce-1|admin,atleta",
    ]);
  });

  it("distingue pending, elaborazione, completato e revocato senza riaprire token", () => {
    expect(memberActivationState(pending, true)).toBe("pending");
    expect(memberActivationState({ ...pending, inviteStatus: "elaborazione" }, true)).toBe("processing");
    expect(memberActivationState({
      ...pending,
      inviteStatus: "usato",
      inviteNonce: "",
      inviteConsumedAt: "2027-01-02T18:27:00.000Z",
      userId: "u1",
      wizardCompletedAt: "2027-01-02T18:27:00.000Z",
    }, true)).toBe("completed");
    expect(memberActivationState({ ...pending, inviteStatus: "annullato" }, true)).toBe("revoked");
    expect(memberActivationState(pending, false)).toBe("invalid");
  });

  it("hash riconosce solo lo stesso link consumato", () => {
    const token = "2027-01-16.mac-di-prova";
    const member = { inviteTokenHash: memberInviteTokenHash(token) };
    expect(memberInviteTokenHashMatches(member, token)).toBe(true);
    expect(memberInviteTokenHashMatches(member, "2027-01-16.altro")).toBe(false);
    expect(memberInviteTokenHashMatches({}, token)).toBe(false);
  });

  it("claim interrotto da deploy/errore è recuperabile, claim recente no", () => {
    const now = Date.parse("2027-01-02T19:30:00.000Z");
    expect(memberActivationClaimIsStale({ inviteStatus: "elaborazione", inviteClaimedAt: "2027-01-02T19:29:00.000Z" }, now)).toBe(false);
    expect(memberActivationClaimIsStale({ inviteStatus: "elaborazione", inviteClaimedAt: "2027-01-02T19:19:00.000Z" }, now)).toBe(true);
    expect(memberActivationClaimIsStale({ inviteStatus: "elaborazione", userId: "u1" }, now)).toBe(false);
  });

  it("submit, post-step e pagina non trasformano successo in link scaduto", () => {
    const actions = readFileSync("src/app/actions.ts", "utf8");
    const page = readFileSync("src/app/attivazione/[memberId]/page.tsx", "utf8");
    const wizard = readFileSync("src/components/client/MemberActivationWizard.tsx", "utf8");
    expect(actions).toContain('if (state === "completed") redirect("/login?ok=attivazione-completata")');
    expect(actions).toContain("post-step");
    expect(actions).toContain("upsertDoc(COLLECTIONS.medicalCertificates");
    expect(page).toContain("Attivazione completata.");
    expect(page).toContain("Attivazione in elaborazione.");
    expect(page).toContain("Se hai appena completato i passi di attivazione");
    expect(wizard).toContain("Attivazione in corso…");
    expect(wizard).not.toContain("sessionStorage.removeItem(key)");
  });
});

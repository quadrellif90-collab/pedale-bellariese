import { describe, expect, it } from "vitest";
import { canShowMemberInvite, friendlyMemberInviteError } from "@/lib/member-invite";

describe("invito socio: visibilità e messaggi errore", () => {
  it("mostra invito solo per schede invitabili", () => {
    expect(canShowMemberInvite({ email: "a@example.test" })).toBe(true);
    expect(canShowMemberInvite({ email: "a@example.test", contactOnly: true })).toBe(false);
    expect(canShowMemberInvite({ email: "a@example.test", inviteDisabled: true })).toBe(false);
    expect(canShowMemberInvite({ email: "a@example.test", userId: "u1" })).toBe(false);
    expect(canShowMemberInvite({ email: "" })).toBe(false);
  });
  it("messaggi specifici senza corpo provider o dati personali", () => {
    expect(friendlyMemberInviteError(new Error("Questa scheda è solo contatto: invito disabilitato."))).toContain("solo contatto");
    expect(friendlyMemberInviteError(new Error("Possibile doppione email/CF"))).toContain("doppione");
    const brevo = friendlyMemberInviteError(new Error("Brevo ha rifiutato l'email (401): {\"message\":\"secret detail\"}"));
    expect(brevo).toContain("HTTP 401");
    expect(brevo).not.toContain("secret detail");
    expect(friendlyMemberInviteError(new Error("fetch failed"))).toContain("temporaneo");
    expect(friendlyMemberInviteError(new Error("NEXT_REDIRECT"))).toContain("Ricarica");
  });
});

import { describe, expect, it } from "vitest";
import {
  applyAudienceSegment,
  buildAudienceSegment,
  segmentToAudience,
} from "../src/lib/audience-segments";

describe("salvataggio segmento di pubblico", () => {
  it("richiede un nome e normalizza gli spazi", () => {
    expect(buildAudienceSegment({ audienceKind: "members" }).ok).toBe(false);
    const res = buildAudienceSegment({ name: "  Soci   attivi  ", audienceKind: "members" });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.segment.name).toBe("Soci attivi");
  });

  it("normalizza stato, filtro e mailing list per i soci", () => {
    const res = buildAudienceSegment({
      name: "Quota da incassare",
      audienceKind: "members",
      audienceStatus: "tutti",
      audienceFilter: "membership_unpaid",
      audienceTag: "ignorato",
      includeSubscribers: true,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.segment).toMatchObject({
      audienceKind: "members",
      audienceStatus: "tutti",
      audienceFilter: "membership_unpaid",
      audienceTag: "",
      audienceEvent: "",
      includeSubscribers: true,
    });
  });

  it("chiede il tag o l'evento quando il filtro li richiede", () => {
    const tagMissing = buildAudienceSegment({ name: "Under 23", audienceKind: "members", audienceFilter: "tag", audienceTag: "  " });
    expect(tagMissing.ok).toBe(false);
    const tagOk = buildAudienceSegment({ name: "Under 23", audienceKind: "members", audienceFilter: "tag", audienceTag: "under23" });
    expect(tagOk.ok).toBe(true);
    if (tagOk.ok) expect(tagOk.segment.audienceTag).toBe("under23");

    const eventMissing = buildAudienceSegment({ name: "Gara", audienceKind: "members", audienceFilter: "event", audienceEvent: "" });
    expect(eventMissing.ok).toBe(false);
    const eventOk = buildAudienceSegment({ name: "Gara", audienceKind: "members", audienceFilter: "event", audienceEvent: "ev1", audienceEventTitle: "Gara sociale" });
    expect(eventOk.ok).toBe(true);
    if (eventOk.ok) expect(eventOk.segment.audienceEvent).toBe("ev1");
  });

  it("per mailing e staff azzera i filtri dei soci", () => {
    const mailing = buildAudienceSegment({ name: "Mailing", audienceKind: "mailing", audienceStatus: "tutti", audienceFilter: "tag", audienceTag: "x", includeSubscribers: true });
    expect(mailing.ok).toBe(true);
    if (mailing.ok) {
      expect(mailing.segment).toMatchObject({ audienceKind: "mailing", audienceStatus: "attivo", audienceFilter: "all", audienceTag: "", includeSubscribers: false });
    }
    const staff = buildAudienceSegment({ name: "Staff", audienceKind: "staff", audienceFilter: "event", audienceEvent: "ev1" });
    expect(staff.ok).toBe(true);
    if (staff.ok) expect(staff.segment.audienceFilter).toBe("all");
  });

  it("per soci + mailing list include sempre gli iscritti", () => {
    const res = buildAudienceSegment({ name: "Tutti", audienceKind: "members_mailing", includeSubscribers: false });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.segment.includeSubscribers).toBe(true);
  });

  it("scarta valori non ammessi ripiegando sui predefiniti", () => {
    const res = buildAudienceSegment({ name: "Prova", audienceKind: "strano", audienceStatus: "x", audienceFilter: "y" });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.segment).toMatchObject({ audienceKind: "members", audienceStatus: "attivo", audienceFilter: "all" });
  });
});

describe("applicazione del segmento al composer", () => {
  it("riempie i campi del pubblico", () => {
    const values = applyAudienceSegment({
      audienceKind: "members",
      audienceStatus: "tutti",
      audienceFilter: "event",
      audienceEvent: "ev1",
      audienceEventTitle: "Gara sociale",
      includeSubscribers: true,
    });
    expect(values).toEqual({ kind: "members", status: "tutti", filter: "event", tag: "", event: "ev1", includeSubscribers: true });
  });

  it("senza segmento usa i predefiniti e ignora tag/evento se il filtro non li usa", () => {
    expect(applyAudienceSegment(null)).toEqual({ kind: "members", status: "attivo", filter: "all", tag: "", event: "", includeSubscribers: false });
    const values = applyAudienceSegment({ audienceKind: "members", audienceFilter: "all", audienceTag: "x", audienceEvent: "ev1" });
    expect(values.tag).toBe("");
    expect(values.event).toBe("");
  });

  it("per mailing e staff non riporta filtri dei soci", () => {
    expect(applyAudienceSegment({ audienceKind: "mailing", audienceFilter: "tag", audienceTag: "x", includeSubscribers: true })).toEqual({
      kind: "mailing",
      status: "attivo",
      filter: "all",
      tag: "",
      event: "",
      includeSubscribers: false,
    });
    expect(applyAudienceSegment({ audienceKind: "staff", audienceStatus: "tutti" }).status).toBe("attivo");
  });

  it("converte il segmento nell'audience usata da invio ed etichette", () => {
    const audience = segmentToAudience({
      audienceKind: "members_mailing",
      audienceStatus: "attivo",
      audienceFilter: "event",
      audienceEvent: "ev1",
      audienceEventTitle: "Gara sociale",
    });
    expect(audience).toEqual({
      kind: "members",
      status: "attivo",
      filter: "event",
      event_id: "ev1",
      event_title: "Gara sociale",
      includeSubscribers: true,
    });
    expect(segmentToAudience({ audienceKind: "mailing" })).toEqual({ kind: "mailing" });
  });
});

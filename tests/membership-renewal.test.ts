import { describe, expect, it } from "vitest";
import {
  buildMembershipRenewal,
  latestMembershipForRenewal,
} from "../src/lib/membership-renewal";

const MEMBERSHIPS = [
  { id: "ms2025", seasonYear: 2025, membershipTypeId: "type1", membershipTypeName: "Ordinario", federation: "FCI", feeCents: 4500 },
  {
    id: "ms2026",
    seasonYear: 2026,
    membershipTypeId: "type1",
    membershipTypeName: "Ordinario",
    federation: "FCI",
    feeCents: 5000,
    cardNumber: "12345",
    status: "scaduta",
    paymentStatus: "pagato",
  },
];

describe("rinnovo del tesseramento", () => {
  it("sceglie l'ultimo tesseramento e compone la stagione successiva", () => {
    expect(latestMembershipForRenewal(MEMBERSHIPS)?.id).toBe("ms2026");
    const plan = buildMembershipRenewal({ memberId: "m1", memberships: MEMBERSHIPS, today: "2026-12-25" });
    expect(plan.status).toBe("ok");
    expect(plan.sourceSeasonYear).toBe(2026);
    expect(plan.seasonYear).toBe(2027);
    expect(plan.data).toEqual({
      memberId: "m1",
      seasonYear: 2027,
      membershipTypeId: "type1",
      membershipTypeName: "Ordinario",
      federation: "FCI",
      cardNumber: "",
      status: "attiva",
      issuedOn: "2026-12-25",
      validFrom: "2027-01-01",
      validUntil: "2027-12-31",
      feeCents: 5000,
      paymentStatus: "da_pagare",
      paidOn: "",
      paymentMethod: "",
      receiptNo: "",
      notes: "",
    });
  });

  it("non crea rinnovi senza tesseramenti", () => {
    const plan = buildMembershipRenewal({ memberId: "m1", memberships: [], today: "2026-12-25" });
    expect(plan).toEqual({ status: "no_memberships", seasonYear: 0, sourceSeasonYear: 0, data: null });
    expect(buildMembershipRenewal({ memberships: [] }).status).toBe("no_memberships");
  });

  it("segnala il duplicato quando la stagione richiesta esiste già", () => {
    const memberships = [
      ...MEMBERSHIPS,
      { id: "ms2027", seasonYear: 2027, membershipTypeName: "Ordinario", paymentStatus: "da_pagare", feeCents: 5000 },
    ];
    const plan = buildMembershipRenewal({ memberId: "m1", memberships, seasonYear: 2027, today: "2026-12-25" });
    expect(plan.status).toBe("duplicate");
    expect(plan.seasonYear).toBe(2027);
    expect(plan.sourceSeasonYear).toBe(2027);
    expect(plan.data).toBeNull();
    expect(plan.existing?.id).toBe("ms2027");
  });

  it("usa valori di riserva per tipo, quota e federazione mancanti", () => {
    const plan = buildMembershipRenewal({
      memberId: "m2",
      memberships: [{ id: "ms1", seasonYear: 2024 }],
      today: "2026-12-25",
    });
    expect(plan.status).toBe("ok");
    expect(plan.seasonYear).toBe(2025);
    expect(plan.data).toMatchObject({
      membershipTypeId: "",
      membershipTypeName: "Ordinario",
      federation: "",
      feeCents: 0,
      validFrom: "2025-01-01",
      validUntil: "2025-12-31",
    });
    expect(JSON.stringify(plan.data)).not.toContain("undefined");
  });

  it("accetta campi legacy in grafia snake_case", () => {
    const plan = buildMembershipRenewal({
      memberId: "m3",
      memberships: [
        {
          id: "ms-old",
          seasonYear: 2025,
          membership_type_id: "type2",
          membership_type_name: "Under 23",
          federation: "UISP",
          fee_cents: 3000,
        },
      ],
      today: "2026-12-25",
    });
    expect(plan.status).toBe("ok");
    expect(plan.seasonYear).toBe(2026);
    expect(plan.data).toMatchObject({
      membershipTypeId: "type2",
      membershipTypeName: "Under 23",
      federation: "UISP",
      feeCents: 3000,
    });
  });
});

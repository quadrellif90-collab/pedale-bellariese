import { describe, expect, it } from "vitest";
import { demoSeed, DEMO_SPONSORS } from "@/lib/demo/seed";

describe("seed demo locale", () => {
  const seed = demoSeed();
  it("contiene soci, capi, campagna, eventi, news e 19 sponsor fittizi", () => {
    expect(seed.members.length).toBeGreaterThanOrEqual(8);
    expect(seed.garments).toHaveLength(34);
    expect(seed.order_campaigns[0].name).toContain("Vestiario 2027");
    expect(seed.clothing_orders.length).toBeGreaterThan(0);
    expect(seed.events.length).toBeGreaterThan(0);
    expect(seed.news_posts.length).toBeGreaterThan(0);
    expect(seed.sponsors).toHaveLength(19);
    expect(DEMO_SPONSORS).toHaveLength(19);
  });
  it("ruoli multipli per segreteria e vestiario", () => {
    const byUser = (uid: string) => seed.user_roles.filter((r) => r.userId === uid).map((r) => r.roleId);
    expect(byUser("demo-segreteria")).toEqual(expect.arrayContaining(["segreteria", "comunicazioni"]));
    expect(byUser("demo-vestiario")).toEqual(expect.arrayContaining(["vestiario", "eventi"]));
  });
  it("nessun dato reale: email solo .demo", () => {
    for (const m of seed.members) expect(m.email).toMatch(/@pedale\.demo$/);
  });
  it("tesseramenti con campi canonici seasonYear/paymentStatus/feeCents", () => {
    for (const ms of seed.memberships) {
      expect(ms.seasonYear).toBe(2027);
      expect(["pagato", "da_pagare"]).toContain(ms.paymentStatus);
      expect(ms.feeCents).toBe(6000);
      expect(ms.membershipTypeName).toBeTruthy();
    }
    expect(seed.membership_types[0].defaultFeeCents).toBe(6000);
  });
  it("certificati e MyACSI rappresentati", () => {
    expect(seed.medical_certificates.length).toBeGreaterThan(0);
    expect(seed.members[0].cardNumber).toMatch(/^DEMO/);
    expect(seed.memberships.length).toBeGreaterThan(0);
  });
});

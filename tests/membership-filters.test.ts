import { describe, expect, it } from "vitest";
import {
  MEMBERSHIP_PAYMENT_STATUSES,
  filterMembershipsForList,
  hasMembershipFilters,
  normalizeMembershipFilters,
} from "../src/lib/membership-filters";
import { buildMembershipsExport, exportUrl } from "../src/lib/exports";

const MEMBERS = [
  { id: "m1", firstName: "Mario", lastName: "Rossi", email: "mario@example.it" },
  { id: "m2", firstName: "Anna", lastName: "Bianchi", email: "anna@example.it" },
  { id: "m3", firstName: "Luca", lastName: "Verdi", email: "luca@example.it" },
  { id: "m4", firstName: "Giulia", lastName: "Neri", email: "giulia@example.it" },
];

const MEMBERSHIPS = [
  { id: "t1", memberId: "m1", seasonYear: 2026, membershipTypeId: "type1", membershipTypeName: "Ordinario", paymentStatus: "pagato", feeCents: 5000 },
  { id: "t2", memberId: "m2", seasonYear: 2026, membershipTypeId: "type2", membershipTypeName: "Under 23", paymentStatus: "da_pagare", feeCents: 3000 },
  { id: "t3", memberId: "m1", seasonYear: 2025, membershipTypeName: "Ordinario", paymentStatus: "esente", feeCents: 5000 },
  { id: "t4", memberId: "m3", seasonYear: 2026, membershipTypeName: "Sostenitore", paymentStatus: "parziale", feeCents: 8000 },
  { id: "t5", memberId: "m4", seasonYear: "2025", membershipTypeName: "", feeCents: 3000 },
];

describe("filtri dell'elenco tesseramenti", () => {
  it("normalizza stagione, tipo e stato del pagamento", () => {
    expect(
      normalizeMembershipFilters({ stagione: " 2026 ", tipo: " Under 23 ", pagamento: " DA_PAGARE " }),
    ).toEqual({ season: "2026", type: "Under 23", payment: "da_pagare" });
    expect(normalizeMembershipFilters({ season: "26", type: "x", payment: "sconosciuto" })).toEqual({
      season: "",
      type: "x",
      payment: "",
    });
    expect(hasMembershipFilters({ stagione: "", tipo: "", pagamento: "" })).toBe(false);
    expect(hasMembershipFilters({ stagione: "2026" })).toBe(true);
    expect(hasMembershipFilters({ tipo: "Ordinario" })).toBe(true);
    expect(hasMembershipFilters({ pagamento: "pagato" })).toBe(true);
    expect(MEMBERSHIP_PAYMENT_STATUSES.map((status) => status.value)).toEqual([
      "da_pagare",
      "pagato",
      "parziale",
      "esente",
      "rimborsato",
    ]);
  });

  it("filtra per stagione, tipo di tesseramento e stato del pagamento", () => {
    expect(filterMembershipsForList(MEMBERSHIPS, { stagione: "2026" }).map((ms) => ms.id)).toEqual(["t1", "t2", "t4"]);
    expect(filterMembershipsForList(MEMBERSHIPS, { stagione: "2025" }).map((ms) => ms.id)).toEqual(["t3", "t5"]);
    expect(filterMembershipsForList(MEMBERSHIPS, { tipo: "Ordinario" }).map((ms) => ms.id)).toEqual(["t1", "t3"]);
    expect(filterMembershipsForList(MEMBERSHIPS, { tipo: "under 23" }).map((ms) => ms.id)).toEqual(["t2"]);
    expect(filterMembershipsForList(MEMBERSHIPS, { tipo: "type1" }).map((ms) => ms.id)).toEqual(["t1"]);
    expect(filterMembershipsForList(MEMBERSHIPS, { pagamento: "pagato" }).map((ms) => ms.id)).toEqual(["t1"]);
    expect(filterMembershipsForList(MEMBERSHIPS, { pagamento: "esente" }).map((ms) => ms.id)).toEqual(["t3"]);
    expect(filterMembershipsForList(MEMBERSHIPS, { pagamento: "da_pagare" }).map((ms) => ms.id)).toEqual(["t2", "t5"]);
  });

  it("combina i filtri, conserva l'ordine e gestisce elenco vuoto o filtri assenti", () => {
    expect(filterMembershipsForList(MEMBERSHIPS, { stagione: "2026", pagamento: "da_pagare" }).map((ms) => ms.id)).toEqual(["t2"]);
    expect(filterMembershipsForList(MEMBERSHIPS, { stagione: "2025", tipo: "Ordinario" }).map((ms) => ms.id)).toEqual(["t3"]);
    expect(filterMembershipsForList(MEMBERSHIPS, { stagione: "2024" })).toEqual([]);
    expect(filterMembershipsForList(MEMBERSHIPS, { pagamento: "rimborsato" })).toEqual([]);
    expect(filterMembershipsForList(MEMBERSHIPS)).toHaveLength(5);
    expect(filterMembershipsForList([])).toEqual([]);
  });

  it("applica gli stessi filtri all'export e ai link CSV/XLSX", () => {
    const rows = buildMembershipsExport(MEMBERSHIPS, MEMBERS, { stagione: "2025", tipo: "Ordinario", pagamento: "esente" });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ member: "Mario Rossi", seasonYear: 2025, type: "Ordinario", payment: "Esente" });
    expect(buildMembershipsExport(MEMBERSHIPS, MEMBERS, { stagione: "2026" })).toHaveLength(3);
    expect(buildMembershipsExport(MEMBERSHIPS, MEMBERS)).toHaveLength(5);
    expect(exportUrl("tesseramenti", "csv", { stagione: "2026", tipo: "Ordinario", pagamento: "pagato" })).toBe(
      "/api/export/tesseramenti?formato=csv&stagione=2026&tipo=Ordinario&pagamento=pagato",
    );
    expect(exportUrl("tesseramenti", "xlsx", { stagione: "", tipo: "", pagamento: "" })).toBe(
      "/api/export/tesseramenti?formato=xlsx",
    );
  });
});

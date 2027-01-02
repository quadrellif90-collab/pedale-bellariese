import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROLE_PRESETS } from "@/lib/permissions";
import { canRemoveUserRole, canSaveRolePermissions, maskEmail, maskFiscalCode, privacyRbacMigration } from "@/lib/privacy-rbac";
import { EXPORT_LISTS } from "@/lib/exports";
import { previewRole } from "@/lib/role-preview";

const preset = (slug: string) => ROLE_PRESETS.find((role) => role.slug === slug)!;

describe("privacy RBAC: minimo necessario per ruolo", () => {
  it("vestiario/eventi/comunicazioni non leggono anagrafiche complete né finanza", () => {
    for (const slug of ["vestiario", "eventi", "comunicazioni"]) {
      expect(preset(slug).permissions).not.toContain("members.read");
      expect(preset(slug).permissions).not.toContain("members.write");
      expect(preset(slug).permissions).not.toContain("finance.manage");
      expect(preset(slug).permissions).not.toContain("certificates.verify");
      expect(preset(slug).permissions).not.toContain("system.manage");
    }
    expect(preset("vestiario").permissions).toContain("clothing.manage");
    expect(preset("eventi").permissions).toContain("events.manage");
  });

  it("tesoreria separata e segreteria conserva contabilità esplicita", () => {
    expect(preset("tesoreria").permissions).toEqual(expect.arrayContaining(["admin.access", "payments.manage", "finance.manage"]));
    expect(preset("tesoreria").permissions).not.toContain("members.read");
    expect(preset("segreteria").permissions).toContain("finance.manage");
    expect(preset("atleta").permissions).toEqual([]);
  });

  it("export sensibili richiedono permessi specifici", () => {
    expect(EXPORT_LISTS.socio.permission).toBe("members.write");
    for (const list of ["pagamenti", "primanota", "riepilogo", "bilancio", "certificazione730", "spese", "fornitori", "rimborsi"] as const) {
      expect(EXPORT_LISTS[list].permission).toBe("finance.manage");
    }
  });

  it("migrazione DB rimuove members.read dai ruoli operativi e aggiunge finance/system", () => {
    const plan = privacyRbacMigration(0);
    expect(plan.remove).toEqual(expect.arrayContaining([
      { roleId: "vestiario", permission: "members.read" },
      { roleId: "eventi", permission: "members.read" },
      { roleId: "comunicazioni", permission: "members.read" },
    ]));
    expect(plan.add).toEqual(expect.arrayContaining([
      { roleId: "admin", permission: "finance.manage" },
      { roleId: "admin", permission: "system.manage" },
      { roleId: "segreteria", permission: "finance.manage" },
      { roleId: "tesoreria", permission: "finance.manage" },
    ]));
    expect(privacyRbacMigration(1)).toEqual({ remove: [], add: [] });
  });

  it("anti-escalation users.manage", () => {
    const actor = { isAdmin: false, permissions: ["users.manage", "clothing.manage"] };
    expect(canSaveRolePermissions(actor, "vestiario", ["clothing.manage"])).toBe(true);
    expect(canSaveRolePermissions(actor, "vestiario", ["finance.manage"])).toBe(false);
    expect(canSaveRolePermissions(actor, "admin", [])).toBe(false);
    expect(canRemoveUserRole(actor, "admin")).toBe(false);
    expect(canRemoveUserRole({ isAdmin: true }, "admin")).toBe(true);
  });

  it("maschera contatti e codice fiscale", () => {
    expect(maskEmail("mario.rossi@example.it")).toBe("m•••@example.it");
    expect(maskFiscalCode("RSSMRA80A01H501U")).toBe("RSS••••••••1U");
    expect(maskEmail("")).toBe("");
  });

  it("anteprima ruolo segnala accessi sensibili", () => {
    const warnings = previewRole(["admin.access", "members.read", "system.manage"]).warnings.join(" ");
    expect(warnings).toContain("anagrafiche complete");
    expect(warnings).toContain("backup");
  });

  it("guardie sorgente: export auditato, allegati privati, documenti esterni aggregati", () => {
    const exportRoute = readFileSync("src/app/api/export/[lista]/route.ts", "utf8");
    expect(exportRoute).toContain('action: "export.download"');
    expect(exportRoute).not.toContain("getErrorMessage(error)");
    const actions = readFileSync("src/app/actions.ts", "utf8");
    expect(actions).toContain("uploadPrivateDocument(buffer, checked.name, checked.mime)");
    const orderServer = readFileSync("src/lib/order-flow-server.ts", "utf8");
    expect(orderServer).toContain('completeForActor ? "completo" : "distributore"');
    const backup = readFileSync("src/app/api/backup/route.ts", "utf8");
    expect(backup).toContain('"system.manage"');
  });
});

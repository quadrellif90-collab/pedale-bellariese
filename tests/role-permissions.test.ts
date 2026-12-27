import { describe, expect, it } from "vitest";
import {
  ROLE_PERMISSION_DEFAULTS,
  hasResolvedPermission,
  isResolvedStaff,
  parseRolePermissionRows,
  resolveRolePermissions,
} from "../src/lib/role-permissions";

describe("risoluzione permessi di ruolo", () => {
  it("usa i default solo quando non esiste configurazione (bootstrap)", () => {
    const result = resolveRolePermissions({ roles: ["segreteria"], rows: [], configuredRoles: [] });
    expect(result.unavailable).toBe(false);
    expect(result.usedDefaults).toEqual(["segreteria"]);
    expect(result.permissions).toEqual(expect.arrayContaining(["members.read", "members.write", "payments.manage", "admin.access"]));
  });

  it("usa la configurazione personalizzata con permesso concesso", () => {
    const result = resolveRolePermissions({
      roles: ["segreteria"],
      rows: [{ roleId: "segreteria", permission: "members.read" }],
      configuredRoles: ["segreteria"],
    });
    expect(result.unavailable).toBe(false);
    expect(result.permissions).toEqual(["members.read"]);
    expect(result.usedDefaults).toEqual([]);
  });

  it("considera una configurazione valida ma vuota come revoca di tutti i permessi", () => {
    const empty = resolveRolePermissions({ roles: ["segreteria"], rows: [], configuredRoles: ["segreteria"] });
    expect(empty.unavailable).toBe(false);
    expect(empty.permissions).toEqual([]);
    expect(empty.usedDefaults).toEqual([]);

    const customRole = resolveRolePermissions({ roles: ["revisore"], rows: [], configuredRoles: ["revisore"] });
    expect(customRole.permissions).toEqual([]);
    expect(customRole.usedDefaults).toEqual([]);

    const viaRows = resolveRolePermissions({
      roles: ["revisore"],
      rows: [{ roleId: "revisore", permission: "members.read" }],
      configuredRoles: [],
    });
    expect(viaRows.permissions).toEqual(["members.read"]);
  });

  it("in caso di errore di lettura non concede i permessi di default", () => {
    const result = resolveRolePermissions({
      roles: ["segreteria"],
      rows: [{ roleId: "segreteria", permission: "members.read" }],
      configuredRoles: ["segreteria"],
      readError: "timeout Firestore",
    });
    expect(result.unavailable).toBe(true);
    expect(result.permissions).toEqual([]);
    expect(result.error).toContain("timeout");
  });

  it("tratta una risposta non valida come errore fail-closed", () => {
    for (const invalid of [null, "errore", { roleId: "segreteria" }, [{ roleId: "segreteria" }], [{ permission: "members.read" }], [null]]) {
      const result = resolveRolePermissions({ roles: ["segreteria"], rows: invalid, configuredRoles: ["segreteria"] });
      expect(result.unavailable).toBe(true);
      expect(result.permissions).toEqual([]);
      expect(parseRolePermissionRows(invalid).ok).toBe(false);
    }
  });

  it("unisce più ruoli e applica i default solo ai ruoli non configurati", () => {
    const result = resolveRolePermissions({
      roles: ["segreteria", "eventi", "revisore"],
      rows: [
        { roleId: "segreteria", permission: "members.read" },
        { roleId: "revisore", permission: "certificates.verify" },
      ],
      configuredRoles: ["segreteria", "eventi", "revisore"],
    });
    expect(result.unavailable).toBe(false);
    expect(result.permissions).toEqual(["members.read", "certificates.verify"]);
    expect(result.usedDefaults).toEqual([]);

    const mixed = resolveRolePermissions({
      roles: ["segreteria", "eventi"],
      rows: [{ roleId: "segreteria", permission: "members.read" }],
      configuredRoles: ["segreteria"],
    });
    expect(mixed.permissions).toContain("members.read");
    expect(mixed.permissions).toContain("events.manage");
    expect(mixed.usedDefaults).toEqual(["eventi"]);
    expect(ROLE_PERMISSION_DEFAULTS.eventi).toContain("events.manage");
  });

  it("non assegna permessi a un utente senza ruoli", () => {
    const result = resolveRolePermissions({ roles: [], rows: [], configuredRoles: [] });
    expect(result.permissions).toEqual([]);
    expect(result.unavailable).toBe(false);
    expect(result.usedDefaults).toEqual([]);
  });

  it("un errore di lettura non concede privilegi nemmeno all'admin", () => {
    const unavailableAdmin = { isAdmin: true, permissions: ["*"], permissionsUnavailable: true };
    expect(hasResolvedPermission(unavailableAdmin, "members.write")).toBe(false);
    expect(isResolvedStaff(unavailableAdmin)).toBe(false);
    expect(hasResolvedPermission({ isAdmin: true, permissions: [] }, "settings.manage")).toBe(true);
    expect(hasResolvedPermission({ isAdmin: false, permissions: ["members.read"] }, "members.read")).toBe(true);
    expect(hasResolvedPermission({ isAdmin: false, permissions: ["members.read"] }, "members.write")).toBe(false);
    expect(hasResolvedPermission({ isAdmin: false, permissions: ["*"] }, "anything")).toBe(true);
    expect(hasResolvedPermission(null, "members.read")).toBe(false);
    expect(isResolvedStaff({ permissions: ["members.read"] })).toBe(false);
    expect(isResolvedStaff({ permissions: ["admin.access"] })).toBe(true);
  });
});

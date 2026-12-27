import { describe, expect, it } from "vitest";
import { ROLE_PRESETS } from "../src/lib/permissions";
import {
  PERMISSIONS_UNAVAILABLE_ERROR,
  defaultRolePermissions,
  resolveRolePermissions,
  sessionHasPermission,
  sessionIsStaff,
  withTimeout,
} from "../src/lib/role-permissions";

describe("permessi personalizzati fail-closed", () => {
  it("applica i preset ROLE_PRESETS quando la configurazione è assente e il bootstrap è previsto", () => {
    const result = resolveRolePermissions({
      roles: ["segreteria"],
      roleDefinitions: [],
      rolePermissionRows: [],
      bootstrapExpected: true,
    });
    expect(result.state).toBe("bootstrap");
    expect(result.error).toBe("");
    expect(result.permissions).toContain("members.read");
    expect(result.permissions).toContain("members.write");
    expect(result.permissions).toContain("payments.manage");
    expect(result.permissions).toContain("admin.access");
    expect(sessionHasPermission({ permissions: result.permissions, isAdmin: false }, "members.read")).toBe(true);
    expect(sessionIsStaff({ permissions: result.permissions, isAdmin: false })).toBe(true);
    expect(defaultRolePermissions()).toMatchObject(
      Object.fromEntries(ROLE_PRESETS.map((preset) => [preset.slug, preset.permissions])),
    );
  });

  it("senza bootstrap previsto non concede i preset quando la configurazione è assente", () => {
    const result = resolveRolePermissions({
      roles: ["segreteria"],
      roleDefinitions: [],
      rolePermissionRows: [],
      bootstrapExpected: false,
    });
    expect(result).toEqual({ permissions: [], state: "uninitialized", error: "" });
    expect(sessionHasPermission({ permissions: result.permissions }, "members.read")).toBe(false);
    expect(sessionIsStaff({ permissions: result.permissions })).toBe(false);
  });

  it("con configurazione valida concede solo i permessi salvati", () => {
    const result = resolveRolePermissions({
      roles: ["segreteria"],
      roleDefinitions: [{ id: "segreteria" }],
      rolePermissionRows: [
        { roleId: "segreteria", permission: "members.read" },
        { roleId: "segreteria", permission: "members.read" },
        { roleId: "segreteria", permission: "audit.read" },
      ],
      bootstrapExpected: true,
    });
    expect(result).toEqual({
      permissions: ["members.read", "audit.read"],
      state: "configured",
      error: "",
    });
    const session = { permissions: result.permissions, isAdmin: false };
    expect(sessionHasPermission(session, "members.read")).toBe(true);
    expect(sessionHasPermission(session, "payments.manage")).toBe(false);
    // admin.access non salvato: il ruolo non entra in gestione.
    expect(sessionIsStaff(session)).toBe(false);
  });

  it("una configurazione valida ma vuota revoca i permessi senza ripiegare sui preset", () => {
    const result = resolveRolePermissions({
      roles: ["segreteria", "eventi"],
      roleDefinitions: [{ id: "segreteria" }, { id: "eventi" }],
      rolePermissionRows: [],
      bootstrapExpected: true,
    });
    expect(result).toEqual({ permissions: [], state: "configured", error: "" });
    expect(sessionHasPermission({ permissions: result.permissions }, "members.read")).toBe(false);
    expect(sessionIsStaff({ permissions: result.permissions })).toBe(false);

    const partial = resolveRolePermissions({
      roles: ["segreteria", "eventi"],
      roleDefinitions: [{ id: "segreteria" }, { id: "eventi" }],
      rolePermissionRows: [{ roleId: "segreteria", permission: "members.read" }],
      bootstrapExpected: true,
    });
    expect(partial.permissions).toEqual(["members.read"]);
    expect(partial.permissions).not.toContain("events.manage");
  });

  it("in caso di errore o timeout nega i permessi protetti senza aggiungere privilegi dai preset", () => {
    for (const readError of [true, "timeout", "Firestore non disponibile"]) {
      const result = resolveRolePermissions({
        roles: ["segreteria"],
        roleDefinitions: [],
        rolePermissionRows: [],
        bootstrapExpected: true,
        readError,
      });
      expect(result).toEqual({
        permissions: [],
        state: "error",
        error: PERMISSIONS_UNAVAILABLE_ERROR,
      });
      expect(result.permissions).not.toContain("members.read");
      expect(result.permissions).not.toContain("admin.access");
      expect(result.permissions).not.toContain("*");
    }
    const failedSession = {
      isAdmin: true,
      permissions: [],
      permissionsError: PERMISSIONS_UNAVAILABLE_ERROR,
    };
    expect(sessionHasPermission(failedSession, "members.read")).toBe(false);
    expect(sessionHasPermission(failedSession, "admin.access")).toBe(false);
    expect(sessionIsStaff(failedSession)).toBe(false);
  });

  it("considera risposta non valida un elenco permessi o ruoli malformato e nega tutto", () => {
    const invalidRows = resolveRolePermissions({
      roles: ["segreteria"],
      roleDefinitions: [{ id: "segreteria" }],
      rolePermissionRows: [{ roleId: "segreteria", permission: 42 }],
      bootstrapExpected: true,
    });
    expect(invalidRows).toEqual({ permissions: [], state: "error", error: PERMISSIONS_UNAVAILABLE_ERROR });

    const missingRows = resolveRolePermissions({
      roles: ["segreteria"],
      roleDefinitions: [{ id: "segreteria" }],
      rolePermissionRows: "non un elenco" as any,
      bootstrapExpected: true,
    });
    expect(missingRows.state).toBe("error");
    expect(missingRows.permissions).toEqual([]);

    const invalidRowsEmpty = resolveRolePermissions({
      roles: ["segreteria"],
      roleDefinitions: [{ id: "segreteria" }],
      rolePermissionRows: [{ roleId: "", permission: "members.read" }],
      bootstrapExpected: true,
    });
    expect(invalidRowsEmpty.state).toBe("error");

    const invalidDefinitions = resolveRolePermissions({
      roles: ["segreteria"],
      roleDefinitions: "non un elenco" as any,
      rolePermissionRows: [],
      bootstrapExpected: true,
    });
    expect(invalidDefinitions.state).toBe("error");
    expect(invalidDefinitions.permissions).toEqual([]);
  });

  it("con ruoli vuoti non concede permessi e timeout rifiuta la promise", async () => {
    expect(resolveRolePermissions({ roles: [], bootstrapExpected: true })).toEqual({
      permissions: [],
      state: "configured",
      error: "",
    });
    expect(sessionHasPermission(null, "members.read")).toBe(false);
    expect(sessionIsStaff(null)).toBe(false);

    await expect(withTimeout(new Promise(() => {}), 5, "timeout permessi")).rejects.toThrow("timeout permessi");
    await expect(withTimeout(Promise.resolve("ok"), 50, "timeout permessi")).resolves.toBe("ok");
  });
});

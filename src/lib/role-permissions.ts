/**
 * Risoluzione dei permessi di ruolo (`role_permissions` + `roles`): funzioni
 * pure per distinguere configurazione assente (bootstrap), configurazione
 * personalizzata valida (anche vuota) ed errore di lettura, con comportamento
 * fail-closed in caso di errore.
 */

export const ROLE_PERMISSION_DEFAULTS: Record<string, string[]> = {
  admin: ["*"],
  segreteria: ["members.read", "members.write", "certificates.verify", "memberships.manage", "payments.manage", "import.manage", "audit.read", "admin.access"],
  vestiario: ["members.read", "clothing.manage", "payments.manage", "admin.access"],
  eventi: ["members.read", "events.manage", "payments.manage", "admin.access"],
  comunicazioni: ["members.read", "communications.send", "mailing.manage", "content.manage", "admin.access"],
  atleta: [],
};

export type RolePermissionRow = {
  roleId: string;
  permission: string;
};

export type RolePermissionsInput = {
  roles?: string[];
  rows?: unknown;
  configuredRoles?: Iterable<string>;
  readError?: string | null;
};

export type RolePermissionsResolution = {
  permissions: string[];
  unavailable: boolean;
  error: string;
  usedDefaults: string[];
  configuredRoles: string[];
};

function cleanRole(value: unknown): string {
  return String(value ?? "").trim();
}

function normalizeRoles(roles: unknown): string[] {
  if (!Array.isArray(roles)) return [];
  const out: string[] = [];
  for (const role of roles) {
    const value = cleanRole(role);
    if (value && !out.includes(value)) out.push(value);
  }
  return out;
}

/** Valida le righe lette da `role_permissions`: forma inattesa = errore, non elenco vuoto. */
export function parseRolePermissionRows(raw: unknown): { ok: true; rows: RolePermissionRow[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: "Configurazione dei permessi non valida." };
  const rows: RolePermissionRow[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: "Configurazione dei permessi non valida." };
    }
    const record = item as Record<string, unknown>;
    const roleId = cleanRole(record.roleId);
    const permission = cleanRole(record.permission);
    if (!roleId || !permission) return { ok: false, error: "Configurazione dei permessi non valida." };
    rows.push({ roleId, permission });
  }
  return { ok: true, rows };
}

/**
 * Calcola i permessi effettivi di un utente:
 * - errore di lettura o righe non valide: fail-closed, nessun permesso e `unavailable`;
 * - ruolo con configurazione presente (documento `roles` o righe salvate): valgono
 *   solo le righe salvate, anche quando sono zero (permesso revocato);
 * - ruolo senza alcuna configurazione: si usano i default solo in questo caso
 *   (bootstrap non ancora eseguito).
 */
export function resolveRolePermissions(input: RolePermissionsInput = {}): RolePermissionsResolution {
  const roles = normalizeRoles(input.roles);
  if (input.readError) {
    return {
      permissions: [],
      unavailable: true,
      error: String(input.readError || "Lettura dei permessi non riuscita."),
      usedDefaults: [],
      configuredRoles: [],
    };
  }
  const parsed = parseRolePermissionRows(input.rows === undefined ? [] : input.rows);
  if (parsed.ok === false) {
    return {
      permissions: [],
      unavailable: true,
      error: parsed.error,
      usedDefaults: [],
      configuredRoles: [],
    };
  }
  const savedByRole = new Map<string, string[]>();
  for (const row of parsed.rows) {
    const list = savedByRole.get(row.roleId) || [];
    if (!list.includes(row.permission)) list.push(row.permission);
    savedByRole.set(row.roleId, list);
  }
  const configuredRoles = new Set<string>();
  for (const role of input.configuredRoles || []) {
    const value = cleanRole(role);
    if (value) configuredRoles.add(value);
  }
  for (const roleId of savedByRole.keys()) configuredRoles.add(roleId);

  const permissions = new Set<string>();
  const usedDefaults: string[] = [];
  for (const role of roles) {
    if (configuredRoles.has(role)) {
      for (const permission of savedByRole.get(role) || []) permissions.add(permission);
    } else {
      const defaults = ROLE_PERMISSION_DEFAULTS[role] || [];
      if (Object.prototype.hasOwnProperty.call(ROLE_PERMISSION_DEFAULTS, role)) usedDefaults.push(role);
      for (const permission of defaults) permissions.add(permission);
    }
  }
  return {
    permissions: Array.from(permissions),
    unavailable: false,
    error: "",
    usedDefaults,
    configuredRoles: Array.from(configuredRoles),
  };
}

export type ResolvedSessionPermissions = {
  permissions?: string[];
  isAdmin?: boolean;
  permissionsUnavailable?: boolean;
};

/** Controllo finale dei permessi: un errore di lettura nega sempre, anche all'admin. */
export function hasResolvedPermission(
  session: ResolvedSessionPermissions | null | undefined,
  permission: unknown,
): boolean {
  if (!session) return false;
  if (session.permissionsUnavailable) return false;
  if (session.isAdmin) return true;
  const list = Array.isArray(session.permissions) ? session.permissions : [];
  const key = String(permission ?? "");
  return Boolean(key) && (list.includes(key) || list.includes("*"));
}

export function isResolvedStaff(session: ResolvedSessionPermissions | null | undefined): boolean {
  if (!session) return false;
  if (session.permissionsUnavailable) return false;
  if (session.isAdmin) return true;
  const list = Array.isArray(session.permissions) ? session.permissions : [];
  return list.includes("admin.access");
}

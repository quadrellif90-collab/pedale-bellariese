/**
 * Risoluzione fail-closed dei permessi personalizzati: distingue configurazione
 * dei ruoli assente/non inizializzata, configurazione valida (anche vuota) ed
 * errore di lettura, e applica i preset ROLE_PRESETS solo quando la
 * configurazione non esiste ancora e il bootstrap è previsto. Nessun accesso a
 * Firestore, coperta dai test unitari.
 */

import { ROLE_PRESETS } from "./permissions";

export const PERMISSIONS_UNAVAILABLE_ERROR = "Permessi non verificabili in questo momento. Riprova tra poco.";
export const PERMISSIONS_UNAVAILABLE_CODE = "permessi-non-verificabili";

export type RolePermissionsState = "bootstrap" | "configured" | "uninitialized" | "error";

export type RolePermissionsResolution = {
  permissions: string[];
  state: RolePermissionsState;
  error: string;
};

export type RolePermissionsInput = {
  roles?: any[];
  roleDefinitions?: any[] | null;
  rolePermissionRows?: any[] | null;
  bootstrapExpected?: boolean;
  readError?: any;
};

export type SessionPermissionState = {
  isAdmin?: boolean;
  permissions?: string[];
  permissionsError?: string;
} | null;

/** Permessi predefiniti dei ruoli del club, presi da ROLE_PRESETS. */
export function defaultRolePermissions(): Record<string, string[]> {
  const defaults: Record<string, string[]> = {};
  for (const preset of ROLE_PRESETS) defaults[preset.slug] = [...preset.permissions];
  return defaults;
}

function cleanRoles(roles: any[] = []): string[] {
  const unique = new Set<string>();
  for (const role of roles || []) {
    const value = String(role ?? "").trim();
    if (value) unique.add(value);
  }
  return Array.from(unique);
}

function errorResolution(): RolePermissionsResolution {
  return { permissions: [], state: "error", error: PERMISSIONS_UNAVAILABLE_ERROR };
}

function parsePermissionRows(
  rows: any,
): { ok: true; byRole: Map<string, string[]> } | { ok: false } {
  if (!Array.isArray(rows)) return { ok: false };
  const byRole = new Map<string, string[]>();
  for (const row of rows) {
    if (!row || typeof row !== "object" || Array.isArray(row)) return { ok: false };
    if (typeof row.roleId !== "string" || typeof row.permission !== "string") return { ok: false };
    const roleId = row.roleId.trim();
    const permission = row.permission.trim();
    if (!roleId || !permission) return { ok: false };
    const list = byRole.get(roleId) || [];
    if (!list.includes(permission)) list.push(permission);
    byRole.set(roleId, list);
  }
  return { ok: true, byRole };
}

/**
 * Calcola i permessi effettivi dell'utente. Se la lettura è fallita o la
 * risposta non è valida restituisce nessun permesso con errore controllato;
 * una configurazione valida ma vuota revoca i permessi senza ripiegare sui
 * preset; i preset valgono solo con configurazione assente e bootstrap previsto.
 */
export function resolveRolePermissions(input: RolePermissionsInput = {}): RolePermissionsResolution {
  if (input.readError) return errorResolution();
  const roles = cleanRoles(input.roles);
  if (!roles.length) return { permissions: [], state: "configured", error: "" };

  if (input.roleDefinitions !== undefined && input.roleDefinitions !== null && !Array.isArray(input.roleDefinitions)) {
    return errorResolution();
  }
  const roleDefinitions = Array.isArray(input.roleDefinitions) ? input.roleDefinitions : [];
  if (roleDefinitions.some((definition) => !definition || typeof definition !== "object" || Array.isArray(definition))) {
    return errorResolution();
  }

  const parsedRows = parsePermissionRows(input.rolePermissionRows ?? []);
  if (parsedRows.ok === false) return errorResolution();

  const configured = roleDefinitions.length > 0 || parsedRows.byRole.size > 0;
  if (!configured) {
    if (!input.bootstrapExpected) return { permissions: [], state: "uninitialized", error: "" };
    const defaults = defaultRolePermissions();
    const permissions = new Set<string>();
    for (const role of roles) {
      for (const permission of defaults[role] || []) permissions.add(permission);
    }
    return { permissions: Array.from(permissions), state: "bootstrap", error: "" };
  }

  const permissions = new Set<string>();
  for (const role of roles) {
    for (const permission of parsedRows.byRole.get(role) || []) permissions.add(permission);
  }
  return { permissions: Array.from(permissions), state: "configured", error: "" };
}

/** Vero se il permesso è concesso; con errore di verifica nega sempre (fail-closed). */
export function sessionHasPermission(session: SessionPermissionState, permission: string): boolean {
  if (!session) return false;
  if (session.permissionsError) return false;
  if (session.isAdmin) return true;
  const permissions = Array.isArray(session.permissions) ? session.permissions : [];
  return permissions.includes(permission) || permissions.includes("*");
}

/** Vero se lo staff può entrare in gestione; con errore di verifica nega (fail-closed). */
export function sessionIsStaff(session: SessionPermissionState): boolean {
  if (!session) return false;
  if (session.permissionsError) return false;
  if (session.isAdmin) return true;
  const permissions = Array.isArray(session.permissions) ? session.permissions : [];
  return permissions.includes("admin.access");
}

/** Promise con scadenza: oltre il tempo indicato rifiuta con un errore controllato. */
export async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message = "timeout"): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return promise;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

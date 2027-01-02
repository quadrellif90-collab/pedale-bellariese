export const PRIVACY_RBAC_VERSION = 1;

/** Migrazione privacy una tantum dei soli ruoli di sistema. */
export function privacyRbacMigration(version: unknown) {
  if (Number(version || 0) >= PRIVACY_RBAC_VERSION) return { remove: [] as { roleId: string; permission: string }[], add: [] as { roleId: string; permission: string }[] };
  return {
    remove: [
      { roleId: "vestiario", permission: "members.read" },
      { roleId: "eventi", permission: "members.read" },
      { roleId: "comunicazioni", permission: "members.read" },
    ],
    add: [
      { roleId: "admin", permission: "finance.manage" },
      { roleId: "admin", permission: "system.manage" },
      { roleId: "segreteria", permission: "finance.manage" },
      { roleId: "tesoreria", permission: "admin.access" },
      { roleId: "tesoreria", permission: "payments.manage" },
      { roleId: "tesoreria", permission: "finance.manage" },
      { roleId: "tesoreria", permission: "audit.read" },
    ],
  };
}

export function maskEmail(value: unknown): string {
  const email = String(value || "").trim();
  const [name, domain] = email.split("@");
  if (!name || !domain) return email ? "•••" : "";
  return `${name.slice(0, 1)}•••@${domain}`;
}

export function maskFiscalCode(value: unknown): string {
  const code = String(value || "").trim().toUpperCase();
  return code ? `${code.slice(0, 3)}••••••••${code.slice(-2)}` : "";
}

/** Anti-escalation: un non-admin non può concedere permessi che non possiede né toccare il ruolo admin. */
export function canSaveRolePermissions(actor:{isAdmin?:boolean;permissions?:string[]},roleId:string,selected:string[]):boolean{
 if(actor.isAdmin) return true;
 if(roleId==="admin") return false;
 const own=new Set(actor.permissions||[]);
 return selected.every(p=>own.has(p));
}
export function canRemoveUserRole(actor:{isAdmin?:boolean},roleId:string):boolean{return Boolean(actor.isAdmin)||roleId!=="admin";}

/**
 * Anteprima "cosa vede questo ruolo": da un insieme di permessi (anche non
 * ancora salvato) ricava se il ruolo entra in gestione, quali sezioni del
 * menu vede e quali avvisi mostrare all'admin prima del salvataggio.
 * Fail-closed come il resto dei permessi: senza `admin.access` il ruolo non
 * entra in /gestione e le sezioni restano nascoste. Funzioni pure.
 */

import { ADMIN_NAV, visibleAdminNav, type AdminNavItem } from "./admin-nav";
import { ALL_PERMISSION_KEYS, PERMISSIONS } from "./permissions";

export type RolePreview = {
  /** Permessi noti, deduplicati, nell'ordine canonico di PERMISSIONS. */
  permissions: string[];
  canEnterAdmin: boolean;
  visible: AdminNavItem[];
  hidden: AdminNavItem[];
  warnings: string[];
};

const SENSITIVE: Record<string, string> = {
  "settings.manage": "Può modificare impostazioni ordinarie e stagioni.",
  "system.manage": "Accesso critico: segreti, backup, ripristino, export completo e sincronizzazione servizi.",
  "users.manage": "Può invitare operatori e gestire ruoli entro i propri permessi; non può creare amministratori.",
  "members.read": "Vede anagrafiche complete dei soci (contatti e dati personali).",
  "members.write": "Modifica anagrafiche, documenti socio e operazioni GDPR sensibili.",
  "certificates.verify": "Vede e scarica certificati medici dei soci.",
  "audit.read": "Vede il registro delle attività operative.",
  "import.manage": "Può importare dati e documenti in blocco nel gestionale.",
  "communications.send": "Può inviare comunicazioni a soci e mailing list (le bozze di pubblicazione restano da approvare).",
  "myacsi.manage": "Sezione MyACSI riservata agli incaricati: tesseramenti, certificati e documenti del club.",
  "payments.manage": "Può registrare pagamenti e ricevute nel proprio ambito.",
  "finance.manage": "Può vedere contabilità, bilancio, spese, fornitori e rimborsi.",
};

export function previewRole(input: Iterable<string>, opts: { slug?: string } = {}): RolePreview {
  const raw = new Set(Array.from(input || [], (p) => String(p || "").trim()).filter(Boolean));
  const isAdmin = opts.slug === "admin" || raw.has("*");
  const permissions = isAdmin
    ? [...ALL_PERMISSION_KEYS]
    : ALL_PERMISSION_KEYS.filter((key) => raw.has(key));
  const granted = new Set(permissions);
  const canEnterAdmin = granted.has("admin.access");
  const visible = visibleAdminNav(permissions);
  const visibleHrefs = new Set(visible.map((item) => item.href));
  const hidden = ADMIN_NAV.filter((item) => !visibleHrefs.has(item.href));

  const warnings: string[] = [];
  if (!canEnterAdmin && permissions.length > 0) {
    warnings.push(
      "Senza «Accesso alla gestione» questo ruolo non entra in /gestione: i permessi selezionati restano inerti finché non lo attivi, a meno che la stessa persona abbia un altro ruolo che lo concede (i permessi dei ruoli si sommano).",
    );
  }
  if (permissions.length === 0) {
    warnings.push(
      "Nessun permesso staff: la persona vede solo la propria area socio, se l'account è collegato a una scheda socio.",
    );
  }
  if (granted.has("members.write") && !granted.has("members.read")) {
    warnings.push(
      "Può creare e modificare anagrafiche e iscrizioni, ma senza «Vedere le anagrafiche» non apre l'elenco Soci né le schede: valuta se aggiungere anche quello.",
    );
  }
  if (granted.has("certificates.verify") && !granted.has("members.read")) {
    warnings.push(
      "Verifica i certificati senza vedere le anagrafiche: la sezione Certificati resta raggiungibile, le schede socio no.",
    );
  }
  for (const key of permissions) {
    if (SENSITIVE[key]) warnings.push(SENSITIVE[key]);
  }
  if (canEnterAdmin && visible.length <= 3) {
    warnings.push(
      "Entra in gestione ma vede solo Dashboard, Onboarding guidato e Sicurezza MFA: aggiungi almeno il permesso della sezione che deve usare.",
    );
  }

  return { permissions, canEnterAdmin, visible, hidden, warnings };
}

/** Etichetta leggibile di un permesso, per anteprime e riepiloghi. */
export function permissionLabel(key: string): string {
  return PERMISSIONS.find((p) => p.key === key)?.label || key;
}

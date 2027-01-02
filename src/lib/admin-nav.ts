/**
 * Menu del gestionale: unica fonte per la navigazione staff (layout) e per
 * l'anteprima "cosa vede questo ruolo" in Utenti e ruoli. Se una sezione
 * cambia permesso, menu e anteprima restano allineati automaticamente.
 * Funzioni pure, nessun accesso a database.
 */

export type AdminNavItem = {
  href: string;
  label: string;
  icon: string;
  /** Permesso richiesto; assente = visibile a chiunque entra in gestione. */
  perm?: string;
};

export const ADMIN_NAV: AdminNavItem[] = [
  { href: "/gestione", label: "Dashboard", icon: "chart" },
  { href: "/gestione/onboarding", label: "Onboarding guidato", icon: "check" },
  { href: "/gestione/soci", label: "Soci", icon: "users", perm: "members.read" },
  { href: "/gestione/iscrizioni", label: "Iscrizioni", icon: "edit", perm: "members.write" },
  { href: "/gestione/certificati", label: "Certificati", icon: "file", perm: "certificates.verify" },
  { href: "/gestione/tesseramenti", label: "Tesseramenti", icon: "shield", perm: "memberships.manage" },
  { href: "/gestione/myacsi", label: "MyACSI", icon: "shield", perm: "myacsi.manage" },
  { href: "/gestione/stagioni", label: "Stagioni", icon: "calendar", perm: "settings.manage" },
  { href: "/gestione/pagamenti", label: "Pagamenti", icon: "chart", perm: "payments.manage" },
  { href: "/gestione/vestiario", label: "Vestiario", icon: "shirt", perm: "clothing.manage" },
  { href: "/gestione/eventi", label: "Eventi", icon: "flag", perm: "events.manage" },
  { href: "/gestione/verbali", label: "Verbali", icon: "file", perm: "members.read" },
  { href: "/gestione/comunicazioni", label: "Comunicazioni", icon: "send", perm: "communications.send" },
  { href: "/gestione/mailing", label: "Mailing list", icon: "mail", perm: "mailing.manage" },
  { href: "/gestione/contenuti", label: "Contenuti", icon: "edit", perm: "content.manage" },
  { href: "/gestione/sponsor", label: "Sponsor", icon: "shield", perm: "content.manage" },
  { href: "/gestione/social", label: "Social gallery", icon: "bookmark", perm: "content.manage" },
  { href: "/gestione/messaggi", label: "Messaggi sito", icon: "bookmark", perm: "content.manage" },
  { href: "/gestione/importa", label: "Importa dati", icon: "upload", perm: "import.manage" },
  { href: "/gestione/utenti", label: "Utenti e ruoli", icon: "user", perm: "users.manage" },
  { href: "/gestione/impostazioni", label: "Impostazioni", icon: "settings", perm: "settings.manage" },
  { href: "/gestione/messa-in-esercizio", label: "Messa in esercizio", icon: "check", perm: "settings.manage" },
  { href: "/gestione/sicurezza", label: "Sicurezza MFA", icon: "shield" },
  { href: "/gestione/audit", label: "Registro attività", icon: "bookmark", perm: "audit.read" },
];

/** Voci di menu visibili con questi permessi (stessa regola del layout). */
export function visibleAdminNav(permissions: Iterable<string>): AdminNavItem[] {
  const granted = new Set(permissions);
  if (!granted.has("admin.access") && !granted.has("*")) return [];
  return ADMIN_NAV.filter((item) => !item.perm || granted.has(item.perm) || granted.has("*"));
}

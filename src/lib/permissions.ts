export const PERMISSIONS = [
  { key: "admin.access", label: "Accesso alla gestione", group: "Generale" },
  { key: "members.read", label: "Vedere le anagrafiche", group: "Soci" },
  { key: "members.write", label: "Creare e modificare anagrafiche", group: "Soci" },
  { key: "certificates.verify", label: "Verificare certificati medici", group: "Soci" },
  { key: "memberships.manage", label: "Gestire tesseramenti", group: "Soci" },
  { key: "myacsi.manage", label: "MyACSI: tesseramenti e certificati (incaricati)", group: "Soci" },
  { key: "payments.manage", label: "Registrare pagamenti", group: "Soci" },
  { key: "finance.manage", label: "Contabilità, bilancio, spese e rimborsi", group: "Sistema" },
  { key: "clothing.manage", label: "Gestire vestiario e ordini", group: "Vestiario" },
  { key: "events.manage", label: "Gestire eventi e iscrizioni", group: "Eventi" },
  { key: "communications.send", label: "Inviare comunicazioni", group: "Comunicazioni" },
  { key: "mailing.manage", label: "Gestire la mailing list", group: "Comunicazioni" },
  { key: "content.manage", label: "Gestire contenuti del sito", group: "Sito" },
  { key: "users.manage", label: "Gestire utenti e ruoli", group: "Sistema" },
  { key: "settings.manage", label: "Modificare impostazioni ordinarie", group: "Sistema" },
  { key: "system.manage", label: "Sistema, segreti, backup e ripristino", group: "Sistema" },
  { key: "import.manage", label: "Importare dati e documenti", group: "Sistema" },
  { key: "audit.read", label: "Consultare il registro attività ", group: "Sistema" },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];

export const ALL_PERMISSION_KEYS = PERMISSIONS.map((p) => p.key) as PermissionKey[];

export type RolePreset = {
  slug: string;
  name: string;
  description: string;
  permissions: PermissionKey[];
  sortOrder: number;
};

export const ROLE_PRESETS: RolePreset[] = [
  {
    slug: "admin",
    name: "Amministratore",
    description: "Controllo completo del gestionale e del sito.",
    permissions: ALL_PERMISSION_KEYS,
    sortOrder: 1,
  },
  {
    slug: "segreteria",
    name: "Segreteria",
    description: "Anagrafiche, tesseramenti, certificati, pagamenti e importazione.",
    permissions: [
      "admin.access",
      "members.read",
      "members.write",
      "certificates.verify",
      "memberships.manage",
      "myacsi.manage",
      "payments.manage",
      "finance.manage",
      "import.manage",
      "audit.read",
    ],
    sortOrder: 2,
  },
  {
    slug: "vestiario",
    name: "Responsabile vestiario",
    description: "Catalogo, campagne ordini, ordini e pagamenti degli ordini.",
    permissions: ["admin.access", "clothing.manage", "payments.manage"],
    sortOrder: 3,
  },
  {
    slug: "eventi",
    name: "Responsabile eventi",
    description: "Calendario, iscrizioni, liste d'attesa e quote eventi.",
    permissions: ["admin.access", "events.manage", "payments.manage"],
    sortOrder: 4,
  },
  {
    slug: "comunicazioni",
    name: "Comunicazioni",
    description: "Messaggi, mailing list, template e contenuti pubblici.",
    permissions: [
      "admin.access",
      "communications.send",
      "mailing.manage",
      "content.manage",
    ],
    sortOrder: 5,
  },
  {
    slug: "tesoreria",
    name: "Tesoreria",
    description: "Pagamenti, contabilità, bilancio, spese e rimborsi.",
    permissions: ["admin.access", "payments.manage", "finance.manage", "audit.read"],
    sortOrder: 6,
  },
  {
    slug: "atleta",
    name: "Atleta",
    description: "Ruolo base: l'accesso ai propri dati è legato alla scheda socio.",
    permissions: [],
    sortOrder: 7,
  },
];


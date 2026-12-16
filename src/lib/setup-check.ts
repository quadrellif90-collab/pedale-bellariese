/**
 * Controlli della messa in esercizio (Fase 0 di docs/ROADMAP.md).
 * Funzioni pure, senza rete nÃ© Appwrite, cosÃ¬ sono testabili con Vitest.
 * I dati dal vivo (tabelle, bucket, amministratori, Telegram) arrivano da `src/lib/setup.ts`.
 */

import { bucketMode, describeCronSchedule, getCronSchedule } from "./deploy-config";

export type SetupState = "ok" | "warn" | "todo";

export type SetupItem = {
  id: string;
  step: number;
  title: string;
  state: SetupState;
  detail: string;
  hint?: string;
  href?: string;
  external?: string;
  /** Verifica a mano: non entra nel conteggio dei controlli automatici. */
  manual?: boolean;
};

export type SetupEnv = {
  projectId: string;
  apiKey: string;
  endpoint: string;
  appUrl: string;
  bootstrapAdminEmail: string;
  hasBrevoKey: boolean;
  fromEmail: string;
  hasTelegramToken: boolean;
  telegramWebhookSecret: string;
  telegramChannelId: string;
  brevoWebhookSecret: string;
  cronSecret: string;
  tickFunctionStatus: string;
  tickDeploymentId: string;
  currentHost: string;
};

export type SetupLiveData = {
  checked: boolean;
  error: string;
  tablesTotal: number;
  tablesMissing: string[];
  bucketsMissing: string[];
  admins: number;
  adminVerified: boolean | null;
  members: number;
  pendingCertificates: number;
  unpaidMemberships: number;
  telegramBot: string;
};

export const EMPTY_LIVE: SetupLiveData = {
  checked: false,
  error: "",
  tablesTotal: 0,
  tablesMissing: [],
  bucketsMissing: [],
  admins: 0,
  adminVerified: null,
  members: 0,
  pendingCertificates: 0,
  unpaidMemberships: 0,
  telegramBot: "",
};

export const SETUP_STEPS: Array<{ id: number; title: string; intro: string }> = [
  { id: 1, title: "Chiavi e configurazione", intro: "Le chiavi si impostano nelle variabili d'ambiente dell'hosting, mai nel repository." },
  { id: 2, title: "Primo avvio e primo amministratore", intro: "Bootstrap di Appwrite e registrazione con l'email indicata in BOOTSTRAP_ADMIN_EMAIL." },
  { id: 3, title: "Operatori, MFA, Telegram e webhook Brevo", intro: "Ruoli, verifica in due passaggi e collegamenti in uscita." },
  { id: 4, title: "Dati reali del club", intro: "Soci, certificati, tesseramenti e quote correnti." },
  { id: 5, title: "Backup", intro: "Export completo NDJSON e download dei file; prova di ripristino." },
  { id: 6, title: "Dominio pubblico e cron", intro: "Pubblicazione, APP_URL allineato e Function cron aggiornata." },
];

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/**
 * Host che non possono essere il dominio pubblico: indirizzi di anteprima degli
 * hosting gratuiti, localhost e IP. Il confronto Ã¨ per suffisso, senza cablare
 * un singolo provider: `*.appwrite.site` Ã¨ il default di Appwrite Sites, gli altri
 * suffissi si aggiungono con `PREVIEW_HOST_SUFFIXES` (separati da virgola).
 */
export function isPreviewHost(host: string): boolean {
  const name = String(host || "").trim().toLowerCase().replace(/:\d+$/, "");
  if (!name) return false;
  if (name === "localhost" || /^\d{1,3}(\.\d{1,3}){3}$/.test(name) || name.endsWith(".local")) return true;
  const suffixes = [".appwrite.site", ...(process.env.PREVIEW_HOST_SUFFIXES || "").split(",")]
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return suffixes.some((suffix) => name === suffix.replace(/^\./, "") || name.endsWith(suffix.startsWith(".") ? suffix : `.${suffix}`));
}

export function maskValue(value: string, visible = 6): string {
  const raw = String(value || "");
  if (!raw) return "";
  if (raw.length <= visible) return raw;
  return `${raw.slice(0, visible)}â€¦`;
}

function listNames(names: string[], max = 6): string {
  if (names.length <= max) return names.join(", ");
  return `${names.slice(0, max).join(", ")} e altre ${names.length - max}`;
}

export function buildSetupChecklist(env: SetupEnv, live: SetupLiveData): SetupItem[] {
  const items: SetupItem[] = [];
  const appwrite = Boolean(env.projectId && env.apiKey);
  const httpsUrl = /^https:\/\//i.test(env.appUrl);
  const appHost = hostOf(env.appUrl);
  const hostMismatch = Boolean(env.currentHost && appHost && env.currentHost !== appHost);
  const previewHost = isPreviewHost(env.currentHost || "");

  /* ------------------------------ 1. Chiavi ------------------------------- */

  items.push({
    id: "appwrite",
    step: 1,
    title: "Appwrite Cloud: Project ID e API key",
    state: appwrite ? "ok" : "todo",
    detail: appwrite ? `Progetto ${env.projectId} Â· ${env.endpoint}` : "Mancano APPWRITE_PROJECT_ID e/o APPWRITE_API_KEY.",
    hint: appwrite
      ? undefined
      : "Crea il progetto su Appwrite Cloud in regione UE (Francoforte) e una API key con gli scope TablesDB, Storage, Auth e Functions; inserisci i valori nelle variabili d'ambiente dell'hosting.",
    external: appwrite ? undefined : "https://cloud.appwrite.io",
  });

  items.push({
    id: "admin-email",
    step: 1,
    title: "Email del primo amministratore",
    state: env.bootstrapAdminEmail ? "ok" : "todo",
    detail: env.bootstrapAdminEmail ? env.bootstrapAdminEmail : "BOOTSTRAP_ADMIN_EMAIL mancante.",
    hint: env.bootstrapAdminEmail
      ? undefined
      : "Ãˆ l'email con cui ti registri sul sito: dopo la verifica il ruolo Amministratore viene assegnato una sola volta.",
  });

  if (!env.appUrl) {
    items.push({
      id: "app-url",
      step: 1,
      title: "URL pubblico del sito (APP_URL)",
      state: "todo",
      detail: "APP_URL non impostato.",
      hint: "Serve per cron, webhook Telegram e Brevo e per i link nelle email. Inserisci l'URL pubblico, per esempio https://tuo-sito.example.com.",
    });
  } else if (!httpsUrl) {
    items.push({
      id: "app-url",
      step: 1,
      title: "URL pubblico del sito (APP_URL)",
      state: "warn",
      detail: `APP_URL non inizia con https: ${env.appUrl}`,
      hint: "Appwrite e i webhook accettano solo https.",
    });
  } else if (hostMismatch) {
    items.push({
      id: "app-url",
      step: 1,
      title: "URL pubblico del sito (APP_URL)",
      state: "warn",
      detail: `APP_URL punta a ${appHost} ma stai navigando su ${env.currentHost}.`,
      hint: "Se il sito Ã¨ pubblicato su un altro dominio, aggiorna APP_URL e premi Â«Distribuisci / aggiorna cronÂ» in Impostazioni â†’ Sistema.",
    });
  } else {
    items.push({
      id: "app-url",
      step: 1,
      title: "URL pubblico del sito (APP_URL)",
      state: "ok",
      detail: env.appUrl,
    });
  }

  items.push({
    id: "brevo",
    step: 1,
    title: "Email transazionali (Brevo)",
    state: env.hasBrevoKey && env.fromEmail ? "ok" : "warn",
    detail: env.hasBrevoKey && env.fromEmail
      ? `BREVO_API_KEY presente Â· mittente ${env.fromEmail}`
      : !env.hasBrevoKey && !env.fromEmail
        ? "Email non ancora attive: mancano BREVO_API_KEY e il mittente."
        : !env.hasBrevoKey
          ? "Manca BREVO_API_KEY: le email restano in coda."
          : "Manca l'email mittente in Impostazioni â†’ Email.",
    hint: env.hasBrevoKey && env.fromEmail ? undefined : "Senza Brevo il gestionale funziona, ma inviti, ricevute e comunicazioni restano in coda. Le email di autenticazione brandizzate richiedono il piano Appwrite Start con SMTP Brevo.",
    href: "/gestione/impostazioni#email",
  });

  items.push({
    id: "telegram",
    step: 1,
    title: "Bot Telegram",
    state: env.hasTelegramToken ? "ok" : "warn",
    detail: env.hasTelegramToken ? "TELEGRAM_BOT_TOKEN presente." : "Telegram non attivo (facoltativo).",
    hint: env.hasTelegramToken ? undefined : "Crea il bot con @BotFather, inserisci il token e imposta il canale in Impostazioni â†’ Telegram.",
    external: env.hasTelegramToken ? undefined : "https://t.me/BotFather",
    href: "/gestione/impostazioni#telegram",
  });

  /* ----------------------------- 2. Primo avvio ---------------------------- */

  if (!appwrite) {
    items.push({
      id: "database",
      step: 2,
      title: "Database e tabelle",
      state: "todo",
      detail: "Si controllano dopo l'inserimento delle chiavi Appwrite.",
      hint: "Il bootstrap crea da solo database, tabelle, bucket, ruoli e impostazioni al primo avvio.",
    });
  } else if (!live.checked) {
    items.push({
      id: "database",
      step: 2,
      title: "Database e tabelle",
      state: "todo",
      detail: "Premi Â«Esegui verificaÂ» per controllare database, tabelle e bucket su Appwrite.",
      hint: "La verifica legge Appwrite dal server: non modifica nulla.",
    });
  } else if (live.error && live.tablesTotal === 0) {
    items.push({
      id: "database",
      step: 2,
      title: "Database e tabelle",
      state: "warn",
      detail: `Verifica non riuscita: ${live.error}`,
      hint: "Controlla Project ID, API key e endpoint, poi premi Â«Esegui bootstrapÂ» in Impostazioni â†’ Sistema.",
      href: "/gestione/impostazioni#sistema",
    });
  } else if (live.tablesMissing.length) {
    items.push({
      id: "database",
      step: 2,
      title: "Database e tabelle",
      state: "warn",
      detail: `Mancano ${live.tablesMissing.length} tabelle su ${live.tablesTotal}: ${listNames(live.tablesMissing)}.`,
      hint: "Premi Â«Esegui bootstrapÂ» in Impostazioni â†’ Sistema: il bootstrap Ã¨ idempotente e aggiunge solo quello che manca.",
      href: "/gestione/impostazioni#sistema",
    });
  } else {
    items.push({
      id: "database",
      step: 2,
      title: "Database e tabelle",
      state: "ok",
      detail: `Tutte le ${live.tablesTotal} tabelle sono presenti.`,
    });
  }

  if (appwrite && live.checked && !live.error) {
    items.push({
      id: "buckets",
      step: 2,
      title: "Bucket dei file",
      state: live.bucketsMissing.length ? "warn" : "ok",
      detail: live.bucketsMissing.length
        ? `Mancano i bucket: ${live.bucketsMissing.join(", ")}.`
        : bucketMode() === "unico"
          ? "Bucket unico dei file presente (documenti privati e immagini pubbliche per permesso di file)."
          : "Bucket documenti (privato) e media (pubblico) presenti.",
      hint: live.bucketsMissing.length ? "Premi Â«Esegui bootstrapÂ» in Impostazioni â†’ Sistema." : undefined,
      href: live.bucketsMissing.length ? "/gestione/impostazioni#sistema" : undefined,
    });
  }

  if (!appwrite) {
    items.push({
      id: "first-admin",
      step: 2,
      title: "Primo amministratore",
      state: "todo",
      detail: "Si registra dopo il primo avvio con Appwrite configurato.",
      hint: "Vai su /registrati con l'email di BOOTSTRAP_ADMIN_EMAIL, verifica l'email e accedi.",
    });
  } else if (!live.checked) {
    items.push({
      id: "first-admin",
      step: 2,
      title: "Primo amministratore",
      state: "todo",
      detail: "Premi Â«Esegui verificaÂ» per controllare se esiste un amministratore.",
    });
  } else if (live.admins === 0) {
    items.push({
      id: "first-admin",
      step: 2,
      title: "Primo amministratore",
      state: "todo",
      detail: "Nessun amministratore in archivio.",
      hint: env.bootstrapAdminEmail
        ? `Registrati su /registrati con ${env.bootstrapAdminEmail}, verifica l'email e accedi: il ruolo Amministratore viene assegnato una sola volta.`
        : "Imposta BOOTSTRAP_ADMIN_EMAIL nelle variabili d'ambiente, poi registrati su /registrati con quella email e verificala.",
      href: "/registrati",
    });
  } else if (live.adminVerified === false) {
    items.push({
      id: "first-admin",
      step: 2,
      title: "Primo amministratore",
      state: "warn",
      detail: `Amministratori: ${live.admins}, ma l'email del primo non risulta verificata.`,
      hint: "Apri il link ricevuto per email (o richiedilo da /verifica-email): senza verifica il ruolo resta sospeso.",
    });
  } else {
    items.push({
      id: "first-admin",
      step: 2,
      title: "Primo amministratore",
      state: "ok",
      detail: `Amministratori attivi: ${live.admins}.`,
    });
  }

  items.push({
    id: "cron-secret",
    step: 2,
    title: "Segreti interni generati dal bootstrap",
    state: env.cronSecret && env.brevoWebhookSecret && env.telegramWebhookSecret ? "ok" : appwrite ? "todo" : "todo",
    detail:
      env.cronSecret && env.brevoWebhookSecret && env.telegramWebhookSecret
        ? "Segreti cron, webhook Brevo e webhook Telegram presenti."
        : "Segreti interni mancanti: il bootstrap non Ã¨ ancora stato completato.",
    hint: "Premi Â«Esegui bootstrapÂ» in Impostazioni â†’ Sistema.",
    href: "/gestione/impostazioni#sistema",
  });

  /* --------------------------- 3. Operatori e canali ------------------------ */

  items.push({
    id: "operators",
    step: 3,
    title: "Operatori, ruoli e MFA",
    state: live.checked && live.admins === 0 ? "todo" : "warn",
    manual: true,
    detail: live.checked && live.admins === 0 ? "Prima crea almeno un amministratore." : "Verifica a mano: chi opera deve avere un ruolo e la MFA attiva.",
    hint: "Crea gli account operatori da Gestione â†’ Utenti e ruoli; ogni operatore attiva la MFA TOTP da Gestione â†’ Sicurezza MFA con email verificata.",
    href: "/gestione/utenti",
  });

  items.push({
    id: "telegram-webhook",
    step: 3,
    title: "Webhook Telegram",
    state: !env.hasTelegramToken
      ? "warn"
      : live.telegramBot.startsWith("@")
        ? "ok"
        : env.telegramWebhookSecret
          ? "todo"
          : "todo",
    detail: !env.hasTelegramToken
      ? "Telegram non attivo (facoltativo)."
      : live.telegramBot
        ? `Bot ${live.telegramBot}`
        : "Webhook non verificato: token presente, controllo dal vivo non ancora eseguito.",
    hint: !env.hasTelegramToken
      ? "Solo se il club usa Telegram: crea il bot con @BotFather e inserisci TELEGRAM_BOT_TOKEN."
      : "Imposta il canale in Impostazioni â†’ Telegram e premi Â«Attiva / verifica webhook TelegramÂ».",
    href: "/gestione/impostazioni#telegram",
  });

  items.push({
    id: "brevo-webhook",
    step: 3,
    title: "Webhook Brevo",
    state: env.appUrl && env.brevoWebhookSecret ? "ok" : appwrite ? "todo" : "todo",
    detail:
      env.appUrl && env.brevoWebhookSecret
        ? "URL pronto: va copiato in Brevo â†’ Transactional â†’ Impostazioni â†’ Webhook."
        : "URL non disponibile: servono APP_URL e il segreto generato dal bootstrap.",
    hint: "Incolla l'URL mostrato in Impostazioni â†’ Sistema nella sezione Webhook di Brevo: aggiorna disiscrizioni, rimbalzi e consegne.",
    href: "/gestione/impostazioni#sistema",
  });

  /* ------------------------------ 4. Dati reali ----------------------------- */

  if (!live.checked) {
    items.push({
      id: "data",
      step: 4,
      title: "Soci, certificati e tesseramenti",
      state: "todo",
      detail: "Premi Â«Esegui verificaÂ» per contare soci, certificati in attesa e quote da incassare.",
    });
  } else if (live.members === 0) {
    items.push({
      id: "data",
      step: 4,
      title: "Soci, certificati e tesseramenti",
      state: "todo",
      detail: "Nessun socio in archivio.",
      hint: "Importa l'anagrafica da Gestione â†’ Importa dati (CSV/XLSX) con lo ZIP di certificati e documenti; prova prima in modalitÃ  Â«Solo analisiÂ».",
      href: "/gestione/importa",
    });
  } else {
    items.push({
      id: "data",
      step: 4,
      title: "Soci in archivio",
      state: "ok",
      detail: `Soci: ${live.members}.`,
      href: "/gestione/soci",
    });
    items.push({
      id: "certificates",
      step: 4,
      title: "Certificati da verificare",
      state: live.pendingCertificates > 0 ? "warn" : "ok",
      detail: live.pendingCertificates > 0 ? `Certificati in attesa di verifica: ${live.pendingCertificates}.` : "Nessun certificato in attesa.",
      hint: live.pendingCertificates > 0 ? "Approva o rifiuta i certificati importati: lo stato scaduto/in scadenza si calcola dalla data." : undefined,
      href: "/gestione/certificati",
    });
    items.push({
      id: "payments",
      step: 4,
      title: "Quote da incassare",
      state: live.unpaidMemberships > 0 ? "warn" : "ok",
      detail: live.unpaidMemberships > 0 ? `Tesseramenti da pagare o parziali: ${live.unpaidMemberships}.` : "Nessuna quota in attesa di incasso.",
      hint: live.unpaidMemberships > 0 ? "Registra gli incassi da Gestione â†’ Tesseramenti (bonifico, contanti, POS)." : undefined,
      href: "/gestione/tesseramenti",
    });
  }

  /* ------------------------------- 5. Backup ------------------------------- */

  items.push({
    id: "backup",
    step: 5,
    title: "Backup Appwrite e prova di ripristino",
    state: "warn",
    manual: true,
    detail: "Non controllabile dal server: da confermare a mano.",
    hint: "Piano Appwrite Start (backup giornalieri): in Appwrite Console â†’ Backups verifica l'ultimo backup e prova un ripristino su un progetto di prova prima di caricare dati reali.",
    external: "https://cloud.appwrite.io",
  });

  /* ------------------------- 6. Dominio pubblico e cron -------------------- */

  items.push({
    id: "domain",
    step: 6,
    title: "Dominio pubblico",
    state: !env.currentHost || previewHost ? "warn" : "ok",
    detail: !env.currentHost
      ? "Dominio non rilevato dalla richiesta."
      : previewHost
        ? `Stai usando un indirizzo di preview (${env.currentHost}): non Ã¨ il dominio pubblico.`
        : `Dominio: ${env.currentHost}.`,
    hint: !env.currentHost
      ? "Apri la pagina dall'indirizzo pubblico del sito per confermare il dominio."
      : previewHost
        ? "Pubblica il sito e imposta APP_URL con il dominio pubblico; se il club usa un dominio proprio aggiungilo in Appwrite â†’ Auth â†’ Platforms/Web."
        : "Verifica che il dominio sia tra le Web platforms di Appwrite, altrimenti verifica email e recupero password non funzionano.",
  });

  const cronStatus = env.tickFunctionStatus;
  items.push({
    id: "cron",
    step: 6,
    title: "Function cron",
    state: cronStatus === "active" ? "ok" : !env.appUrl ? "todo" : cronStatus === "failed" || cronStatus === "errore" ? "warn" : "todo",
    detail: !env.appUrl
      ? "Imposta APP_URL, poi distribuisci il cron."
      : cronStatus === "active"
        ? `Function attiva, ${describeCronSchedule(getCronSchedule())}.`
        : cronStatus
          ? `Stato Function: ${cronStatus}.`
          : "Function non ancora distribuita.",
    hint:
      cronStatus === "active"
        ? undefined
        : "In Impostazioni â†’ Sistema premi Â«Distribuisci / aggiorna cronÂ», poi Â«Aggiorna stato FunctionÂ» dopo qualche istante; nel frattempo puoi usare Â«Esegui ciclo oraÂ».",
    href: "/gestione/impostazioni#sistema",
  });

  return items;
}

export function setupSummary(items: SetupItem[]): { ok: number; warn: number; todo: number; manual: number; total: number; done: boolean } {
  const auto = items.filter((i) => !i.manual);
  const ok = auto.filter((i) => i.state === "ok").length;
  const warn = auto.filter((i) => i.state === "warn").length;
  const todo = auto.filter((i) => i.state === "todo").length;
  const manual = items.length - auto.length;
  return { ok, warn, todo, manual, total: auto.length, done: todo === 0 && warn === 0 };
}


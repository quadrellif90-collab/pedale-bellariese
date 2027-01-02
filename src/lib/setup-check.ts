/**
 * Controlli della messa in esercizio (Fase 0 di docs/ROADMAP.md).
 * Funzioni pure, senza rete né Supabase, così sono testabili con Vitest.
 * I dati dal vivo (collezioni, admin, Telegram) arrivano da `src/lib/setup.ts`.
 */

import { describeCronSchedule, getCronSchedule } from "./deploy-config";
import { formatDateTime } from "./utils";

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
  appUrl: string;
  bootstrapAdminEmail: string;
  storageConfigured: boolean;
  storageMissing: string[];
  hasSendGridKey: boolean;
  /** Chiave API Brevo presente (alternativa a SendGrid per le email). */
  hasBrevoKey?: boolean;
  fromEmail: string;
  hasTelegramToken: boolean;
  telegramWebhookSecret: string;
  telegramChannelId: string;
  sendgridWebhookSecret: string;
  cronSecret: string;
  cronFunctionStatus: string;
  currentHost: string;
  /** Data ISO dell'ultimo backup riuscito (manuale o pianificato) e origine. */
  lastBackupAt?: string;
  lastBackupSource?: string;
  /** Pianificazione backup salvata: "off" | "daily" | "weekly". */
  backupFrequency?: string;
  /** Esito dell'ultimo tentativo di backup: "ok" | "errore" | "". */
  lastBackupStatus?: string;
};

export type SetupLiveData = {
  checked: boolean;
  error: string;
  collectionsTotal: number;
  collectionsMissing: string[];
  admins: number;
  adminVerified: boolean | null;
  members: number;
  pendingCertificates: number;
  unpaidMemberships: number;
  telegramBot: string;
  /** Cron di GitHub Actions: "active" (ultimo ciclo riuscito), altro stato o stringa vuota. */
  githubCron: string;
  /** Bucket S3 raggiungibile (null se non verificato o non configurato). */
  storageBucketOk: boolean | null;
  /** Errore dell'ultimo HeadBucket (Messaggio breve) o stringa vuota. */
  storageError: string;
  /** Regole di sicurezza attive sul progetto. */
  rules: RulesLive;
};

/** Stato delle regole distribuite, letto dall'API Supabase Rules. */
export type RulesLive = {
  database: boolean;
  /** Contenuto identico ai file del repository (null se non verificabile). */
  aligned: boolean | null;
  error: string;
  /** Indici composti attesi da supabase/migrations (indici). */
  indexesExpected: number;
  /** Indici composti presenti e pronti (READY). */
  indexesReady: number;
  /** Indici composti non pronti (mancanti o in costruzione). */
  indexesPending: string[];
  /** Errore di lettura degli indici composti o stringa vuota. */
  indexesError: string;
};

export const EMPTY_RULES: RulesLive = {
  database: false,
  aligned: null,
  error: "",
  indexesExpected: 0,
  indexesReady: 0,
  indexesPending: [],
  indexesError: "",
};

export const EMPTY_LIVE: SetupLiveData = {
  checked: false,
  error: "",
  collectionsTotal: 0,
  collectionsMissing: [],
  admins: 0,
  adminVerified: null,
  members: 0,
  pendingCertificates: 0,
  unpaidMemberships: 0,
  telegramBot: "",
  githubCron: "",
  storageBucketOk: null,
  storageError: "",
  rules: { ...EMPTY_RULES },
};

export const SETUP_STEPS: Array<{ id: number; title: string; intro: string }> = [
  { id: 1, title: "Chiavi e configurazione", intro: "Le chiavi si impostano nelle variabili d'ambiente dell'hosting, mai nel repository." },
  { id: 2, title: "Primo avvio e primo amministratore", intro: "Inizializzazione Supabase, archivio file (API S3) e registrazione con l'email indicata in BOOTSTRAP_ADMIN_EMAIL." },
  { id: 3, title: "Operatori, MFA, Telegram e webhook SendGrid", intro: "Ruoli, verifica in due passaggi e collegamenti in uscita." },
  { id: 4, title: "Dati reali del club", intro: "Soci, certificati, tesseramenti e quote correnti." },
  { id: 5, title: "Backup", intro: "Backup completo da Impostazioni → Backup (dati NDJSON e file del bucket), pianificazione con il cron e prova di ripristino." },
  { id: 6, title: "Dominio pubblico e cron", intro: "Pubblicazione, APP_URL allineato e Cloud Scheduler configurato." },
];

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export function isPreviewHost(host: string): boolean {
  const name = String(host || "").trim().toLowerCase().replace(/:\d+$/, "");
  if (!name) return false;
  if (name === "localhost" || /^\d{1,3}(\.\d{1,3}){3}$/.test(name) || name.endsWith(".local")) return true;
  const suffixes = [".appwrite.site", ".supabaseapp.com", ".web.app", ...(process.env.PREVIEW_HOST_SUFFIXES || "").split(",")]
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return suffixes.some((suffix) => name === suffix.replace(/^\./, "") || name.endsWith(suffix.startsWith(".") ? suffix : `.${suffix}`));
}

export function maskValue(value: string, visible = 6): string {
  const raw = String(value || "");
  if (!raw) return "";
  if (raw.length <= visible) return raw;
  return `${raw.slice(0, visible)}…`;
}

/** Un ciclo cron esterno vale come attivo per 12 ore dall'ultimo riuscito:
 *  GitHub Actions può ritardare le esecuzioni pianificate. */
export const GITHUB_CRON_WINDOW_MS = 12 * 60 * 60 * 1000;

/** Ultimo ciclo cron esterno riuscito entro la finestra (data ISO, vuota se mai). */
export function cronRunFresh(lastRunAt: string, now = Date.now()): boolean {
  const at = Date.parse(String(lastRunAt || ""));
  return Number.isFinite(at) && now - at < GITHUB_CRON_WINDOW_MS;
}

function listNames(names: string[], max = 6): string {
  if (names.length <= max) return names.join(", ");
  return `${names.slice(0, max).join(", ")} e altre ${names.length - max}`;
}

/** Finestra di freschezza dell'ultimo backup riuscito per frequenza. */
export function backupSetupState(
  env: Pick<SetupEnv, "lastBackupAt" | "backupFrequency" | "lastBackupStatus">,
  now: Date = new Date(),
): { state: SetupState; reason: string } {
  const frequency = String(env.backupFrequency || "off").trim().toLowerCase();
  if (frequency !== "daily" && frequency !== "weekly") {
    return { state: "warn", reason: "pianificazione disattivata" };
  }
  if (String(env.lastBackupStatus || "") === "errore") {
    return { state: "warn", reason: "ultimo tentativo non riuscito" };
  }
  const last = Date.parse(String(env.lastBackupAt || ""));
  if (!Number.isFinite(last)) return { state: "warn", reason: "nessun backup riuscito registrato" };
  const maxAgeMs = (frequency === "daily" ? 2 : 14) * 24 * 60 * 60 * 1000;
  if (now.getTime() - last > maxAgeMs) return { state: "warn", reason: "ultimo backup riuscito troppo vecchio" };
  return { state: "ok", reason: "" };
}

export function buildSetupChecklist(env: SetupEnv, live: SetupLiveData): SetupItem[] {
  const items: SetupItem[] = [];
  const supabase = Boolean(env.projectId);
  const httpsUrl = /^https:\/\//i.test(env.appUrl);
  const appHost = hostOf(env.appUrl);
  const hostMismatch = Boolean(env.currentHost && appHost && env.currentHost !== appHost);
  const previewHost = isPreviewHost(env.currentHost || "");

  /* ------------------------------ 1. Chiavi ------------------------------- */

  items.push({
    id: "supabase",
    step: 1,
    title: "Supabase: Project ID e credenziali",
    state: supabase ? "ok" : "todo",
    detail: supabase ? `Progetto ${env.projectId}` : "Mancano SUPABASE_URL e SUPABASE_SECRET_KEY.",
    hint: supabase
      ? undefined
      : "Crea il progetto Supabase nella regione UE. Abilita Authentication (email/password) e database; copia le chiavi client e Admin SDK nelle variabili d'ambiente. I file usano un archivio compatibile S3, non Supabase Storage.",
    external: supabase ? undefined : "https://console.supabase.google.com",
  });

  items.push({
    id: "admin-email",
    step: 1,
    title: "Email del primo amministratore",
    state: env.bootstrapAdminEmail ? "ok" : "todo",
    detail: env.bootstrapAdminEmail ? env.bootstrapAdminEmail : "BOOTSTRAP_ADMIN_EMAIL mancante.",
    hint: env.bootstrapAdminEmail
      ? undefined
      : "È l'email con cui ti registri sul sito: il ruolo Amministratore viene assegnato una sola volta, senza aspettare la verifica dell'email.",
  });

  if (!env.appUrl) {
    items.push({
      id: "app-url",
      step: 1,
      title: "URL pubblico del sito (APP_URL)",
      state: "todo",
      detail: "APP_URL non impostato.",
      hint: "Serve per cron, webhook email e Telegram e per i link nelle email. Inserisci l'URL pubblico, per esempio https://tuo-sito.example.com.",
    });
  } else if (!httpsUrl) {
    items.push({
      id: "app-url",
      step: 1,
      title: "URL pubblico del sito (APP_URL)",
      state: "warn",
      detail: `APP_URL non inizia con https: ${env.appUrl}`,
      hint: "Supabase e i webhook accettano solo https.",
    });
  } else if (hostMismatch) {
    items.push({
      id: "app-url",
      step: 1,
      title: "URL pubblico del sito (APP_URL)",
      state: "warn",
      detail: `APP_URL punta a ${appHost} ma stai navigando su ${env.currentHost}.`,
      hint: "Se il sito è pubblicato su un altro dominio, aggiorna APP_URL.",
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

  const emailKey = env.hasSendGridKey
    ? "SENDGRID_API_KEY"
    : env.hasBrevoKey
      ? "BREVO_API_KEY"
      : "";
  items.push({
    id: "brevo",
    step: 1,
    title: "Email transazionali (SendGrid/Brevo)",
    state: emailKey && env.fromEmail ? "ok" : "warn",
    detail: emailKey && env.fromEmail
      ? `${emailKey} presente · mittente ${env.fromEmail}`
      : emailKey
        ? `${emailKey} presente ma manca il mittente in Impostazioni → Email.`
        : env.hasTelegramToken
          ? `TELEGRAM_BOT_TOKEN presente`
          : `Nessun servizio di email configurato`,
    hint: emailKey && env.fromEmail
      ? undefined
      : env.hasTelegramToken && !emailKey
        ? undefined
        : "Aggiungi SENDGRID_API_KEY oppure BREVO_API_KEY all'hosting e imposta il mittente verificato.",
    href: "/gestione/impostazioni#email",
  });

  items.push({
    id: "telegram",
    step: 1,
    title: "Bot Telegram",
    state: env.hasTelegramToken ? "ok" : "warn",
    detail: env.hasTelegramToken ? "TELEGRAM_BOT_TOKEN presente." : "Telegram non attivo (facoltativo).",
    hint: env.hasTelegramToken ? undefined : "Crea il bot con @BotFather, inserisci il token e imposta il canale in Impostazioni → Telegram.",
    external: env.hasTelegramToken ? undefined : "https://t.me/BotFather",
    href: "/gestione/impostazioni#telegram",
  });

  /* ----------------------------- 2. Primo avvio ---------------------------- */

  if (!supabase) {
    items.push({
      id: "database",
      step: 2,
      title: "database: collezioni e indici",
      state: "todo",
      detail: "Si controllano dopo l'inserimento delle chiavi Supabase.",
      hint: "Le collezioni e gli indici nascono al primo deploy: Impostazioni → Sistema → «Distribuisci regole e indici».",
    });
  } else if (!live.checked) {
    items.push({
      id: "database",
      step: 2,
      title: "database: collezioni e indici",
      state: "todo",
      detail: "Premi «Esegui verifica» per controllare collezioni e indici su database.",
      hint: "La verifica legge database dal server: non modifica nulla.",
    });
  } else if (live.error && live.collectionsTotal === 0) {
    items.push({
      id: "database",
      step: 2,
      title: "database: collezioni e indici",
      state: "warn",
      detail: `Verifica non riuscita: ${live.error}`,
      hint: "Controlla Project ID e credenziali Admin, poi fai deploy delle regole e indici.",
      href: "/gestione/impostazioni#sistema",
    });
  } else if (live.collectionsMissing.length) {
    items.push({
      id: "database",
      step: 2,
      title: "database: collezioni e indici",
      state: "warn",
      detail: `Nessun documento in ${live.collectionsMissing.length} collezioni su ${live.collectionsTotal}: ${listNames(live.collectionsMissing)}.`,
      hint: "Le collezioni si popolano con i dati del club; gli indici si creano da Impostazioni → Sistema → «Distribuisci regole e indici».",
      href: "/gestione/impostazioni#sistema",
    });
  } else {
    items.push({
      id: "database",
      step: 2,
      title: "database: collezioni e indici",
      state: "ok",
      detail: `Tutte le ${live.collectionsTotal} collezioni sono presenti.`,
    });
  }

  items.push({
    id: "storage",
    step: 2,
    title: "Archivio file (API S3)",
    state: !env.storageConfigured
      ? "todo"
      : !live.checked
        ? "todo"
        : live.storageBucketOk === false
          ? "warn"
          : live.storageBucketOk === true
            ? "ok"
            : "todo",
    detail: !env.storageConfigured
      ? `Configurazione incompleta: ${env.storageMissing.length ? env.storageMissing.join(", ") : "imposta le variabili S3_*"}.`
      : !live.checked
        ? "Premi «Esegui verifica» per controllare l'accesso al bucket."
        : live.storageBucketOk === false
          ? `Bucket non raggiungibile${live.storageError ? ` (${live.storageError})` : ""}: controlla endpoint, regione, nome del bucket e credenziali S3.`
          : live.storageBucketOk === true
            ? "Le credenziali raggiungono il bucket."
            : "Bucket non verificato.",
    hint: !env.storageConfigured
      ? "Supabase Storage (1 GB gratuito, senza carta): crea un bucket privato e una coppia di chiavi S3 in Storage → S3, poi inserisci S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID e S3_SECRET_ACCESS_KEY nell'hosting."
      : live.storageBucketOk === true
        ? "HeadBucket verifica l'accessibilità, non la visibilità pubblica: conferma nel pannello del provider che il bucket non sia pubblico."
        : undefined,
    external: !env.storageConfigured ? "https://supabase.com/docs/guides/storage/s3/authentication" : undefined,
  });

  const rulesAligned = live.checked && live.rules.database && live.rules.aligned === true;
  const indexesPending = live.rules.indexesPending || [];
  const indexesOk = !live.rules.indexesError && indexesPending.length === 0;
  items.push({
    id: "rules",
    step: 2,
    title: "Regole database e indici distribuiti",
    state: !supabase
      ? "todo"
      : !live.checked
        ? "todo"
        : live.rules.error && !live.rules.database
          ? "warn"
          : !live.rules.database
            ? "todo"
            : live.rules.aligned === false || live.rules.aligned === null
              ? "warn"
              : live.rules.indexesError
                ? "warn"
                : indexesPending.length
                  ? "warn"
                  : "ok",
    detail: !supabase
      ? "Si controllano dopo l'inserimento delle chiavi Supabase."
      : !live.checked
        ? "Premi «Esegui verifica» per leggere le regole e gli indici attivi sul progetto."
        : live.rules.error && !live.rules.database
          ? `Non riesco a leggere le regole attive: ${live.rules.error}`
          : !live.rules.database
            ? "Regole database non ancora distribuite sul progetto."
            : live.rules.aligned === false
              ? "Regole distribuite ma diverse dai file del repository: ridistribuiscile."
              : live.rules.aligned === null
                ? "Regole database attive, ma l'allineamento non è verificabile."
                : live.rules.indexesError
                  ? `Non riesco a leggere gli indici composti: ${live.rules.indexesError}`
                  : indexesPending.length
                    ? `Indici composti non pronti: ${indexesPending.length} su ${live.rules.indexesExpected} (${listNames(indexesPending)}).`
                    : live.rules.indexesExpected
                      ? `Regole database attive e allineate al repository; ${live.rules.indexesReady} indici composti pronti.`
                      : "Regole database attive e allineate al repository.",
    hint: !rulesAligned
      ? "In Impostazioni → Sistema premi «Distribuisci regole e indici» (al service account servono i ruoli Supabase Rules Admin e Cloud Datastore Index Admin, oppure Supabase Admin). In alternativa: workflow «Deploy regole Supabase» su GitHub o supabase deploy --only supabase/migrations (RLS),database:indexes."
      : !indexesOk
        ? "In Impostazioni → Sistema premi «Distribuisci regole e indici» per creare gli indici mancanti e aspetta che database finisca di costruirli (stato «Abilitato» nella Console). Al service account serve il ruolo Cloud Datastore Index Admin."
        : undefined,
    href: "/gestione/impostazioni#regole",
  });

  if (!supabase) {
    items.push({
      id: "first-admin",
      step: 2,
      title: "Primo amministratore",
      state: "todo",
      detail: "Si registra dopo il primo avvio con Supabase configurato.",
      hint: "Vai su /registrati con l'email di BOOTSTRAP_ADMIN_EMAIL: dopo la registrazione entri subito in gestione come amministratore.",
    });
  } else if (!live.checked) {
    items.push({
      id: "first-admin",
      step: 2,
      title: "Primo amministratore",
      state: "todo",
      detail: "Premi «Esegui verifica» per controllare se esiste un amministratore.",
    });
  } else if (live.admins === 0) {
    items.push({
      id: "first-admin",
      step: 2,
      title: "Primo amministratore",
      state: "todo",
      detail: "Nessun amministratore in archivio.",
      hint: env.bootstrapAdminEmail
        ? `Registrati su /registrati con ${env.bootstrapAdminEmail}: il ruolo Amministratore viene assegnato una sola volta e l'accesso è automatico.`
        : "Imposta BOOTSTRAP_ADMIN_EMAIL nelle variabili d'ambiente, poi registrati su /registrati con quella email.",
      href: "/registrati",
    });
  } else if (live.adminVerified === false) {
    items.push({
      id: "first-admin",
      step: 2,
      title: "Primo amministratore",
      state: "ok",
      detail: "Amministratore attivo; email non ancora verificata (facoltativa).",
      hint: "Se vuoi, invia il link di verifica da Gestione → Sicurezza MFA; non blocca più né la MFA né la gestione.",
      href: "/gestione/sicurezza",
    });
  }

  items.push({
    id: "secrets",
    step: 2,
    title: "Segreti interni (cron, webhook, push)",
    state: env.cronSecret && env.sendgridWebhookSecret && env.telegramWebhookSecret ? "ok" : "todo",
    detail:
      env.cronSecret && env.sendgridWebhookSecret && env.telegramWebhookSecret
        ? "Segreti cron, webhook email e webhook Telegram presenti in settings/system."
        : "Segreti interni mancanti in settings/system.",
    hint: "Si generano da soli al primo avvio con le credenziali Admin (bootstrap). Se mancano, apri Impostazioni → Sistema e premi «Allinea tutti i servizi».",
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
    hint: "Crea gli account operatori da Gestione → Utenti e ruoli; ogni operatore attiva la MFA TOTP da Gestione → Sicurezza MFA.",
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
      : "Imposta il canale in Impostazioni → Telegram e premi «Attiva / verifica webhook Telegram».",
    href: "/gestione/impostazioni#telegram",
  });

  items.push({
    id: "sendgrid-webhook",
    step: 3,
    title: "Webhook email (SendGrid)",
    state: env.appUrl && env.sendgridWebhookSecret ? "ok" : supabase ? "todo" : "todo",
    detail:
      env.appUrl && env.sendgridWebhookSecret
        ? "URL pronto: lo crea o aggiorna «Allinea tutti i servizi» con SENDGRID_API_KEY."
        : "URL non disponibile: servono APP_URL e il segreto del webhook email.",
    hint: "Se non usi la chiave API, incolla l'URL mostrato in Impostazioni → Sistema nella sezione webhook di SendGrid: aggiorna disiscrizioni, rimbalzi e consegne.",
    href: "/gestione/impostazioni#sistema",
  });

  /* ------------------------------ 4. Dati reali ----------------------------- */

  if (!live.checked) {
    items.push({
      id: "data",
      step: 4,
      title: "Soci, certificati e tesseramenti",
      state: "todo",
      detail: "Premi «Esegui verifica» per contare soci, certificati in attesa e quote da incassare.",
    });
  } else if (live.members === 0) {
    items.push({
      id: "data",
      step: 4,
      title: "Soci, certificati e tesseramenti",
      state: "todo",
      detail: "Nessun socio in archivio.",
      hint: "Importa l'anagrafica da Gestione → Importa dati (CSV/XLSX) con lo ZIP di certificati e documenti; prova prima in modalità «Solo analisi».",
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
      hint: live.unpaidMemberships > 0 ? "Registra gli incassi da Gestione → Tesseramenti (bonifico, contanti, POS)." : undefined,
      href: "/gestione/tesseramenti",
    });
  }

  /* ------------------------------- 5. Backup ------------------------------- */

  const lastBackupAt = String(env.lastBackupAt || "");
  const lastBackupSource = String(env.lastBackupSource || "");
  const backupState = backupSetupState(env);
  items.push({
    id: "backup",
    step: 5,
    title: "Backup database e archivio file e prova di ripristino",
    state: backupState.state,
    manual: true,
    detail: lastBackupAt
      ? `Ultimo backup riuscito: ${formatDateTime(lastBackupAt)}${lastBackupSource ? ` (${lastBackupSource})` : ""}${backupState.reason ? `; ${backupState.reason}` : ""}.`
      : `Nessun backup riuscito registrato dal sito; ${backupState.reason}.`,
    hint:
      backupState.state === "ok"
        ? "Scarica periodicamente il backup completo da Impostazioni → Backup e conservane una copia fuori dal provider; la prova di ripristino isolata resta da registrare."
        : "Apri Impostazioni → Backup: attiva la pianificazione giornaliera con il cron (conserva gli ultimi 7 archivi nel bucket privato), verifica che l'ultimo backup pianificato riesca e scarica una copia fuori dal provider.",
    href: "/gestione/impostazioni#backup",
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
        ? `Stai usando un indirizzo di preview (${env.currentHost}): non è il dominio pubblico.`
        : `Dominio: ${env.currentHost}.`,
    hint: !env.currentHost
      ? "Apri la pagina dall'indirizzo pubblico del sito per confermare il dominio."
      : previewHost
        ? "Pubblica il sito e imposta APP_URL con il dominio pubblico; se il club usa un dominio proprio aggiungilo in Supabase → Authentication → Authorized domains."
        : "Verifica che il dominio sia tra gli Authorized domains di Supabase, altrimenti verifica email e recupero password non funzionano.",
  });

  const cronStatus = env.cronFunctionStatus;
  const githubCron = live.githubCron;
  const cronOk = cronStatus === "active" || githubCron === "active";
  items.push({
    id: "cron",
    step: 6,
    title: "Cron (Cloud Scheduler o GitHub Actions)",
    state: cronOk
      ? "ok"
      : !env.appUrl
        ? "todo"
        : cronStatus === "failed" || cronStatus === "error" || cronStatus === "errore"
          ? "warn"
          : "todo",
    detail: cronStatus === "active"
      ? `Scheduler attivo, ${describeCronSchedule(getCronSchedule())}.`
      : githubCron === "active"
        ? "Cron di GitHub Actions: ultimo ciclo riuscito."
        : !env.appUrl
          ? "Imposta APP_URL, poi configura la cron."
          : githubCron
            ? `Cloud Scheduler: ${cronStatus || "non configurato"}; GitHub Actions: ${githubCron}.`
            : cronStatus
              ? `Stato Scheduler: ${cronStatus}.`
              : "Scheduler non ancora configurato.",
    hint: cronOk
      ? undefined
      : "In Impostazioni → Sistema premi «Distribuisci / aggiorna cron», poi «Aggiorna stato Scheduler»; nel frattempo puoi usare «Esegui ciclo ora». Senza Cloud Scheduler (che richiede la fatturazione) c'è la cron gratuita di GitHub Actions: `.github/workflows/cron.yml`, con il secret `CRON_SECRET` e la variable `APP_URL` in GitHub → Settings → Secrets and variables → Actions.",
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
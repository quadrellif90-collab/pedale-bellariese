/**
 * Controlli della messa in esercizio (Fase 0 di docs/ROADMAP.md).
 * Funzioni pure, senza rete né Firebase, così sono testabili con Vitest.
 * I dati dal vivo (collezioni, admin, Telegram) arrivano da `src/lib/setup.ts`.
 */

import { describeCronSchedule, getCronSchedule, firebaseProjectId } from "./deploy-config";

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
  hasSendGridKey: boolean;
  fromEmail: string;
  hasTelegramToken: boolean;
  telegramWebhookSecret: string;
  telegramChannelId: string;
  sendgridWebhookSecret: string;
  cronSecret: string;
  cronFunctionStatus: string;
  currentHost: string;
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
};

export const SETUP_STEPS: Array<{ id: number; title: string; intro: string }> = [
  { id: 1, title: "Chiavi e configurazione", intro: "Le chiavi si impostano nelle variabili d'ambiente dell'hosting, mai nel repository." },
  { id: 2, title: "Primo avvio e primo amministratore", intro: "Inizializzazione Firebase e registrazione con l'email indicata in BOOTSTRAP_ADMIN_EMAIL." },
  { id: 3, title: "Operatori, MFA, Telegram e webhook SendGrid", intro: "Ruoli, verifica in due passaggi e collegamenti in uscita." },
  { id: 4, title: "Dati reali del club", intro: "Soci, certificati, tesseramenti e quote correnti." },
  { id: 5, title: "Backup", intro: "Export completo NDJSON e download dei file; prova di ripristino." },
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
  const suffixes = [".appwrite.site", ".firebaseapp.com", ".web.app", ...(process.env.PREVIEW_HOST_SUFFIXES || "").split(",")]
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

function listNames(names: string[], max = 6): string {
  if (names.length <= max) return names.join(", ");
  return `${names.slice(0, max).join(", ")} e altre ${names.length - max}`;
}

export function buildSetupChecklist(env: SetupEnv, live: SetupLiveData): SetupItem[] {
  const items: SetupItem[] = [];
  const firebase = Boolean(env.projectId);
  const httpsUrl = /^https:\/\//i.test(env.appUrl);
  const appHost = hostOf(env.appUrl);
  const hostMismatch = Boolean(env.currentHost && appHost && env.currentHost !== appHost);
  const previewHost = isPreviewHost(env.currentHost || "");

  /* ------------------------------ 1. Chiavi ------------------------------- */

  items.push({
    id: "firebase",
    step: 1,
    title: "Firebase: Project ID e credenziali",
    state: firebase ? "ok" : "todo",
    detail: firebase ? `Progetto ${env.projectId}` : "Mancano NEXT_PUBLIC_FIREBASE_PROJECT_ID e/o credenziali Admin.",
    hint: firebase
      ? undefined
      : "Crea il progetto su Firebase Console in regione europe-west1 (Francoforte). Abilita Authentication, Firestore, Storage, Functions. Copia le chiavi client e Admin SDK nelle variabili d'ambiente.",
    external: firebase ? undefined : "https://console.firebase.google.com",
  });

  items.push({
    id: "admin-email",
    step: 1,
    title: "Email del primo amministratore",
    state: env.bootstrapAdminEmail ? "ok" : "todo",
    detail: env.bootstrapAdminEmail ? env.bootstrapAdminEmail : "BOOTSTRAP_ADMIN_EMAIL mancante.",
    hint: env.bootstrapAdminEmail
      ? undefined
      : "È l'email con cui ti registri sul sito: dopo la verifica il ruolo Amministratore viene assegnato una sola volta.",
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
      hint: "Firebase e i webhook accettano solo https.",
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

  items.push({
    id: "brevo",
    step: 1,
    title: "Email transazionali (Brevo)",
state: env.hasSendGridKey && env.fromEmail ? "ok" : "warn",
    detail: env.hasSendGridKey && env.fromEmail
      ? `SENDGRID_API_KEY presente · mittente ${env.fromEmail}`
      : env.hasTelegramToken
        ? `TELEGRAM_BOT_TOKEN presente`
        : `Nessun servizio di email configurato`,
    hint: env.hasSendGridKey && env.fromEmail
      ? undefined
      : env.hasTelegramToken
        ? undefined
        : "Senza SendGrid o Telegram il gestionale funziona, ma inviti, ricevute e comunicazioni restano in coda.",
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

  if (!firebase) {
    items.push({
      id: "firestore",
      step: 2,
      title: "Firestore: collezioni e indici",
      state: "todo",
      detail: "Si controllano dopo l'inserimento delle chiavi Firebase.",
      hint: "Le collezioni e gli indici vengono creati automaticamente al primo deploy delle regole (firebase deploy --only firestore:rules,firestore:indexes).",
    });
  } else if (!live.checked) {
    items.push({
      id: "firestore",
      step: 2,
      title: "Firestore: collezioni e indici",
      state: "todo",
      detail: "Premi «Esegui verifica» per controllare collezioni e indici su Firestore.",
      hint: "La verifica legge Firestore dal server: non modifica nulla.",
    });
  } else if (live.error && live.collectionsTotal === 0) {
    items.push({
      id: "firestore",
      step: 2,
      title: "Firestore: collezioni e indici",
      state: "warn",
      detail: `Verifica non riuscita: ${live.error}`,
      hint: "Controlla Project ID e credenziali Admin, poi fai deploy delle regole e indici.",
      href: "/gestione/impostazioni#sistema",
    });
  } else if (live.collectionsMissing.length) {
    items.push({
      id: "firestore",
      step: 2,
      title: "Firestore: collezioni e indici",
      state: "warn",
      detail: `Nessun documento in ${live.collectionsMissing.length} collezioni su ${live.collectionsTotal}: ${listNames(live.collectionsMissing)}.`,
      hint: "Fai deploy delle regole e indici: firebase deploy --only firestore:rules,firestore:indexes",
      href: "/gestione/impostazioni#sistema",
    });
  } else {
    items.push({
      id: "firestore",
      step: 2,
      title: "Firestore: collezioni e indici",
      state: "ok",
      detail: `Tutte le ${live.collectionsTotal} collezioni sono presenti.`,
    });
  }

  items.push({
    id: "storage",
    step: 2,
    title: "Firebase Storage",
    state: firebase ? "ok" : "todo",
    detail: firebase ? "Bucket Storage configurato." : "Bucket Storage non configurato.",
    hint: firebase ? undefined : "Il bucket viene creato automaticamente al primo deploy delle regole Storage.",
  });

  if (!firebase) {
    items.push({
      id: "first-admin",
      step: 2,
      title: "Primo amministratore",
      state: "todo",
      detail: "Si registra dopo il primo avvio con Firebase configurato.",
      hint: "Vai su /registrati con l'email di BOOTSTRAP_ADMIN_EMAIL, verifica l'email e accedi.",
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
      detail: "Amministratore registrato ma con email non verificata: senza verifica non si attiva la MFA.",
      hint: "Apri il link di verifica ricevuto via email, oppure reinvialo da Gestione → Sicurezza MFA.",
      href: "/gestione/sicurezza",
    });
  }

  items.push({
    id: "secrets",
    step: 2,
    title: "Segreti interni (CRON_SECRET, webhook)",
    state: env.cronSecret && env.sendgridWebhookSecret && env.telegramWebhookSecret ? "ok" : firebase ? "todo" : "todo",
    detail:
      env.cronSecret && env.sendgridWebhookSecret && env.telegramWebhookSecret
        ? "Segreti cron, webhook SendGrid e webhook Telegram presenti."
        : "Segreti interni mancanti: vanno impostati nelle variabili d'ambiente.",
    hint: "Imposta CRON_SECRET, SENDGRID_WEBHOOK_SECRET, TELEGRAM_WEBHOOK_SECRET nelle variabili d'ambiente.",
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
    hint: "Crea gli account operatori da Gestione → Utenti e ruoli; ogni operatore attiva la MFA TOTP da Gestione → Sicurezza MFA con email verificata.",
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
    title: "Webhook SendGrid",
    state: env.appUrl && env.sendgridWebhookSecret ? "ok" : firebase ? "todo" : "todo",
    detail:
      env.appUrl && env.sendgridWebhookSecret
        ? "URL pronto: va copiato in SendGrid → Assettings → Webhook."
        : "URL non disponibile: servono APP_URL e SENDGRID_WEBHOOK_SECRET.",
    hint: "Incolla l'URL mostrato in Impostazioni → Sistema nella sezione Webhook di SendGrid: aggiorna disiscrizioni, rimbalzi e consegne.",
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

  items.push({
    id: "backup",
    step: 5,
    title: "Backup Firestore e Storage e prova di ripristino",
    state: "warn",
    manual: true,
    detail: "Non controllabile dal server: da confermare a mano.",
    hint: "Firebase: usa gcloud firestore export o scheduled backups. Verifica l'ultimo backup e prova un ripristino su un progetto di prova prima di caricare dati reali.",
    external: "https://console.firebase.google.com",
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
        ? "Pubblica il sito e imposta APP_URL con il dominio pubblico; se il club usa un dominio proprio aggiungilo in Firebase → Authentication → Authorized domains."
        : "Verifica che il dominio sia tra gli Authorized domains di Firebase, altrimenti verifica email e recupero password non funzionano.",
  });

  const cronStatus = env.cronFunctionStatus;
  items.push({
    id: "cron",
    step: 6,
    title: "Cloud Scheduler (cron)",
    state: cronStatus === "active" ? "ok" : !env.appUrl ? "todo" : cronStatus === "failed" || cronStatus === "error" ? "warn" : "todo",
    detail: !env.appUrl
      ? "Imposta APP_URL, poi configura Cloud Scheduler."
      : cronStatus === "active"
        ? `Scheduler attivo, ${describeCronSchedule(getCronSchedule())}.`
        : cronStatus
          ? `Stato Scheduler: ${cronStatus}.`
          : "Scheduler non ancora configurato.",
    hint:
      cronStatus === "active"
        ? undefined
        : "In Impostazioni → Sistema premi «Configura Scheduler», poi verifica stato; nel frattempo puoi usare «Esegui ciclo ora».",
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
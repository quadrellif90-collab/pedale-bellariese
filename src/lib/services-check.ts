/**
 * Controlli di allineamento con i servizi collegati (Fase 1).
 * Funzioni pure, senza rete né Firebase: testabili con Vitest.
 * I dati reali (Cloud Scheduler, webhook Telegram, webhook email) arrivano da `src/lib/services-sync.ts`.
 */

import { describeCronSchedule, getCronSchedule } from "./deploy-config";

export type ServiceState = "allineato" | "da_allineare" | "non_configurato" | "errore";

export type ServiceItem = {
  id: "firebase" | "cron" | "telegram" | "brevo" | "push";
  title: string;
  state: ServiceState;
  detail: string;
  hint?: string;
};

export type ServiceReportInput = {
  appUrl: string;
  firebase: boolean;
  cron: {
    secret: boolean;
    status: string;
    deployHash: boolean;
    /** Ultimo ciclo eseguito da un cron esterno (per esempio GitHub Actions). */
    externalCronFresh?: boolean;
  };
  telegram: {
    token: boolean;
    webhookUrl: string;
    pending: number;
    lastError: string;
  };
  brevo: {
    key: boolean;
    sender: boolean;
    webhook: {
      found: boolean;
      url: string;
      tokenMatches: boolean;
      missingEvents: string[];
      error: string;
    };
  };
  push: {
    keys: boolean;
  };
};

export const SERVICE_STATE_LABEL: Record<ServiceState, string> = {
  allineato: "Allineato",
  da_allineare: "Da allineare",
  non_configurato: "Non configurato",
  errore: "Errore",
};

export function isServiceAligned(item: ServiceItem): boolean {
  return item.state === "allineato" || item.state === "non_configurato";
}

export function buildServiceReport(input: ServiceReportInput): ServiceItem[] {
  const items: ServiceItem[] = [];
  const expectedTelegram = `${input.appUrl.replace(/\/+$/, "")}/api/telegram/webhook`;

  items.push({
    id: "firebase",
    title: "Firebase: Auth, Firestore, Functions",
    state: input.firebase ? "allineato" : "non_configurato",
    detail: input.firebase
      ? "Configurazione Firebase presente: Auth, Firestore e Functions attivi; i file restano sull'archivio S3."
      : "Mancano variabili Firebase (NEXT_PUBLIC_FIREBASE_* e FIREBASE_ADMIN_*).",
    hint: input.firebase ? undefined : "Inserisci le variabili Firebase nelle variabili d'ambiente, poi riavvia l'app.",
  });

  const cronStatus = String(input.cron.status || "");
  const externalCronFresh = Boolean(input.cron.externalCronFresh);
  if (!input.appUrl) {
    items.push({
      id: "cron",
      title: "Cloud Scheduler (cron)",
      state: "da_allineare",
      detail: "APP_URL mancante: la Function non può chiamare /api/cron/run.",
      hint: "Imposta APP_URL, poi premi «Allinea tutti i servizi».",
    });
  } else if (!input.cron.secret) {
    items.push({
      id: "cron",
      title: "Cloud Scheduler (cron)",
      state: "da_allineare",
      detail: "Segreto cron mancante in settings/system.",
      hint: "Premi «Allinea tutti i servizi»: il segreto viene generato e la Function ridistribuita.",
    });
  } else if (cronStatus === "active") {
    if (!input.cron.deployHash) {
      items.push({
        id: "cron",
        title: "Cloud Scheduler (cron)",
        state: "da_allineare",
        detail: "Function attiva ma il segreto potrebbe non essere quello attuale.",
        hint: "Premi «Allinea tutti i servizi» per forzare l'aggiornamento delle variabili e del codice.",
      });
    } else {
      items.push({
        id: "cron",
        title: "Cloud Scheduler (cron)",
        state: "allineato",
        detail: `Function attiva, variabili APP_URL e CRON_SECRET allineate, ${describeCronSchedule(getCronSchedule())}.`,
      });
    }
  } else if (externalCronFresh) {
    items.push({
      id: "cron",
      title: "Cloud Scheduler (cron)",
      state: "allineato",
      detail:
        cronStatus === "errore"
          ? "Cloud Scheduler non attivo (API non abilitata o piano senza fatturazione): l'ultimo ciclo è stato eseguito dal cron esterno (GitHub Actions)."
          : "Cloud Scheduler non configurato: l'ultimo ciclo è stato eseguito dal cron esterno (GitHub Actions).",
      hint: "Se vuoi anche Cloud Scheduler, abilita l'API e la fatturazione Google Cloud; il cron gratuito di GitHub Actions resta attivo.",
    });
  } else if (!cronStatus || cronStatus === "non_distribuita" || cronStatus === "errore") {
    items.push({
      id: "cron",
      title: "Cloud Scheduler (cron)",
      state: "da_allineare",
      detail: cronStatus === "errore" ? "Ultima distribuzione in errore." : "Function non ancora distribuita.",
      hint: "Premi «Allinea tutti i servizi» e attendi un minuto; poi «Aggiorna stato Scheduler».",
    });
  } else {
    items.push({
      id: "cron",
      title: "Cloud Scheduler (cron)",
      state: "da_allineare",
      detail: `Stato Function: ${cronStatus}.`,
      hint: "La distribuzione è in corso: riprova la verifica fra un minuto.",
    });
  }

  if (!input.telegram.token) {
    items.push({
      id: "telegram",
      title: "Webhook Telegram",
      state: "non_configurato",
      detail: "TELEGRAM_BOT_TOKEN non impostato: il canale Telegram è facoltativo.",
      hint: "Se il club usa Telegram, crea il bot con @BotFather e inserisci il token.",
    });
  } else if (input.telegram.lastError) {
    items.push({
      id: "telegram",
      title: "Webhook Telegram",
      state: "errore",
      detail: `Telegram segnala: ${input.telegram.lastError}`,
      hint: "Controlla che il token sia valido e che l'URL risponda; poi «Allinea tutti i servizi».",
    });
  } else if (!input.telegram.webhookUrl) {
    items.push({
      id: "telegram",
      title: "Webhook Telegram",
      state: "da_allineare",
      detail: "Nessun webhook registrato sul bot.",
      hint: "Premi «Allinea tutti i servizi»: il webhook viene impostato con il segreto attuale.",
    });
  } else if (input.telegram.webhookUrl !== expectedTelegram) {
    items.push({
      id: "telegram",
      title: "Webhook Telegram",
      state: "da_allineare",
      detail: `Il bot punta a ${input.telegram.webhookUrl} invece di ${expectedTelegram}.`,
      hint: "Premi «Allinea tutti i servizi» per riallineare l'URL del webhook.",
    });
  } else {
    items.push({
      id: "telegram",
      title: "Webhook Telegram",
      state: "allineato",
      detail:
        input.telegram.pending > 0
          ? `Webhook corretto; aggiornamenti in attesa: ${input.telegram.pending}.`
          : "Webhook corretto e nessun aggiornamento in attesa.",
    });
  }

  if (!input.brevo.key) {
    items.push({
      id: "brevo",
      title: "Webhook email",
      state: "non_configurato",
      detail: "Nessuna chiave email (SENDGRID_API_KEY o BREVO_API_KEY): le email restano in coda.",
      hint: "Inserisci la chiave API del servizio email nelle variabili d'ambiente dell'hosting.",
    });
  } else if (input.brevo.webhook.error) {
    items.push({
      id: "brevo",
      title: "Webhook email",
      state: "errore",
      detail: `Verifica non riuscita: ${input.brevo.webhook.error}`,
      hint: "Controlla che la chiave API abbia accesso ai webhook, poi riprova.",
    });
  } else if (!input.appUrl) {
    items.push({
      id: "brevo",
      title: "Webhook email",
      state: "da_allineare",
      detail: "APP_URL mancante: non si può costruire l'URL del webhook.",
      hint: "Imposta APP_URL, poi premi «Allinea tutti i servizi».",
    });
  } else if (!input.brevo.webhook.found) {
    items.push({
      id: "brevo",
      title: "Webhook email",
      state: "da_allineare",
      detail: "Nessun webhook di questo sito registrato nel servizio email.",
      hint: "Premi «Allinea tutti i servizi»: il webhook viene creato via API.",
    });
  } else if (!input.brevo.webhook.tokenMatches) {
    items.push({
      id: "brevo",
      title: "Webhook email",
      state: "da_allineare",
      detail: "Nel servizio email c'è un webhook con un token diverso da quello attuale.",
      hint: "Premi «Allinea tutti i servizi» per aggiornare l'URL via API.",
    });
  } else if (input.brevo.webhook.missingEvents.length) {
    items.push({
      id: "brevo",
      title: "Webhook email",
      state: "da_allineare",
      detail: `Eventi non sottoscritti: ${input.brevo.webhook.missingEvents.join(", ")}.`,
      hint: "Premi «Allinea tutti i servizi» per aggiungerli senza rimuovere quelli esistenti.",
    });
  } else {
    items.push({
      id: "brevo",
      title: "Webhook email",
      state: "allineato",
      detail: input.brevo.sender
        ? "Webhook corretto con gli eventi di rimbalzo e disiscrizione gestiti."
        : "Webhook corretto; manca il mittente in Impostazioni → Email.",
    });
  }

  items.push({
    id: "push",
    title: "Chiavi push VAPID",
    state: input.push.keys ? "allineato" : "da_allineare",
    detail: input.push.keys
      ? "Chiavi VAPID presenti: le sottoscrizioni push dei soci sono valide."
      : "Chiavi VAPID mancanti in settings/system.",
    hint: input.push.keys ? undefined : "Premi «Allinea tutti i servizi»: il bootstrap genera le chiavi se mancano.",
  });

  return items;
}

export function servicesSummary(items: ServiceItem[]): {
  allineati: number;
  daAllineare: number;
  nonConfigurati: number;
  errori: number;
  done: boolean;
  total: number;
} {
  const allineati = items.filter((i) => i.state === "allineato").length;
  const daAllineare = items.filter((i) => i.state === "da_allineare").length;
  const nonConfigurati = items.filter((i) => i.state === "non_configurato").length;
  const errori = items.filter((i) => i.state === "errore").length;
  return {
    allineati,
    daAllineare,
    nonConfigurati,
    errori,
    done: daAllineare === 0 && errori === 0,
    total: items.length,
  };
}
/**
 * Controlli di allineamento con i servizi collegati (Fase 1).
 * Funzioni pure, senza rete né Supabase: testabili con Vitest.
 * I dati reali (cron GitHub Actions, webhook Telegram, webhook Brevo) arrivano da `src/lib/services-sync.ts`.
 */

import { describeCronSchedule, getCronSchedule } from "./deploy-config";

export type ServiceState = "allineato" | "da_allineare" | "non_configurato" | "errore";

export type ServiceItem = {
  id: "supabase" | "cron" | "telegram" | "brevo" | "push";
  title: string;
  state: ServiceState;
  detail: string;
  hint?: string;
};

export type ServiceReportInput = {
  appUrl: string;
  supabase: boolean;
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
    id: "supabase",
    title: "Supabase: Auth, database, Functions",
    state: input.supabase ? "allineato" : "non_configurato",
    detail: input.supabase
      ? "Configurazione Supabase presente: Auth, database e Functions attivi; i file restano sull'archivio S3."
      : "Mancano variabili Supabase (SUPABASE_URL e SUPABASE_SECRET_KEY).",
    hint: input.supabase ? undefined : "Inserisci le variabili Supabase nelle variabili d'ambiente, poi riavvia l'app.",
  });

  const cronStatus = String(input.cron.status || "");
  const externalCronFresh = Boolean(input.cron.externalCronFresh);
  if (!input.appUrl) {
    items.push({
      id: "cron",
      title: "Cron GitHub Actions",
      state: "da_allineare",
      detail: "APP_URL mancante: GitHub Actions non può chiamare /api/cron/run.",
      hint: "Imposta APP_URL, poi premi «Allinea tutti i servizi».",
    });
  } else if (!input.cron.secret) {
    items.push({
      id: "cron",
      title: "Cron GitHub Actions",
      state: "da_allineare",
      detail: "Segreto cron mancante in settings/system.",
      hint: "Premi «Allinea tutti i servizi» per generare il segreto; poi allinea CRON_SECRET nelle GitHub Actions secrets.",
    });
  } else if (cronStatus === "active") {
    if (!input.cron.deployHash) {
      items.push({
        id: "cron",
        title: "Cron GitHub Actions",
        state: "da_allineare",
        detail: "Ultimo ciclo recente, ma allineamento del secret GitHub non verificabile dal gestionale.",
        hint: "Verifica CRON_SECRET e APP_URL nelle impostazioni GitHub Actions.",
      });
    } else {
      items.push({
        id: "cron",
        title: "Cron GitHub Actions",
        state: "allineato",
        detail: `Ultimo ciclo GitHub Actions riuscito e recente, ${describeCronSchedule(getCronSchedule())}.`,
      });
    }
  } else if (externalCronFresh) {
    items.push({
      id: "cron",
      title: "Cron GitHub Actions",
      state: "allineato",
      detail: "Ultimo ciclo eseguito da GitHub Actions e recente.",
      hint: undefined,
    });
  } else if (!cronStatus || cronStatus === "never" || cronStatus === "stale" || cronStatus === "non_distribuita" || cronStatus === "errore") {
    items.push({
      id: "cron",
      title: "Cron GitHub Actions",
      state: "da_allineare",
      detail: cronStatus === "stale" ? "Nessun ciclo GitHub Actions recente registrato." : "Nessun ciclo GitHub Actions registrato.",
      hint: "Controlla workflow cron.yml, secret CRON_SECRET e variable APP_URL in GitHub Actions.",
    });
  } else {
    items.push({
      id: "cron",
      title: "Cron GitHub Actions",
      state: "da_allineare",
      detail: `Stato cron: ${cronStatus}.`,
      hint: "Verifica l’ultima esecuzione del workflow cron.yml su GitHub.",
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
      detail: "Nessuna chiave Brevo (BREVO_API_KEY): le email restano in coda.",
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
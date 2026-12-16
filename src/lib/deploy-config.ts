/**
 * Configurazione di distribuzione: tutto ciÃ² che cambia quando il progetto viene
 * spostato su un altro hosting, un altro progetto Appwrite o un'istanza self-hosted.
 *
 * Regola: qui niente import server-only, cosÃ¬ le funzioni restano pure e testabili.
 * Le variabili d'ambiente sono lette a ogni chiamata (non al caricamento del modulo),
 * quindi si possono cambiare senza ricompilare quando l'hosting lo consente.
 */

/** Schedule del cron quando `CRON_SCHEDULE` non Ã¨ impostato (piano Appwrite Free: minimo 60 minuti). */
export const DEFAULT_CRON_SCHEDULE = "0 * * * *";

export function getCronSchedule(): string {
  const raw = (process.env.CRON_SCHEDULE || "").trim();
  return raw || DEFAULT_CRON_SCHEDULE;
}

/**
 * Descrizione leggibile di uno schedule cron a 5 campi.
 * Riconosce i casi usati dal progetto e, per il resto, mostra lo schedule cosÃ¬ com'Ã¨.
 */
export function describeCronSchedule(schedule: string): string {
  const parts = String(schedule || "").trim().split(/\s+/);
  if (parts.length !== 5) return `secondo lo schedule \u00ab${String(schedule || "").trim() || DEFAULT_CRON_SCHEDULE}\u00bb`;
  const [minute, hour, dayOfMonth, month, dayOfWeek] = parts;

  if (minute === "*" && hour === "*") return "ogni minuto";
  if (/^\*\/\d+$/.test(minute) && hour === "*") {
    return `ogni ${minute.slice(2)} minuti`;
  }
  if (minute === "0" && /^\*\/\d+$/.test(hour)) {
    const every = Number(hour.slice(2));
    return every === 1 ? "ogni ora" : `ogni ${every} ore`;
  }
  if (minute === "0" && hour === "*" && dayOfMonth === "*" && month === "*" && dayOfWeek === "*") return "ogni ora";
  if (/^\d{1,2}$/.test(minute) && /^\d{1,2}$/.test(hour) && dayOfMonth === "*" && month === "*" && dayOfWeek === "*") {
    const hh = String(Number(hour)).padStart(2, "0");
    const mm = String(Number(minute)).padStart(2, "0");
    return `ogni giorno alle ${hh}:${mm}`;
  }
  return `secondo lo schedule Â«${schedule.trim()}Â»`;
}

/** Minuti fra due esecuzioni, quando lo schedule Ã¨ nel formato semplice `*â€‹/N` o ogni ora. */
export function cronIntervalMinutes(schedule = DEFAULT_CRON_SCHEDULE): number | null {
  const parts = String(schedule || "").trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const [minute, hour] = parts;
  if (/^\*\/\d+$/.test(minute) && hour === "*") return Number(minute.slice(2)) || null;
  if (minute === "0" && hour === "*") return 60;
  if (minute === "0" && /^\*\/\d+$/.test(hour)) return Number(hour.slice(2)) * 60;
  return null;
}

/** URL pubblico del sito, senza barra finale. Vuoto se non configurato. */
export function appUrl(): string {
  return (process.env.APP_URL || "").replace(/\/+$/, "");
}

/** Nome dell'ambiente di distribuzione (es. `appwrite-sites`, `vps`, `locale`). Solo informativo. */
export function deployTarget(): string {
  return (process.env.DEPLOY_TARGET || "appwrite-sites").trim();
}

/** ModalitÃ  del bucket dei file: `unico` sul piano Free, `separati` su piani superiori o self-hosted. */
export function bucketMode(): "unico" | "separati" {
  const docs = (process.env.APPWRITE_BUCKET_DOCUMENTS || "").trim();
  const media = (process.env.APPWRITE_BUCKET_MEDIA || "").trim();
  return docs && media && docs !== media ? "separati" : "unico";
}


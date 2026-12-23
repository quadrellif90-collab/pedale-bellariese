/**
 * Configurazione di distribuzione: tutto ciò che cambia quando il progetto viene
 * spostato su un altro hosting o progetto Firebase.
 *
 * Regola: qui niente import server-only, così le funzioni restano pure e testabili.
 * Le variabili d'ambiente sono lette a ogni chiamata (non al caricamento del modulo),
 * quindi si possono cambiare senza ricompilare quando l'hosting lo consente.
 */

import { DEFAULT_APP_URL, GITHUB_DEFAULT_REPOSITORY } from "./project-defaults";

/** Repository GitHub (owner/repo) per lo stato della cron di GitHub Actions. */
export function githubRepository(): string {
  return (process.env.GITHUB_REPOSITORY || GITHUB_DEFAULT_REPOSITORY).trim();
}

/** Schedule del cron per Cloud Scheduler. Default ogni ora (minimo del piano Free). */
export const DEFAULT_CRON_SCHEDULE = "0 * * * *";

export function getCronSchedule(): string {
  const raw = (process.env.CRON_SCHEDULE || "").trim();
  return raw || DEFAULT_CRON_SCHEDULE;
}

/**
 * Descrizione leggibile di uno schedule cron a 5 campi.
 * Riconosce i casi usati dal progetto e, per il resto, mostra lo schedule così com'è.
 */
export function describeCronSchedule(schedule: string): string {
  const parts = String(schedule || "").trim().split(/\s+/);
  if (parts.length !== 5) return `secondo lo schedule «${String(schedule || "").trim() || DEFAULT_CRON_SCHEDULE}»`;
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
  return `secondo lo schedule «${schedule.trim()}»`;
}

// Minuti tra due esecuzioni per schedule
export function cronIntervalMinutes(schedule = DEFAULT_CRON_SCHEDULE): number | null {
  const parts = String(schedule || "").trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const [minute, hour] = parts;
  if (/^\*\/\d+$/.test(minute) && hour === "*") return Number(minute.slice(2)) || null;
  if (minute === "0" && hour === "*") return 60;
  if (minute === "0" && /^\*\/\d+$/.test(hour)) return Number(hour.slice(2)) * 60;
  return null;
}

/** URL pubblico del sito, senza barra finale. Vuoto se `APP_URL` non è impostato:
 *  chi lavora dentro una richiesta usa `getBaseUrl()` (host reale) come ripiego. */
export function appUrl(): string {
  return (process.env.APP_URL || DEFAULT_APP_URL).trim().replace(/\/+$/, "");
}

/** Nome dell'ambiente di distribuzione (es. `firebase`, `vps`, `locale`). Solo informativo. */
export function deployTarget(): string {
  return (process.env.DEPLOY_TARGET || "firebase").trim();
}

/** ID progetto Firebase. */
export function firebaseProjectId(): string {
  const direct = (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.FIREBASE_ADMIN_PROJECT_ID || "").trim();
  if (direct) return direct;
  // Se nella variabile della chiave è stato incollato l'intero JSON del service account,
  // l'ID progetto si legge da lì.
  const raw = (process.env.FIREBASE_ADMIN_PRIVATE_KEY || "").trim();
  if (raw.startsWith("{")) {
    try {
      return String(JSON.parse(raw).project_id || "").trim();
    } catch {
      return "";
    }
  }
  return "";
}

/** Region Firebase (default europe-west1 per GDPR). */
export function firebaseRegion(): string {
  return (process.env.FIREBASE_REGION || "europe-west1").trim();
}
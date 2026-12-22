import "server-only";
import { createHash } from "node:crypto";
import { firebaseProjectId, firebaseRegion, appUrl, getCronSchedule, describeCronSchedule } from "@/lib/deploy-config";
import { getSetting, setSetting } from "./firestore";
import { adminCredentials } from "./admin";
import { googleRequest } from "./google-auth";
import { getErrorMessage, truncate } from "@/lib/utils";

/**
 * Gestione del job Cloud Scheduler che chiama `POST {APP_URL}/api/cron/run`
 * con l'header `x-cron-secret` (valore in `settings/system.cron_secret`).
 * Usa direttamente l'API Cloud Scheduler con le credenziali Admin SDK:
 * niente Firebase Functions da distribuire.
 */

const SCHEDULER_API = "https://cloudscheduler.googleapis.com/v1";
const JOB_ID = "pedale-cron";

/** Percorso relativo alla radice dell'API (schedulerRequest aggiunge il prefisso). */
function jobPath(projectId: string, region: string): string {
  return `/projects/${projectId}/locations/${region}/jobs/${JOB_ID}`;
}

async function schedulerRequest(
  path: string,
  init: { method: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown },
): Promise<{ status: number; data: any }> {
  return googleRequest(SCHEDULER_API, path, init);
}

async function cronSecret(): Promise<string> {
  const system = await getSetting<any>("system", {});
  const secret = String(system?.cron_secret || "") || process.env.CRON_SECRET || "";
  if (!secret) {
    throw new Error("Segreto cron mancante: apre Impostazioni → Sistema e genera i segreti interni (o imposta CRON_SECRET).");
  }
  return secret;
}

function jobBody(name: string, url: string, secret: string, schedule: string) {
  return {
    name,
    schedule,
    timeZone: "Europe/Rome",
    description: "Pedale Bellariese - ciclo del gestionale (coda, promemoria, campagne)",
    retryConfig: { retryCount: 2, maxRetryDuration: "300s", minBackoffDuration: "30s" },
    httpTarget: {
      uri: `${url.replace(/\/+$/, "")}/api/cron/run`,
      httpMethod: "POST",
      headers: { "x-cron-secret": secret, "content-type": "application/json" },
    },
  };
}

async function markDeployed(desiredHash: string): Promise<void> {
  const system = await getSetting<any>("system", {});
  system.cron_deploy_hash = desiredHash;
  system.cron_function_status = "active";
  system.tick_function_status = "active";
  system.cron_function_checked_at = new Date().toISOString();
  await setSetting("system", system);
}

/** Crea o aggiorna il job Cloud Scheduler verso /api/cron/run. */
export async function deployCronSchedule(opts: { force?: boolean; baseUrl?: string } = {}): Promise<{ ok: boolean; message: string }> {
  const projectId = firebaseProjectId();
  const url = (opts.baseUrl || appUrl()).replace(/\/+$/, "");
  if (!projectId) return { ok: false, message: "FIREBASE_ADMIN_PROJECT_ID mancante: non posso configurare Cloud Scheduler." };
  if (!url) return { ok: false, message: "APP_URL mancante: non posso configurare Cloud Scheduler." };
  const schedule = getCronSchedule();
  let secret = "";
  try {
    secret = await cronSecret();
  } catch (error) {
    return { ok: false, message: getErrorMessage(error) };
  }
  const region = firebaseRegion();
  const path = jobPath(projectId, region);
  try {
    const current = await schedulerRequest(path, { method: "GET" });
    const desiredHash = createHash("sha256").update(`${schedule}|${url}|${secret}`).digest("hex").slice(0, 32);
    const system = await getSetting<any>("system", {});
    const unchanged =
      !opts.force &&
      current.status === 200 &&
      current.data?.state === "ENABLED" &&
      String(system?.cron_deploy_hash || "") === desiredHash;
    if (unchanged) {
      await markDeployed(desiredHash);
      return { ok: true, message: `Cloud Scheduler già allineato, ${describeCronSchedule(schedule)}.` };
    }
    if (current.status === 200) {
      // Il target (URL, segreto) e lo schedule cambiano insieme: ricrea il job.
      await schedulerRequest(path, { method: "DELETE" });
    }
    const created = await schedulerRequest(`/projects/${projectId}/locations/${region}/jobs`, {
      method: "POST",
      body: jobBody(path.replace(/^\//, ""), url, secret, schedule),
    });
    if (created.status !== 200 && created.status !== 201) {
      return {
        ok: false,
        message: `Creazione job Cloud Scheduler (${created.status}): ${truncate(created.data?.error?.message || "errore sconosciuto", 200)}`,
      };
    }
    await markDeployed(desiredHash);
    return { ok: true, message: `Cloud Scheduler configurato: ${describeCronSchedule(schedule)} verso /api/cron/run.` };
  } catch (error) {
    return { ok: false, message: `Errore Cloud Scheduler: ${getErrorMessage(error)}` };
  }
}

/** Stato del job Cloud Scheduler: active, paused, deploy_in_corso, non_distribuita, errore. */
export async function getCronScheduleStatus(): Promise<string> {
  const projectId = firebaseProjectId();
  const { clientEmail, privateKey } = adminCredentials();
  if (!projectId || !clientEmail || !privateKey) return "";
  try {
    const { status, data } = await schedulerRequest(jobPath(projectId, firebaseRegion()), { method: "GET" });
    if (status === 404) return "non_distribuita";
    if (status !== 200) return "errore";
    const state = String(data?.state || "");
    if (state === "ENABLED") return "active";
    if (state === "PAUSED" || state === "DISABLED") return "paused";
    if (state === "UPDATE_IN_PROGRESS") return "deploy_in_corso";
    return "errore";
  } catch {
    return "errore";
  }
}

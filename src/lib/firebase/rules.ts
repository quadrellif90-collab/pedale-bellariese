import "server-only";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { firebaseProjectId } from "@/lib/deploy-config";
import { getSetting, setSetting } from "./firestore";
import { googleRequest } from "./google-auth";
import { getErrorMessage, truncate } from "@/lib/utils";
import { compareIndexes, indexSignature, parseWantedIndexes, type ActiveIndex } from "@/lib/indexes-check";

/**
 * Deploy delle regole di sicurezza e degli indici direttamente dall'app, con le
 * credenziali del service account Admin SDK: niente GitHub Actions né Firebase CLI.
 *
 * - Regole Firestore: release `cloud.firestore`.
 * - Indici: creati quelli mancanti da `firestore.indexes.json` (i presenti vengono saltati).
 *
 * Serve il permesso `firebaserules.*` sul service account: se manca, l'API risponde 403
 * e il messaggio spiega quale ruolo assegnare in Google Cloud → IAM.
 */

const RULES_API = "https://firebaserules.googleapis.com/v1";
const FIRESTORE_API = "https://firestore.googleapis.com/v1";
const FIRESTORE_RELEASE = "cloud.firestore";

const RULE_FILES = {
  firestore: "firestore.rules",
  indexes: "firestore.indexes.json",
} as const;

export type RulesDeployReport = {
  ok: boolean;
  message: string;
  steps: string[];
};

export type RulesReleaseState = {
  /** Release presente sul progetto. */
  deployed: boolean;
  /** Contenuto identico al file del repository (null se non verificabile). */
  aligned: boolean | null;
  /** Regole attive più recenti conosciute (ISO) o stringa vuota. */
  updatedAt: string;
};

export type IndexesStatus = {
  /** Indici composti elencati in firestore.indexes.json. */
  expected: number;
  /** Indici composti presenti e pronti (READY). */
  ready: number;
  /** Indici composti non pronti (mancanti o in costruzione). */
  pending: string[];
  /** Errore di lettura (credenziali, permessi) o stringa vuota. */
  error: string;
};

export type RulesStatus = {
  firestore: RulesReleaseState;
  /** Stato degli indici composti sul progetto. */
  indexes: IndexesStatus;
  /** Errore di lettura (credenziali, permessi) o stringa vuota. */
  error: string;
};

function shortName(resourceName: string): string {
  return String(resourceName || "").split("/").pop() || "";
}

function hashOf(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

/** I file delle regole stanno nella radice dell'app (o in RULES_DIR nell'immagine). */
async function readRuleFile(name: string): Promise<string> {
  const dir = (process.env.RULES_DIR || process.cwd()).replace(/\/+$/, "");
  return readFile(`${dir}/${name}`, "utf8");
}

async function readLocalFiles(): Promise<{ firestore: string; indexes: string } | null> {
  try {
    return {
      firestore: await readRuleFile(RULE_FILES.firestore),
      indexes: await readRuleFile(RULE_FILES.indexes),
    };
  } catch {
    return null;
  }
}

function describeHttp(status: number, data: any): string {
  const detail = truncate(String(data?.error?.message || ""), 200);
  if (status === 401) return "credenziali del service account non valide (401).";
  if (status === 403) {
    return `il service account non ha il permesso sulle regole (403)${detail ? `: ${detail}` : ""}. Assegna al service account il ruolo «Firebase Rules Admin» (roles/firebaserules.admin) per le regole e «Cloud Datastore Index Admin» (roles/datastore.indexAdmin) per gli indici, oppure il ruolo più ampio «Firebase Admin», in Google Cloud → IAM, e riprova.`;
  }
  if (status === 404) return `risorsa non trovata (404)${detail ? `: ${detail}` : ""}.`;
  return `${status}${detail ? `: ${detail}` : ""}`;
}

async function createRuleset(projectId: string, fileName: string, content: string): Promise<string> {
  const { status, data } = await googleRequest(RULES_API, `/projects/${projectId}/rulesets`, {
    method: "POST",
    body: { source: { files: [{ name: fileName, content }] } },
  });
  if (status !== 200) throw new Error(describeHttp(status, data));
  const name = String(data?.name || "");
  if (!name) throw new Error("l'API non ha restituito il ruleset creato.");
  return name;
}

/**
 * Aggancia un ruleset alla release indicata. L'API non ha una "create release"
 * documentata per tutti i casi: si prova l'aggiornamento (PATCH) e, se la release
 * non esiste, la creazione (POST); in caso di conflitto si torna all'aggiornamento.
 */
async function releaseRuleset(projectId: string, releaseName: string, rulesetName: string): Promise<void> {
  const fullName = `projects/${projectId}/releases/${releaseName}`;
  const path = `/projects/${projectId}/releases/${encodeURIComponent(releaseName)}`;
  const update = () =>
    googleRequest(RULES_API, path, {
      method: "PATCH",
      body: { release: { name: fullName, rulesetName } },
    });

  const first = await update();
  if (first.status === 200) return;
  if (![400, 404, 405].includes(first.status)) throw new Error(describeHttp(first.status, first.data));

  const created = await googleRequest(RULES_API, `/projects/${projectId}/releases`, {
    method: "POST",
    body: { name: fullName, rulesetName },
  });
  if (created.status === 200) return;
  if (created.status === 409) {
    const retry = await update();
    if (retry.status === 200) return;
    throw new Error(describeHttp(retry.status, retry.data));
  }
  throw new Error(describeHttp(created.status, created.data));
}

async function deployIndexes(
  projectId: string,
  raw: string,
): Promise<{ created: number; existing: number; singles: number; failures: string[] }> {
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { created: 0, existing: 0, singles: 0, failures: ["firestore.indexes.json non è un JSON valido."] };
  }
  const indexes: any[] = Array.isArray(parsed?.indexes) ? parsed.indexes : [];
  let created = 0;
  let existing = 0;
  let singles = 0;
  const failures: string[] = [];
  for (const index of indexes) {
    const collectionGroup = String(index?.collectionGroup || "");
    if (!collectionGroup) continue;
    const fields = Array.isArray(index?.fields) ? index.fields : [];
    // L'endpoint degli indici composti vuole almeno due campi: i campi singoli sono
    // indici automatici di Firestore (per cambiarli servono i `fieldOverrides`).
    if (fields.length < 2) {
      singles += 1;
      continue;
    }
    const body = {
      queryScope: String(index?.queryScope || "COLLECTION"),
      fields,
      ...(index?.apiScope ? { apiScope: index.apiScope } : {}),
    };
    const { status, data } = await googleRequest(
      FIRESTORE_API,
      `/projects/${projectId}/databases/(default)/collectionGroups/${encodeURIComponent(collectionGroup)}/indexes`,
      { method: "POST", body },
    );
    if (status === 200) created += 1;
    else if (status === 409) existing += 1;
    else failures.push(`${collectionGroup}: ${describeHttp(status, data)}`);
  }
  return { created, existing, singles, failures };
}

/** Distribuisce regole Firestore e indici mancanti. */
export async function deploySecurityRules(): Promise<RulesDeployReport> {
  const projectId = firebaseProjectId();
  if (!projectId) {
    return { ok: false, message: "FIREBASE_ADMIN_PROJECT_ID mancante: non posso distribuire le regole.", steps: [] };
  }
  const files = await readLocalFiles();
  if (!files) {
    return {
      ok: false,
      message:
        "File delle regole non trovati nell'app: firestore.rules e firestore.indexes.json devono stare nella radice (nell'immagine Docker vengono copiati lì; puoi indicare un'altra cartella con RULES_DIR).",
      steps: [],
    };
  }

  const steps: string[] = [];
  const failures: string[] = [];

  try {
    const ruleset = await createRuleset(projectId, RULE_FILES.firestore, files.firestore);
    await releaseRuleset(projectId, FIRESTORE_RELEASE, ruleset);
    steps.push(`Regole Firestore distribuite (ruleset ${shortName(ruleset)}).`);
  } catch (error) {
    failures.push(`Regole Firestore: ${getErrorMessage(error)}`);
  }

  try {
    const result = await deployIndexes(projectId, files.indexes);
    if (result.created || result.existing || result.singles) {
      steps.push(
        `Indici: ${result.created} creati, ${result.existing} già presenti${
          result.singles ? `, ${result.singles} a campo singolo (li crea Firestore da solo)` : ""
        }${result.created ? " (la costruzione può richiedere qualche minuto)" : ""}.`,
      );
    }
    if (result.failures.length) failures.push(`Indici: ${result.failures.slice(0, 3).join(" · ")}`);
  } catch (error) {
    failures.push(`Indici: ${getErrorMessage(error)}`);
  }

  const ok = failures.length === 0;
  const message = ok
    ? "Regole e indici allineati al repository."
    : `Distribuzione incompleta: ${failures.join(" · ")}`;

  await persistDeploy({
    ok,
    message,
    hash: hashOf(`${files.firestore}\n${files.indexes}`),
  }).catch(() => undefined);

  return { ok, message, steps };
}

async function persistDeploy(result: { ok: boolean; message: string; hash: string }): Promise<void> {
  const system: Record<string, any> = { ...(await getSetting<any>("system", {})) };
  system.rules_status = result.ok ? "active" : "error";
  system.rules_error = result.ok ? "" : truncate(result.message, 400);
  system.rules_deploy_hash = result.hash;
  system.rules_checked_at = new Date().toISOString();
  if (result.ok) system.rules_deployed_at = system.rules_checked_at;
  await setSetting("system", system);
}

/** Stato degli indici composti: pronti sul progetto rispetto a firestore.indexes.json. */
export async function getDeployedIndexesStatus(): Promise<IndexesStatus> {
  const empty: IndexesStatus = { expected: 0, ready: 0, pending: [], error: "" };
  const projectId = firebaseProjectId();
  if (!projectId) return { ...empty, error: "Firebase non configurato." };
  const files = await readLocalFiles();
  const { wanted, error } = parseWantedIndexes(files?.indexes);
  if (error) return { ...empty, error };
  if (!wanted.length) return empty;
  const pendingAll = wanted.map((index) => index.label);
  const groups = Array.from(new Set(wanted.map((index) => index.collectionGroup)));
  const active: ActiveIndex[] = [];
  try {
    for (const group of groups) {
      const res = await googleRequest(
        FIRESTORE_API,
        `/projects/${projectId}/databases/(default)/collectionGroups/${encodeURIComponent(group)}/indexes`,
        { method: "GET" },
      );
      // Un gruppo senza indici può rispondere 404: non è un errore di lettura.
      if (res.status === 404) continue;
      if (res.status !== 200) {
        return { expected: wanted.length, ready: 0, pending: pendingAll, error: describeHttp(res.status, res.data) };
      }
      for (const row of Array.isArray(res.data?.indexes) ? res.data.indexes : []) {
        active.push({
          collectionGroup: group,
          signature: indexSignature(row),
          ready: String(row?.state || "").toUpperCase() === "READY",
        });
      }
    }
  } catch (error) {
    return { expected: wanted.length, ready: 0, pending: pendingAll, error: getErrorMessage(error) };
  }
  return { ...compareIndexes(wanted, active), error: "" };
}

/** Legge le regole attive su Firebase e le confronta con i file del repository. */
export async function getDeployedRulesStatus(): Promise<RulesStatus> {
  const empty: RulesReleaseState = { deployed: false, aligned: null, updatedAt: "" };
  const noIndexes: IndexesStatus = { expected: 0, ready: 0, pending: [], error: "" };
  const projectId = firebaseProjectId();
  const status: RulesStatus = { firestore: { ...empty }, indexes: { ...noIndexes }, error: "" };
  if (!projectId) {
    status.error = "Firebase non configurato.";
    return status;
  }

  const files = await readLocalFiles();

  const inspect = async (releaseName: string, localContent: string | undefined): Promise<RulesReleaseState | null> => {
    const release = await googleRequest(RULES_API, `/projects/${projectId}/releases/${encodeURIComponent(releaseName)}`, {
      method: "GET",
    });
    if (release.status === 404) return { ...empty };
    if (release.status !== 200) {
      status.error = describeHttp(release.status, release.data);
      return null;
    }
    const rulesetName = String(release.data?.rulesetName || "");
    const state: RulesReleaseState = { deployed: true, aligned: null, updatedAt: String(release.data?.updateTime || "") };
    if (rulesetName && localContent) {
      const ruleset = await googleRequest(RULES_API, `/${rulesetName}`, { method: "GET" });
      const content = String(ruleset.data?.source?.files?.[0]?.content || "");
      if (ruleset.status === 200 && content) state.aligned = hashOf(content) === hashOf(localContent);
    }
    return state;
  };

  const firestore = await inspect(FIRESTORE_RELEASE, files?.firestore);
  if (firestore) status.firestore = firestore;

  status.indexes = await getDeployedIndexesStatus();

  return status;
}

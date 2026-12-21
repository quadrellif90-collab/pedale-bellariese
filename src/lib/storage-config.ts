/**
 * Configurazione dell'archivio oggetti tramite API S3, valida per qualunque
 * servizio compatibile (Supabase Storage, Cloudflare R2, Backblaze B2, MinIO):
 * endpoint, regione, credenziali e bucket arrivano tutti da variabili d'ambiente.
 *
 * I nomi sono neutri di proposito: cambiare provider significa cambiare i valori
 * dell'hosting, non il codice. Vedi `docs/OPERATIONS.md` per i valori dei
 * provider supportati.
 */

export type StorageConfiguration = {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** Stile "path" (`/bucket/chiave`): lo richiedono Supabase e R2. */
  forcePathStyle: boolean;
};

export type StorageConfigurationResult = {
  config: StorageConfiguration | null;
  missing: string[];
};

type StorageEnvironment = Record<string, string | undefined>;

const REQUIRED_ENV = [
  "S3_ENDPOINT",
  "S3_REGION",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
  "S3_BUCKET",
] as const;

const ENDPOINT_PATTERN = /^https?:\/\/[a-z0-9.:[\]-]+(?:\/[^\s]*)?$/i;
const BUCKET_PATTERN = /^[a-z0-9](?:[a-z0-9._-]{1,61}[a-z0-9])$/;

export function getStorageConfiguration(env: StorageEnvironment = process.env): StorageConfigurationResult {
  const values = Object.fromEntries(
    REQUIRED_ENV.map((name) => [name, String(env[name] || "").trim()]),
  ) as Record<(typeof REQUIRED_ENV)[number], string>;
  const missing = REQUIRED_ENV.filter((name) => !values[name]).map((name) => name as string);

  if (values.S3_ENDPOINT && !ENDPOINT_PATTERN.test(values.S3_ENDPOINT)) {
    missing.push("S3_ENDPOINT (formato non valido)");
  }
  if (values.S3_BUCKET && !BUCKET_PATTERN.test(values.S3_BUCKET)) {
    missing.push("S3_BUCKET (formato non valido)");
  }

  if (missing.length) return { config: null, missing };

  const forcePathStyle = !["0", "false", "no"].includes(
    String(env.S3_FORCE_PATH_STYLE ?? "true").trim().toLowerCase(),
  );

  return {
    config: {
      endpoint: values.S3_ENDPOINT.replace(/\/+$/, ""),
      region: values.S3_REGION,
      accessKeyId: values.S3_ACCESS_KEY_ID,
      secretAccessKey: values.S3_SECRET_ACCESS_KEY,
      bucket: values.S3_BUCKET,
      forcePathStyle,
    },
    missing: [],
  };
}

export type R2Configuration = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  endpoint: string;
};

export type R2ConfigurationResult = {
  config: R2Configuration | null;
  missing: string[];
};

type R2Environment = Record<string, string | undefined>;

const REQUIRED_ENV = [
  "CLOUDFLARE_R2_ACCOUNT_ID",
  "CLOUDFLARE_R2_ACCESS_KEY_ID",
  "CLOUDFLARE_R2_SECRET_ACCESS_KEY",
  "CLOUDFLARE_R2_BUCKET",
] as const;

const ACCOUNT_ID_PATTERN = /^[a-f0-9]{32}$/i;
const BUCKET_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/;

export function getR2Configuration(env: R2Environment = process.env): R2ConfigurationResult {
  const values = Object.fromEntries(REQUIRED_ENV.map((name) => [name, String(env[name] || "").trim()])) as Record<
    (typeof REQUIRED_ENV)[number],
    string
  >;
  const missing = REQUIRED_ENV.filter((name) => !values[name]).map((name) => name as string);

  if (values.CLOUDFLARE_R2_ACCOUNT_ID && !ACCOUNT_ID_PATTERN.test(values.CLOUDFLARE_R2_ACCOUNT_ID)) {
    missing.push("CLOUDFLARE_R2_ACCOUNT_ID (formato non valido)");
  }
  if (values.CLOUDFLARE_R2_BUCKET && !BUCKET_PATTERN.test(values.CLOUDFLARE_R2_BUCKET)) {
    missing.push("CLOUDFLARE_R2_BUCKET (formato non valido)");
  }

  if (missing.length) return { config: null, missing };

  return {
    config: {
      accountId: values.CLOUDFLARE_R2_ACCOUNT_ID,
      accessKeyId: values.CLOUDFLARE_R2_ACCESS_KEY_ID,
      secretAccessKey: values.CLOUDFLARE_R2_SECRET_ACCESS_KEY,
      bucket: values.CLOUDFLARE_R2_BUCKET,
      endpoint: `https://${values.CLOUDFLARE_R2_ACCOUNT_ID}.eu.r2.cloudflarestorage.com`,
    },
    missing: [],
  };
}

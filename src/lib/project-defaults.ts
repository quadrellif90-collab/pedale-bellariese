/**
 * Valori predefiniti della configurazione **pubblica** del progetto.
 *
 * Sono tutti dati non segreti: la configurazione web di Supabase (per costrutto
 * pubblica, limitata dai domini autorizzati), l'endpoint e il nome del bucket
 * dell'archivio, l'URL del sito, il progetto e il service account Supabase,
 * l'email del primo amministratore. Con questi default l'app resta operativa
 * anche quando le variabili d'ambiente non sono state inserite; ogni valore
 * resta comunque sovrascrivibile dalla variabile d'ambiente corrispondente,
 * così lo spostamento su un altro progetto o hosting non richiede cambi di
 * codice (vedi `src/lib/deploy-config.ts` e `src/lib/storage-config.ts`).
 *
 * I segreti NON hanno default: le chiavi S3 e la chiave privata Admin arrivano
 * solo dalle schede protette dell'hosting e restano sul server.
 */


/** Archivio file: progetto Supabase «pedale» (West EU/Ireland), bucket privato. */
export const STORAGE_DEFAULTS = {
  endpoint: "https://qmfvmntrvnheknutvias.storage.supabase.co/storage/v1/s3",
  region: "eu-west-1",
  bucket: "pedale-bellariese-files",
} as const;

/**
 * Supabase (Postgres, Auth, Realtime, Edge Functions): progetto «pedale».
 * URL e chiave pubblicabile sono pubblici (la chiave pubblicabile è fatta per
 * stare nel browser); la chiave secret è un segreto e non ha default.
 */
export const SUPABASE_DEFAULTS = {
  url: "https://qmfvmntrvnheknutvias.supabase.co",
  publishableKey: "sb_publishable_7_xERWDjBuO-gq0Dq8_0Cw_N0Zl3INY",
} as const;

/**
 * URL pubblico del sito: nessun default in codice.
 *
 * Finché `APP_URL` non è impostato, il sito usa l'host della richiesta
 * (`getBaseUrl`), così i link nelle email restano corretti su qualunque dominio;
 * cron e webhook hanno bisogno di un indirizzo stabile e restano «da fare» nella
 * Messa in esercizio finché `APP_URL` non viene impostato.
 */
export const DEFAULT_APP_URL = "";

/** Repository GitHub del progetto (dato pubblico): serve per lo stato della cron di GitHub Actions. */
export const GITHUB_DEFAULT_REPOSITORY = "quadrellif90-collab/pedale-bellariese";


/** Email del primo amministratore: nessun default nel codice (repo pubblico).
 *  Il bootstrap avviene solo se BOOTSTRAP_ADMIN_EMAIL e impostata sull'host. */
export const DEFAULT_BOOTSTRAP_ADMIN_EMAIL = "";

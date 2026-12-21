/**
 * Valori predefiniti della configurazione **pubblica** del progetto.
 *
 * Sono tutti dati non segreti: la configurazione web di Firebase (per costrutto
 * pubblica, limitata dai domini autorizzati), l'endpoint e il nome del bucket
 * dell'archivio, l'URL del sito, il progetto e il service account Firebase,
 * l'email del primo amministratore. Con questi default l'app resta operativa
 * anche quando le variabili d'ambiente non sono state inserite; ogni valore
 * resta comunque sovrascrivibile dalla variabile d'ambiente corrispondente,
 * così lo spostamento su un altro progetto o hosting non richiede cambi di
 * codice (vedi `src/lib/deploy-config.ts` e `src/lib/storage-config.ts`).
 *
 * I segreti NON hanno default: le chiavi S3 e la chiave privata Admin arrivano
 * solo dalle schede protette dell'hosting e restano sul server.
 */

/** Config web Firebase dell'app «Pedale Bellariese Gest» (Console → Impostazioni progetto). */
export const FIREBASE_WEB_DEFAULTS = {
  apiKey: "AIzaSyB3UeMMhCvx0o438mM4W39TTbd-7ib5i-M",
  authDomain: "pedale-bellariese.firebaseapp.com",
  projectId: "pedale-bellariese",
  messagingSenderId: "364328843959",
  appId: "1:364328843959:web:b779872aa2b6b2c61f2b32",
} as const;

/** Archivio file: progetto Supabase collegato, bucket privato. */
export const STORAGE_DEFAULTS = {
  endpoint: "https://yfevncleekmwuxxfvjja.storage.supabase.co/storage/v1/s3",
  region: "eu-west-2",
  bucket: "pedale-bellariese-files",
} as const;

/** URL pubblico: hosting di preview attuale, finché APP_URL non indica il dominio definitivo del club. */
export const DEFAULT_APP_URL = "https://pedale-bellariese-gest-tw36--preview.freemilk.app";

/** Progetto Firebase e service account Admin (dati pubblici della Console). */
export const DEFAULT_ADMIN_PROJECT_ID = "pedale-bellariese";
export const DEFAULT_ADMIN_CLIENT_EMAIL =
  "firebase-adminsdk-fbsvc@pedale-bellariese.iam.gserviceaccount.com";

/** Email del primo amministratore, confermata dal club: il ruolo si assegna una sola volta alla registrazione. */
export const DEFAULT_BOOTSTRAP_ADMIN_EMAIL = "quadrellif90@gmail.com";

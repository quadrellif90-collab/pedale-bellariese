# Architettura

## Vista d'insieme

```
Browser (PWA)
   │  HTML / Server Actions / fetch JSON (push, cron, webhook)
   ▼
Next.js 16 — server app (Docker standalone o Appwrite Sites)
   │  src/proxy.ts: nonce + Content-Security-Policy per request
   │  node-appwrite (API key, solo server)
   ▼
Appwrite Cloud (regione UE)
   ├─ TablesDB  — 33 tabelle (schema in src/lib/appwrite/schema.ts)
   ├─ Auth      — utenti, sessioni, verifica email, recupero password
   ├─ Storage   — bucket `files`: documenti privati e immagini pubbliche per permesso di file
   └─ Functions — tick: cron da CRON_SCHEDULE (default ogni ora) → POST /api/cron/run
   │
   ├─ Brevo API/SMTP — email servizio e newsletter
   ├─ Telegram Bot API — notifiche personali e canale
   └─ Web Push (VAPID) — notifiche PWA
```

## Perché il server Next.js in mezzo

- L'API key Appwrite e le chiavi Brevo/Telegram non raggiungono mai il browser.
- Le regole di business (finestre ordini, capienze eventi, liste d'attesa, consensi, promo) sono applicate in un unico punto.
- Le tabelle Appwrite sono create senza permessi: l'accesso avviene solo tramite API key lato server. È una scelta deliberata per avere RBAC applicativo (matrice permessi) senza duplicare policy a livello di riga.
- Le sessioni sono cookie `HttpOnly` (`a_session_<PROJECT_ID>`) gestiti dalle route/server action; ogni richiesta costruisce un client Appwrite con `setSession`.

## Content-Security-Policy

`src/proxy.ts` (convenzione Next 16 che sostituisce `middleware.ts`) genera a ogni richiesta un nonce e l'header CSP, scrivendoli sia nella request (`x-nonce`, `Content-Security-Policy`) sia nella response: Next applica il nonce agli script che inietta, così `script-src` può usare `'nonce-…'` e `'strict-dynamic'` senza `'unsafe-inline'`. La logica pura è in `src/lib/csp.ts`. La modalità dipende da `CSP_MODE` (`report-only` di default, che invia le violazioni a `/api/csp-report`; `enforce` per bloccare). Il matcher esclude API, asset statici e prefetch.

## Bootstrap

`src/instrumentation.ts` avvia `ensureAppReady()` in background all'avvio del server. La stessa promise è attesa dai data helper (`content.ts`, auth). Il bootstrap:

1. crea database `pedale_bellariese` se manca;
2. crea il bucket dei file: **uno solo** (`files`) quando `APPWRITE_BUCKET_DOCUMENTS` e `APPWRITE_BUCKET_MEDIA` coincidono (piano Free), con `fileSecurity` e permessi vuoti a livello di bucket — documenti privati e immagini pubbliche si distinguono per i permessi del singolo file; se i due id sono diversi crea i due bucket separati come prima;
3. per ogni tabella dello schema crea tabella, colonne mancanti e indici mancanti (pool di 4 tabelle in parallelo);
4. semina ruoli, permessi, tipi tesseramento, pagine di default e impostazioni;
5. genera segreti interni (cron, firma disiscrizioni, webhook Telegram, webhook Brevo, chiavi VAPID) nella riga `settings/system`; i primi quattro si possono rigenerare da Impostazioni → Segreti di sistema;
6. distribuisce la Function `tick` (tar.gz in memoria) se `APP_URL` è impostata; lo schedule viene letto da `CRON_SCHEDULE` (default `0 * * * *`) e riallineato se il piano lo richiede.

È idempotente e sicuro da rilanciare (Impostazioni → Sistema).

## Portabilità

Nessun nome di hosting è cablato: endpoint, progetto, database, bucket, id della Function cron, URL pubblico e schedule arrivano da variabili d'ambiente (`src/lib/deploy-config.ts`, `src/lib/appwrite/schema.ts`). Il sito gira come app Next.js `standalone` (Docker multi-stage, utente non-root, healthcheck `/api/health`) su qualunque host, oppure su Appwrite Sites. Per il passaggio a un altro progetto Appwrite o a un'istanza self-hosted c'è l'export completo del database in NDJSON (`/api/export/completo`); dettagli in `docs/MIGRATION.md`.

## Autenticazione

- Registrazione atleta: `Users.create` (admin) → sessione → riga `members` in stato `in_attesa` → email di verifica Appwrite.
- Primo admin: `BOOTSTRAP_ADMIN_EMAIL` + nessun admin esistente → `user_roles(admin)` già alla registrazione (una volta sola), con accesso automatico; l'email verificata non è più richiesta. Poi la regola si disattiva.
- Operatori: `Users.create` + `account.createRecovery` (email di invito) + `user_roles`.
- Recupero password: `account.createRecovery` / `account.updateRecovery`.
- Verifica email: link Appwrite → `/verifica-email` → `updateVerification`.

## RBAC

`roles`, `role_permissions`, `user_roles`. I permessi sono stringhe (`members.write`, `certificates.verify`, …). `getSessionUser` carica ruoli e permessi; `isAdmin` implica tutti i permessi. I ruoli preset sono in `src/lib/permissions.ts`; l'admin può crearne di nuovi e modificarne i permessi.

## Comunicazioni

`messages` (campagna) + `message_deliveries` (una riga per destinatario/canale). `dispatchCampaign` risolve l'audience, crea le consegne e per gli invii immediati chiama `processQueue`. Le campagne programmate vengono rilasciate dal cron (`releaseScheduledMessages`). Errori e tentativi sono tracciati; dopo 3 tentativi la consegna diventa `fallita`.

Canali:

- **Email** — Brevo API (`/v3/smtp/email`), template HTML brandizzato, `List-Unsubscribe` per il marketing.
- **Telegram** — bot personale (`telegram_links`, collegamento con codice `/start`) e canale (`telegram_channel`).
- **Push web** — VAPID + service worker; iscrizioni in `push_subscriptions`; pulizia automatica degli endpoint 404/410.
- **In-app** — tabella `notifications`.

## Allineamento servizi

`src/lib/services-sync.ts` confronta `settings/system` e le env con i servizi esterni: `collectServicesReport` legge `getWebhookInfo` (Telegram), l'elenco webhook Brevo (`GET /v3/webhooks?type=transactional`) e lo stato della Function cron, e `buildServiceReport` (`src/lib/services-check.ts`, puro) produce uno stato per servizio. `syncAllServices` esegue il riallineamento: segreti mancanti, redeploy della Function, `setWebhook`, creazione/aggiornamento del webhook Brevo (`src/lib/brevo.ts`), con URL ed eventi normalizzati da `src/lib/webhook-sync.ts`. Non c'è stato salvato per servizio: la verifica è live, su richiesta da Impostazioni; all'avvio del server `src/instrumentation.ts` chiama `syncAllServices` con throttle di 6 ore (`services_synced_at`).

## Promemoria

`runReminders()` valuta certificati, tesseramenti, campagne vestiario e digest compleanni; la tabella `reminder_dispatches` evita duplicati per `(regola, entità, scadenza)`. Gira dal cron o manualmente da Impostazioni.

## Import

`src/lib/import.ts`: parsing CSV/XLSX con SheetJS, ZIP con fflate; mappatura colonne italiane, validazione, anteprima; import soci + certificati (stato `in_attesa`) + documenti; lotto tracciato in `import_batches`.

## PWA e push web

`public/manifest.webmanifest`, `public/sw.js`, `PwaRegister` (registrazione SW) e `PushSetup` (permesso + subscribe). Su iOS il push web è disponibile solo da PWA installata (iOS 16.4+). Appwrite Push non è usato perché sul web notifica solo a pagina aperta; il push in background usa Web Push standard.

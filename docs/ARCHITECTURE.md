# Architettura

Documento aggiornato al **2026-12-27** ricostruito direttamente da codice e configurazione del repository (`src/`, `package.json`, `.env.example`, `Dockerfile`, `render.yaml`, `.github/workflows/`, `supabase.json`, `supabase/migrations (RLS)`, `supabase/migrations (indici)`, `supabase/`).
Per lo stato delle verifiche e le attività manuali aperte: [`docs/STATUS.md`](STATUS.md). Per il modello dati: [`docs/DATA_MODEL.md`](DATA_MODEL.md). Per le operazioni: [`docs/OPERATIONS.md`](OPERATIONS.md).

## 1. Vista d'insieme

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Browser / PWA (iOS, Android, desktop)                                │
│  HTML, Server Actions, fetch JSON, service worker push               │
└──────────────────────────────┬───────────────────────────────────────┘
                               │ HTTPS — cookie di sessione HttpOnly `fb_session`
                               ▼
┌──────────────────────────────────────────────────────────────────────┐
│ Next.js 16 — server app (App Router, TypeScript, Tailwind)           │
│  Server Components · Server Actions (src/app/actions.ts)             │
│  Route Handlers (src/app/api/**) · CSP con nonce (src/proxy.ts)      │
│  Accesso ai dati solo lato server; nessun SDK dati nel browser       │
└───┬───────────────┬──────────────────────┬───────────────────────────┘
    │               │                      │
    │ Admin SDK /   │ API S3 (SigV4)       │ REST / API esterne
    │ REST server   │                      │
    ▼               ▼                      ▼
┌──────────────┐ ┌────────────────────┐ ┌──────────────────────────────┐
│ Supabase     │ │ Archivio oggetti S3 │ │ Email API                    │
│ • Auth       │ │ privato             │ │  SendGrid → Brevo   │
│ • database Supabase  │ │  media/             │ │ Telegram Bot API (opzionale) │
│ • Rules/     │ │  documents/         │ │ Stripe Checkout (opzionale)  │
│   Indexes    │ │  backups/           │ │ Cloud Scheduler API (opz.)   │
└──────────────┘ └────────────────────┘ └──────────────────────────────┘
    ▲
    │ POST /api/cron/run (x-cron-secret), GET /api/ping
┌───┴──────────────────────────────────────────────────────────────────┐
│ GitHub Actions                                                       │
│  ci.yml (typecheck/test/build) · cron.yml · keepalive.yml ·          │
│  deploy-rules.yml (manuale)                                          │
└──────────────────────────────────────────────────────────────────────┘

Hosting dell'app: contenitore Docker `standalone` (Dockerfile), servizio web
configurato in `render.yaml` (Render, piano Free, `branch: main`, healthcheck
`/api/health`). Nessun nome di hosting è cablato nel codice.
```

### Confini di sicurezza

- Il browser non parla direttamente con database Supabase: le regole `supabase/migrations (RLS)` negano ogni lettura/scrittura client (`allow read, write: if false`). Tutto passa dal server con Supabase Admin SDK.
- Le chiavi segrete (service account Supabase, credenziali S3, provider email, Telegram, Stripe) restano nelle variabili d'ambiente dell'hosting; il repository contiene solo valori pubblici di default in `src/lib/project-defaults.ts`.
- I segreti interni applicativi sono generati al primo avvio e salvati in `settings/system`: `cron_secret`, `unsubscribe_secret`, `checkin_secret`, `email_secret`, `telegram_webhook_secret`, `brevo_webhook_secret`/`sendgrid_webhook_secret` e copia VAPID.
- I permessi sono controllati server-side in ogni pagina e azione (`requireStaffPage`/`requirePermission`); in caso di errore di lettura ruoli/permessi il controllo è fail-closed.

## 2. Servizi effettivamente usati

| Area | Stato | Implementazione nel repository | Note |
| --- | --- | --- | --- |
| Web app e hosting | **Attivo** | Next.js 16 App Router, `Dockerfile` multi-stage `standalone` non-root, healthcheck `/api/health`; `render.yaml` definisce il servizio web Docker (`branch: main`, healthcheck, auto-deploy). | Portabile su qualunque host Docker/Node con `PORT`/`HOSTNAME`; Render Free spegne il servizio con l'inattività. |
| Autenticazione | **Attivo** | Supabase Authentication (email/password). Login e registrazione lato server: Identity Toolkit REST (`src/lib/supabase/rest.ts`) + Admin SDK (`src/lib/supabase/auth.ts`), sessione in cookie HttpOnly `fb_session`; token HMAC per verifica email e reset password; MFA TOTP applicativa in `users/{uid}.mfa` (`src/lib/mfa.ts`). | Le regole database Supabase non vengono usate per l'accesso client; il ruolo `admin` e i permessi sono in database Supabase. |
| Ruoli e permessi | **Attivo** | Collezioni `roles`, `role_permissions`, `user_roles`; preset in `src/lib/permissions.ts`; risoluzione fail-closed in `src/lib/role-permissions.ts` e `src/lib/supabase/auth.ts`. | Un errore o timeout nella lettura dei permessi nega l'accesso protetto. |
| Database | **Attivo** | Cloud database Supabase via Supabase Admin SDK (`src/lib/data/db.ts`). Schema canonico in `src/lib/data/collections.ts` (`COLLECTIONS`, 46 collezioni) e `docs/DATA_MODEL.md`; indici in `supabase/migrations (indici)` (16 indici composti); regole deny-by-default in `supabase/migrations (RLS)`. | Deploy di regole e indici dall'app (Impostazioni → Sistema) o dal workflow manuale `.github/workflows/deploy-rules.yml`. Campi camelCase; date di calendario `YYYY-MM-DD`. |
| Storage oggetti | **Attivo** | Archivio compatibile S3 tramite `@aws-sdk/client-s3`: `src/lib/storage-config.ts`, `src/lib/object-storage.ts`. Provider corrente nei default: Supabase Storage, bucket privato in regione UE. Namespace `media/`, `documents/`, `backups/`. | Media pubblici solo tramite `/api/media`; documenti privati solo tramite `/api/documenti` con proprietario/permesso e audit; backup tramite `/api/backup` e cron. Verifica magic-byte e MIME. Supabase Storage non è usato. |
| Email | **Attivo (provider configurabile)** | Coda `messages`/`message_deliveries` in `src/lib/notifications.ts`; payload puri in `src/lib/email-payload.ts`. Priorità: `SENDGRID_API_KEY` → `BREVO_API_KEY` → `RESEND_API_KEY`. Webhook condiviso `/api/webhooks/brevo`. | Nel deployment corrente è presente una chiave Resend di solo invio, senza dominio verificato (mittente di prova `onboarding@resend.dev`); SendGrid/Brevo sono alternative non configurate. Gli eventi webhook sono gestiti per SendGrid/Brevo. |
| Telegram | **Opzionale** | Bot API con collegamento soci (`telegram_links`) e canale; webhook `/api/telegram/webhook`; token `TELEGRAM_BOT_TOKEN`. | Si attiva solo se il club configura token, canale e webhook. |
| Push web | **Attivo nel codice** | Web Push standard con VAPID (`web-push`), chiavi generate in `settings/system`; `public/sw.js`, `public/manifest.webmanifest`, `src/components/client/PushSetup.tsx`, `/api/push/subscribe`. | Non usa Supabase Cloud Messaging; su iOS richiede PWA installata (16.4+). |
| Pagamenti | **Attivo (manuale) + opzionale (Stripe)** | Incassi manuali in `payments` con transazioni database Supabase: residuo calcolato server-side (`src/lib/payment-balance.ts`), numerazione ricevute e vincolo di unicità `receipt_claims` (`src/lib/receipt-uniqueness.ts`, `src/lib/payment-recording.ts`), ricevute stampabili HTML. Stripe Checkout implementato via API REST (`src/lib/stripe.ts`, `src/lib/stripe-server.ts`, webhook `/api/webhooks/stripe`). | Stripe è spento finché non sono presenti `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET` e `settings/stripe.enabled`; i pagamenti manuali funzionano senza PSP. |
| Cron e automazioni | **Attivo via GitHub Actions; Cloud Scheduler opzionale** | Ciclo unico `src/lib/cron-cycle.ts` esposto da `/api/cron/run` (header `x-cron-secret`) e dal pulsante «Esegui ciclo ora». `.github/workflows/cron.yml` chiama l'endpoint ogni ora al minuto 17; `.github/workflows/keepalive.yml` chiama `/api/ping` (pianificazione ogni 5 minuti sospesa temporaneamente perché Render è irraggiungibile; avvio manuale disponibile). `src/lib/supabase/scheduler.ts` crea/aggiorna un job Cloud Scheduler via API se l'account Google ha fatturazione attiva. | Il ciclo esegue messaggi programmati, promemoria, digest settimanale staff, coda notifiche, pulizia import/rate limit e backup pianificato. GitHub Actions può ritardare o sospendere la pianificazione dopo 60 giorni di inattività del repository. |
| Backup e ripristino | **Attivo** | ZIP completo in `src/lib/backup-server.ts` e `src/lib/backup.ts`: `manifest.json`, `data.ndjson` (tutte le collezioni, segreti oscurati) e `files/` per `media/` e `documents/`. Rotte `/api/backup` (manuale o `?ultimo=1`) e `/api/backup/ripristino`. Il cron salva i backup pianificati in `backups/` e conserva gli ultimi 7. | Il backup non contiene account Supabase Authentication, segreti/chiavi d'ambiente correnti (non sovrascritti al ripristino), regole/indici e file legacy Supabase Storage. Resta anche `/api/export/completo` in NDJSON. |
| Logging e monitoraggio | **Parziale** | Registro attività applicativo in database Supabase `audit_log` (`src/lib/audit.ts`), consultabile e esportabile in `/gestione/audit`. Log tecnici su console dell'hosting (`console.warn/error`). `/api/health` riporta configurazione, probe database Supabase e presenza storage; `/api/ping` è un ping leggero. | Non sono installati Sentry né un servizio di uptime esterno: sono voci manuali/pianificate. Nessun analytics o tracciamento di terze parti. |
| CI/CD | **Attivo** | `.github/workflows/ci.yml`: `npm ci`, `npm run typecheck`, `npm run test`, `npm run build` su push e pull request. `deploy-rules.yml` manuale per regole/indici database Supabase. Deploy produzione da `main` secondo `render.yaml`. | La CI non esegue test E2E browser. |
| Configurazione e portabilità | **Attivo** | Variabili d'ambiente in `.env.example`; default pubblici in `src/lib/project-defaults.ts`; configurazione Supabase/hosting in `src/lib/deploy-config.ts`, storage in `src/lib/storage-config.ts`. `APP_URL` per link, cron e webhook. | Nessun segreto nel repository; valori pubblici sovrascrivibili da ambiente. |

### Legacy, scaffold e configurazioni non attive

| Elemento | Stato reale | Dettagli |
| --- | --- | --- |
| Appwrite | **Legacy — rimosso dal runtime** | Non ci sono dipendenze `node-appwrite` né chiamate applicative: autenticazione, database, storage e cron sono su Supabase/S3/GitHub Actions. Restano solo citazioni storiche in alcuni documenti e il suffisso host `*.appwrite.site` nel riconoscimento anteprime. |
| Supabase Storage | **Legacy — non usato** | I file nuovi vanno nell'archivio S3. Le chiavi Supabase Storage preesistenti non sono migrate automaticamente e non sono servite dal proxy `/api/media` né da `/api/documenti`. Regole Storage non vengono distribuite. |
| Supabase Postgres/Auth/Realtime/Edge Functions | **Scaffold opzionale — non usato per i dati del club** | Dipendenze `@supabase/supabase-js`, `@supabase/ssr`, CLI `supabase`, configurazione `supabase/config.toml`, client in `src/lib/supabase/`, rotta di verifica `/api/supabase/check` (protetta da `settings.manage`) e `/auth/callback`. Il login e i dati restano Supabase/database Supabase; Supabase è usato solo come provider dell'archivio S3 (Storage). |
| Cloudflare R2 | **Alternativa valutata, non attiva** | Il client S3 è neutro rispetto al provider; R2 richiede attivazione con carta ed è supportato cambiando le variabili `S3_*`. |
| Supabase Cloud Functions / Hosting | **Configurazione residua** | `supabase.json` conserva blocchi `functions` e `hosting` non usati dal runtime (non esiste una cartella `functions/`); l'app gira come contenitore Docker e il cron usa GitHub Actions o Cloud Scheduler via API. |
| Cloud Scheduler | **Opzionale, richiede fatturazione Google Cloud** | Il codice crea il job via API; nell'ambiente corrente l'API non è abilitata per mancanza di account di fatturazione, quindi il ciclo gratuito attivo è GitHub Actions. |
| Anteprima di build | **Ambiente di verifica, non produzione** | La preview usata durante lo sviluppo serve a verificare il build; la produzione è il servizio Docker configurato in `render.yaml`. |

### Dipendenze opzionali e componenti pianificati

- **Opzionali attivabili senza modifiche di codice**: provider email alternativi (SendGrid/Brevo), Telegram, Stripe Checkout, Cloud Scheduler, dominio proprietario, provider S3 diverso (R2/B2/MinIO), `CSP_MODE=enforce`.
- **Pianificati / da completare** (dettaglio in `docs/ROADMAP.md`): Sentry e uptime esterni, collaudo QA in ambiente isolato, verifica di ripristino su progetto separato, E2E browser in CI, pulizia di configurazioni/dipendenze legacy non usate, funzionalità future (WhatsApp/SMS, export contabili, i18n, ecc.).

## 3. Flussi principali

### 3.1 Accesso, sessione e autorizzazione

```text
Browser                         Next.js server                        Supabase
  │ login email+password ────────► Server Action /login                 │
  │                              │ identitySignIn (REST Identity Toolkit)─► Auth
  │                              │◄──────────── idToken ──────────────────┤
  │                              │ Admin SDK createSessionCookie ────────► Auth
  │◄── Set-Cookie fb_session ────┤                                        │
  │ (HttpOnly, SameSite=Lax)     │                                        │
  │ richiesta protetta ─────────►│ verifySessionCookie ──────────────────► Auth
  │                              │ legge user_roles, roles, role_permissions
  │                              │ ───────────────────────────────────────► database Supabase
  │                              │ risolve permessi fail-closed           │
  │◄── pagina / 403 / redirect ──┤                                        │
```

- La registrazione e la creazione degli operatori usano Supabase Admin SDK; il primo amministratore viene assegnato una sola volta all'email di `BOOTSTRAP_ADMIN_EMAIL` se non esistono altri admin. Gli inviti operatori usano un token HMAC firmato con `settings/system.email_secret`, legato a id invito, email, ruolo e scadenza, consumato in transazione in `operator_invites` e inviato dalla coda notifiche.
- Verifica email e reset password usano token HMAC firmati con `settings/system.email_secret`; l'invito operatore passa dalla coda notifiche.
- Ogni pagina di gestione chiama `requireStaffPage(permesso)` e ogni Server Action `requirePermission(permesso)`. Le pagine area soci usano la sessione e il collegamento `members.userId`.

### 3.2 File, media e documenti

```text
Upload contenuti / certificati / firme iscrizione
  └─ server (permesso o sessione socio) ─ validazione estensione/MIME/magic byte
       └─ S3 PutObject (bucket privato)
            ├─ media/<timestamp>-<uuid>-<nome>       → pubblico solo via GET /api/media?fileId=…
            └─ documents/<timestamp>-<uuid>-<nome>   → privato via GET /api/documenti?fileId=…
                 └─ /api/documenti: sessione obbligatoria, controllo proprietario/permesso,
                    audit `documento.download`, risposta con Cache-Control privato
```

- `media/` accetta solo immagini supportate ed è servito dal proxy same-origin con cache lunga.
- `documents/` contiene certificati, documenti, firme e file temporanei di analisi import; la pulizia dei file temporanei avviene nel ciclo cron.
- I file legacy Supabase Storage non rientrano in questi namespace e non sono raggiungibili dalle rotte del proxy.

### 3.3 Pagamenti manuali, ricevute e Stripe

```text
Incasso manuale (gestione)
  └─ adminRecordPaymentAction
       └─ transazione database Supabase unica:
            legge destinazione (membership / clothing_order / event_registration),
            pagamenti collegati, settings/receipts, settings/receipt_counter, receipt_claims
            ├─ valida importo e residuo autorevole (payment-balance.ts)
            ├─ calcola numero ricevuta e crea vincolo `receipt_claims` (`create`) o riusa
            │   il numero manuale solo se libero; collisione → retry bounded
            ├─ scrive `payments` (id `admin_<payment_request_id>` se idempotente)
            ├─ aggiorna stato destinazione: `parziale` o `pagato`
            └─ aggiorna `settings/receipt_counter`
       └─ dopo il commit: audit `pagamento.registra` e `pagamento.ricevuta-numero`

Stripe Checkout (opzionale)
  └─ startStripeCheckoutAction → crea sessione Checkout con importo letto dal server
       └─ webhook POST /api/webhooks/stripe (firma HMAC verificata)
            └─ transazione idempotente (id `stripe_<sessionId>`): registra pagamento,
               ricevuta, aggiornamento quota/ordine e audit
```

- Il residuo è sempre ricalcolato dal server dai totali persistiti meno i pagamenti collegati; non si fida di importi o stato inviati dal client.
- Le ricevute hanno un vincolo persistente per numero (`receipt_claims`, id `rcpt_<sha256>`), contatore aggiornato in transazione e retry su collisione; le ricevute già emesse non vengono rinominate.
- La ricevuta stampabile è HTML/CSS A4 (`@media print`), non un PDF generato dal server.
- La prima nota contabile (`src/lib/accounting-export.ts`, pagina `/gestione/pagamenti/prima-nota`, export `/api/export/primanota`) esporta in CSV/XLSX i pagamenti filtrati per stagione e periodo con importo lordo/netto e riepilogo per conto; il formato CSV è a sezioni e l'XLSX a due fogli.

### 3.4 Ciclo periodico, cron e backup

```text
GitHub Actions cron.yml (ogni ora, minuto 17) ─┐
GitHub Actions keepalive.yml (/api/ping, pianificazione sospesa) ─┼──► hosting Docker (Render)
Cloud Scheduler API (opzionale, se billing) ───┘          │
                                                          ▼
                                         POST /api/cron/run (x-cron-secret)
                                                          │
                         runCronCycle (src/lib/cron-cycle.ts)
                           ├─ releaseScheduledMessages
                           ├─ runReminders (certificati, tessere, campagne, compleanni)
                           ├─ runStaffDigest (digest settimanale staff, se dovuto e con voci da segnalare)
                           ├─ runExpenseDigest (riepilogo mensile spese, se attivo il primo giorno del mese)
                           ├─ runAnnualBalanceDigest (bilancio annuale, se attivo il primo gennaio)
                           ├─ processQueue (coda notifiche, fino a 60)
                           ├─ cleanupStaleImportFiles (7 giorni)
                           ├─ purgeExpiredRateLimits (1 giorno)
                           └─ runScheduledBackupIfDue
                                └─ ZIP in S3 backups/backup-YYYYMMDDTHHMMSSZ.zip
                                     └─ conserva gli ultimi 7 archivi

Backup manuale / pianificato: manifest.json + data.ndjson + files/{media,documents}
  └─ ripristino guidato POST /api/backup/ripristino (conferma “RIPRISTINA”):
       dati database Supabase a lotti, settings/system unito ai segreti attuali, file per chiave esatta
```

### 3.5 Comunicazioni

```text
Composer / promemoria / azioni
  └─ src/lib/notifications.ts: queueDeliveriesForRecipients → `messages` + `message_deliveries`
       └─ processQueue (azione, cron o invio immediato)
            ├─ email: SendGrid | Brevo (payload in src/lib/email-payload.ts)
            │    └─ eventi webhook → POST /api/webhooks/brevo?token=…
            ├─ Telegram: bot personale o canale (`telegram_links`, settings/telegram)
            ├─ Web Push: VAPID + `push_subscriptions` + service worker
            └─ in-app: collection `notifications`
```

- Il marketing usa solo email, consenso esplicito, link di disiscrizione firmato e header `List-Unsubscribe`.
- Le consegne hanno claim atomico in transazione, limite di tentativi e statistiche aperture/click; dopo 3 errori diventano `fallita`.

## 4. Dati, configurazione e portabilità

- **database Supabase**: 46 collezioni in `src/lib/data/collections.ts`; schema dettagliato in `docs/DATA_MODEL.md`; campi camelCase; indici composti in `supabase/migrations (indici)`; regole deny-by-default in `supabase/migrations (RLS)`.
- **Impostazioni**: documento `settings/{chiave}` con campo `value`; tra cui `system` (segreti generati, stato cron/backup/servizi), `receipts`/`receipt_counter` (numerazione), `seasons`, `stripe`, `backup`, `enrollment_counter`.
- **Variabili d'ambiente principali** (vedi `.env.example`): `NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_SECRET_KEY`, `S3_*`, `APP_URL`, `CRON_SCHEDULE`, `GITHUB_REPOSITORY`, `BOOTSTRAP_ADMIN_EMAIL`, `SENDGRID_*`/`BREVO_API_KEY`, `TELEGRAM_*`, `STRIPE_*`, `CSP_MODE`, `PORT`/`HOSTNAME`. `NEXT_PUBLIC_SUPABASE_*` e `SUPABASE_SECRET_KEY` servono solo allo scaffold Supabase.
- **Default pubblici**: `src/lib/project-defaults.ts` contiene configurazione web Supabase, endpoint/regione/bucket S3, URL/chiave pubblicabile Supabase e riferimenti pubblici; nessun segreto. Tutti i valori sono sovrascrivibili da ambiente.
- **Portabilità**: l'app non dipende da un host specifico; il cambio di progetto Supabase, provider S3 o hosting si fa da variabili d'ambiente e dalla procedura in `docs/MIGRATION.md`. Il backup/ripristino integrato copre database Supabase e i file del bucket; gli account Supabase Authentication vanno gestiti separatamente.

## 5. Mappa dei moduli

| Area | File principali |
| --- | --- |
| Bootstrap applicativo | `src/instrumentation.ts`, `src/lib/supabase/bootstrap.ts` |
| Auth, sessione, permessi | `src/lib/supabase/auth.ts`, `src/lib/supabase/rest.ts`, `src/lib/mfa.ts`, `src/lib/role-permissions.ts`, `src/lib/permissions.ts` |
| database Supabase e schema | `src/lib/data/db.ts`, `src/lib/supabase/documents.ts`, `src/lib/data/collections.ts`, `supabase/migrations (RLS)`, `supabase/migrations (indici)` |
| Regole, indici e scheduler | `src/lib/supabase/rules.ts`, `src/lib/supabase/scheduler.ts`, `src/lib/supabase/google-auth.ts` |
| Storage S3 | `src/lib/storage-config.ts`, `src/lib/object-storage.ts`, `src/lib/storage-keys.ts`, `src/lib/storage.ts` |
| Server Actions e API | `src/app/actions.ts`, `src/app/api/**` |
| Pagamenti e ricevute | `src/lib/payment-balance.ts`, `src/lib/payment-recording.ts`, `src/lib/receipt-uniqueness.ts`, `src/lib/receipt-numbering.ts`, `src/lib/stripe.ts`, `src/lib/stripe-server.ts`, `src/lib/accounting-export.ts`, `src/lib/prima-nota-server.ts` |
| Comunicazioni | `src/lib/notifications.ts`, `src/lib/email-payload.ts`, `src/lib/sendgrid.ts`, `src/lib/brevo.ts`, `src/lib/webhook-sync.ts` |
| Cron, promemoria, backup | `src/lib/cron-cycle.ts`, `src/lib/reminders.ts`, `src/lib/staff-digest.ts`, `src/lib/staff-digest-server.ts`, `src/lib/expense-digest.ts`, `src/lib/expense-digest-server.ts`, `src/lib/backup.ts`, `src/lib/backup-server.ts` |
| Contenuti, export, dominio | `src/lib/content.ts`, `src/lib/content-cache.ts`, `src/lib/exports.ts`, `src/lib/domain.ts`, `src/lib/utils.ts` |
| Sicurezza HTTP | `src/proxy.ts`, `src/lib/csp.ts`, `src/lib/rate-limit.ts`, `next.config.ts` |
| Setup e configurazione | `src/lib/setup.ts`, `src/lib/setup-check.ts`, `src/lib/deploy-config.ts`, `src/lib/project-defaults.ts`, `.env.example` |

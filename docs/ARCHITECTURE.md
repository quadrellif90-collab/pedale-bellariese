# Architettura

Stato verificato sul codice al 2026-12-26. Questo documento descrive i servizi
effettivamente usati dall'applicazione; per lo stato delle verifiche manuali vedi
`docs/STATUS.md` e `docs/QA-PLAN.md`.

## Vista d'insieme

```
Browser (sito pubblico, area soci, gestionale, PWA)
   │  HTML/Server Actions, JSON API, service worker push
   ▼
Next.js 16 — server app (Docker standalone, es. Render)
   │  src/proxy.ts: nonce + CSP per richiesta
   │  codice server-side: Firebase Admin SDK, AWS SDK S3, provider HTTP
   │
   ├─ Firebase Authentication (regione UE)
   │    ├─ account email/password, session cookie HttpOnly `fb_session`
   │    ├─ Identity Toolkit REST lato server per login/registrazione
   │    └─ MFA TOTP applicativa (`users/{uid}.mfa`)
   │
   ├─ Cloud Firestore (regione UE)
   │    ├─ collezioni applicative (schema in src/lib/firebase/indexes.ts)
   │    ├─ accesso solo con Admin SDK; firestore.rules deny-by-default
   │    └─ audit_log per le azioni amministrative
   │
   ├─ Cloud Scheduler (facoltativo, creato dall'app)
   │    └─ POST /api/cron/run con x-cron-secret
   │
   ├─ Archivio file compatibile S3 (Supabase Storage, bucket privato UE)
   │    ├─ media/     immagini pubbliche servite solo da /api/media
   │    └─ documents/ certificati, documenti, firme e file temporanei
   │                  serviti solo da /api/documenti con autorizzazione e audit
   │
   ├─ Email transazionale (SendGrid, Brevo o Resend, scelti dalle env)
   ├─ Telegram Bot API (bot personale e canale, opzionale)
   └─ Web Push VAPID (service worker PWA, opzionale)
```

Il backup completo è generato dall'app stessa: dati Firestore in NDJSON e file
del bucket in uno ZIP scaricabile o salvato dal cron in `backups/`.

## Servizi: attivi, legacy, opzionali, pianificati

| Componente | Servizio effettivamente usato | Stato |
| --- | --- | --- |
| Autenticazione | Firebase Authentication (email/password, session cookie, Identity Toolkit REST, MFA TOTP applicativa) | attivo |
| Database | Cloud Firestore, solo Admin SDK lato server; regole deny-by-default | attivo |
| Storage file | Archivio compatibile S3: Supabase Storage, bucket privato `pedale-bellariese-files`; namespace `media/`, `documents/`, `backups/` | attivo |
| Email | SendGrid, Brevo o Resend in base alle variabili d'ambiente (priorità SendGrid → Brevo → Resend); coda in `messages`/`message_deliveries` | attivo nel codice; invio reale dipende dal provider configurato |
| Notifiche | Telegram Bot API e Web Push VAPID; centro notifiche in `notifications` | opzionale |
| Scheduler | Cloud Scheduler job creato dall'app verso `/api/cron/run`; alternativa GitHub Actions (`.github/workflows/cron.yml`) e keepalive (`keepalive.yml`) | attivo/opzionale |
| Hosting | Render Web Service Docker (`render.yaml`, healthcheck `/api/health`); la preview privata FreeMilk è usata per il build; qualunque host Docker è compatibile | attivo |
| Backup e ripristino | ZIP completo dell'app (`src/lib/backup.ts`, `/api/backup`, `/api/backup/ripristino`), pianificabile dal cron in `backups/` | attivo nel codice; ripristino su installazione separata da collaudare |
| Logging e audit | `audit_log` in Firestore (pagina `/gestione/audit`), log applicativi su stdout dell'hosting, collector CSP `/api/csp-report` | attivo |
| Pagamenti | Solo incassi manuali in `payments`; nessun PSP attivo (Stripe è una voce di roadmap) | attivo |
| Firebase Storage legacy | Non usato; eventuali file storici non sono migrati automaticamente | legacy |
| Progetto Supabase (Postgres, Auth, Realtime) | Presente nel progetto Supabase ma non usato dall'app; Supabase serve solo come archivio S3 | residuo/opzionale |
| Appwrite Cloud | Non più usato dal codice; resta solo nella documentazione storica e in `docs/MIGRATION.md` | legacy documentale |

Le variabili d'ambiente e i default pubblici sono descritti in `.env.example` e
`src/lib/project-defaults.ts`; nessun segreto è nel repository.

## Perché il server Next.js in mezzo

- Le chiavi Firebase Admin, S3 e dei provider email restano sul server.
- Le regole di business (permessi applicativi, quote, rate, finestre di
  iscrizione, capienze, consensi) sono applicate in un unico punto.
- Firestore è scrittura/lettura solo server-side: `firestore.rules` nega ogni
  accesso diretto dal browser. Il client Firebase serve solo per l'autenticazione
  (dove previsto) e per il service worker push.
- Lo schema canonico è in `src/lib/firebase/indexes.ts`; gli indici composti sono
  in `firestore.indexes.json`; ogni modifica a collezioni o campi va riportata in
  `docs/DATA_MODEL.md`.

## Richieste e routing

- Pagine pubbliche in `src/app/(sito)`: contenuti da Firestore con fallback in
  `src/lib/content.ts` e cache condivisa invalidata dai salvataggi.
- Area soci in `src/app/area`: `requireMemberPage()` collega l'account Firebase
  alla scheda `members` per `userId`; accesso ai documenti controllato per
  proprietario.
- Gestionale in `src/app/gestione`: `requireStaffPage(permission)` e ogni Server
  Action usa `requirePermission(permission)`; il controllo permessi è sempre
  server-side (`src/lib/firebase/auth.ts`).
- API in `src/app/api/**`: route pubbliche o protette con sessione; webhook
  Telegram/email autenticati con segreto in `settings/system`; cron con header
  `x-cron-secret`; export e backup protetti da permesso.
- `src/proxy.ts` genera nonce e Content-Security-Policy per ogni richiesta; la
  logica pura è in `src/lib/csp.ts` e il collector in `/api/csp-report`.

## Bootstrap e avvio

- `src/instrumentation.ts` chiama `ensureFirebaseReady()` all'avvio del server:
  genera i segreti mancanti in `settings/system` e semina i ruoli preset con i
  relativi permessi in `roles`/`role_permissions` (idempotente, non sovrascrive
  configurazioni esistenti). Poi avvia in background l'allineamento servizi con
  throttle di 6 ore.
- `src/lib/firebase/bootstrap.ts` contiene `seedSystemSecrets` e
  `seedRolePresets`; `src/lib/firebase/scheduler.ts` crea/aggiorna il job Cloud
  Scheduler; `src/lib/services-sync.ts` riallinea segreti, cron, webhook Telegram
  e webhook email.
- `src/app/gestione/messa-in-esercizio` espone la checklist guidata; i controlli
  puri sono in `src/lib/setup-check.ts` e le letture live in `src/lib/setup.ts`.

## Autenticazione e permessi

- Accesso con email/password: `loginWithPassword` chiama Identity Toolkit REST
  dal server, crea il session cookie Firebase (`fb_session`, HttpOnly, SameSite
  Lax) e verifica le sessioni con l'Admin SDK.
- Registrazione atleta: account Auth + scheda `members` in `in_attesa`; il primo
  amministratore si assegna una sola volta all'email `BOOTSTRAP_ADMIN_EMAIL` alla
  registrazione, senza richiedere l'email verificata. Verifica email e reset
  password usano token HMAC senza stato (`email_secret`) inviati dalla coda.
- MFA TOTP: segreto e codici di recupero in `users/{uid}.mfa`, flusso `/mfa`,
  gestione da `/gestione/sicurezza`.
- RBAC: ruoli in `roles`, assegnazioni in `user_roles`, permessi in
  `role_permissions`. `getSessionUser` risolve i permessi in `src/lib/role-permissions.ts`:
  i default di `ROLE_PERMISSION_DEFAULTS` valgono solo per un ruolo senza alcuna
  configurazione (bootstrap); una configurazione vuota revoca i permessi; un
  errore o una risposta non valida nella lettura nega i permessi protetti
  (fail-closed). `isAdmin` mantiene tutti i permessi, salvo errore di lettura.
  I permessi sono stringhe (`members.write`, `certificates.verify`, …).

## Comunicazioni

- Coda: `messages` (campagna) e `message_deliveries` (una riga per destinatario
  e canale). `queueBulkMessage` accoda le consegne; `processQueue` le invia; i
  claim sono atomici (`src/lib/queue-claim.ts`); dopo 3 tentativi falliti la
  consegna diventa `fallita`. Le campagne programmate vengono rilasciate dal cron.
- Canali: email (SendGrid/Brevo/Resend con provider scelto dalle env), Telegram
  (bot personale e canale), Web Push VAPID e notifiche in-app (`notifications`).
- Marketing: solo email, con consenso, link di disiscrizione firmato e header
  `List-Unsubscribe`. Il webhook `/api/webhooks/brevo` accetta eventi Brevo e
  SendGrid normalizzati per aperture, click, rimbalzi e disiscrizioni.

## Dati e file

- Collezioni e indici: `src/lib/firebase/indexes.ts`, `firestore.indexes.json`,
  `firestore.rules`, documentati in `docs/DATA_MODEL.md`.
- Archivio S3: `src/lib/object-storage.ts` (client AWS SDK, un solo bucket
  privato, magic bytes e MIME validati). `media/` è pubblico solo attraverso
  `/api/media`; `documents/` è accessibile solo tramite `/api/documenti` con
  controllo proprietario/permesso e voce di audit; `backups/` contiene gli archivi
  pianificati e si scarica da `/api/backup`.
- Import: `src/lib/import.ts` con preset di provenienza e adapter puri in
  `src/lib/import-presets.ts` (Golee, AssoFacile, TeamSystem, CSV/XLSX generico),
  analisi «Solo analisi» con file temporanei in `documents/` e conferma dal lotto.

## PWA e push web

`public/manifest.webmanifest`, `public/sw.js`, `PwaRegister` e `PushSetup`
gestiscono installazione e sottoscrizione Web Push (su iOS solo da PWA installata
iOS 16.4+). Le chiavi VAPID sono generate dal bootstrap in `settings/system`.

## Differenze tra ambienti

Le stesse variabili d'ambiente valgono per locale, QA e produzione, con valori
diversi per progetto Firebase, bucket S3, provider email e `APP_URL`:

- **Locale**: credenziali di test in `.env.local` (ignorato da git); il server
  può essere avviato con `npm run dev`; i servizi esterni restano quelli di test.
- **QA/preview**: progetto Firebase e bucket dedicati, mittente email di test e
  `APP_URL` della preview; nessun dato reale.
- **Produzione**: progetto Firebase del club, bucket Supabase `pedale-bellariese-files`,
  hosting Render e provider email configurato dal club.

Non pubblicare valori segreti né URL privati: nomi delle variabili in
`.env.example`, valori pubblici in `src/lib/project-defaults.ts`.

## Cosa non è coperto da questo documento

- La verifica operativa di invio email reale, pagamenti ricevuti, ricevute
  stampate, backup e ripristino su installazione isolata: vedi `docs/QA-PLAN.md`
  e `docs/STATUS.md`.
- I servizi Supabase Postgres/Auth/Realtime non sono usati dal codice attuale;
  restano un residuo del progetto Supabase creato per l'archivio.

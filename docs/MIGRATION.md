# Migrazione e portabilità

Documento aggiornato al **2026-12-27**. L'architettura di riferimento è in [`docs/ARCHITECTURE.md`](ARCHITECTURE.md); lo stato delle verifiche è in [`docs/STATUS.md`](STATUS.md).

## Dipendenze effettive

L'app non dipende da un hosting specifico. I servizi esterni usati sono:

- **Firebase Authentication** per account e sessioni applicative;
- **Cloud Firestore** per tutti i dati del club (accesso solo server-side con Admin SDK);
- **archivio compatibile S3** per `media/`, `documents/` e `backups/` (provider corrente: Supabase Storage; endpoint, regione, bucket e credenziali sono variabili d'ambiente);
- **provider email** SendGrid, Brevo o Resend (se ne usa uno in base alla chiave presente, con priorità SendGrid → Brevo → Resend);
- **GitHub Actions** per CI, cron orario e keepalive, oppure **Cloud Scheduler** via API se disponibile la fatturazione Google Cloud;
- **Stripe Checkout** (opzionale) per pagamenti online;
- **Telegram Bot API** (opzionale) per notifiche;
- **Web Push VAPID** per le notifiche PWA.

Sito e gestionale girano come app Next.js `standalone` in un contenitore Docker (o su qualsiasi host Node che esegua il `Dockerfile`). Postgres/Auth/Realtime/Edge Functions di Supabase sono uno scaffold diagnostico non usato per i dati del club; Appwrite non è più usato dal runtime.

## Configurazione (variabili d'ambiente)

Tutte le variabili sono documentate in `.env.example`; i valori pubblici di default sono in `src/lib/project-defaults.ts` e si sovrascrivono da ambiente. I segreti non vanno mai nel repository né nei documenti.

| Gruppo | Variabili | Note |
| --- | --- | --- |
| Firebase client | `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID` | Configurazione web pubblica; default pubblici in `project-defaults.ts`. |
| Firebase Admin | `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY` | `FIREBASE_ADMIN_PRIVATE_KEY` può contenere il JSON completo del service account o il solo PEM; è un segreto. |
| Archivio S3 | `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE` | Endpoint/regione/bucket hanno default pubblici; le credenziali sono obbligatorie e segrete. |
| Applicazione | `APP_URL`, `NEXT_PUBLIC_APP_NAME`, `CSP_MODE`, `PREVIEW_HOST_SUFFIXES` | `APP_URL` serve a link, cron e webhook; in sua assenza i link generati da una richiesta usano l'host reale, mentre cron e webhook richiedono un URL stabile. |
| Cron | `CRON_SECRET`, `CRON_SCHEDULE`, `GITHUB_REPOSITORY` | `CRON_SCHEDULE` default orario; il cron GitHub usa secret `CRON_SECRET` e variable `APP_URL` nelle impostazioni GitHub Actions. |
| Primo admin | `BOOTSTRAP_ADMIN_EMAIL` | Assegna il ruolo amministratore una sola volta alla registrazione; nessun default nel codice. |
| Email | `SENDGRID_API_KEY`, `SENDGRID_FROM_EMAIL`, `SENDGRID_FROM_NAME`, `BREVO_API_KEY`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_FROM_NAME` | Almeno un provider e un mittente verificato; i payload sono in `src/lib/email-payload.ts`. |
| Telegram | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` | Opzionale; il webhook viene configurato dall'app. |
| Stripe | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Opzionale; abilitazione in Gestione → Impostazioni → Stripe. |
| Supabase scaffold | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWKS_URL` | Non usate per i dati del club; `SUPABASE_SECRET_KEY` serve solo alla diagnostica `/api/supabase/check`. |
| Server | `PORT`, `HOSTNAME` | Lette dall'immagine Docker (default `8080`, `0.0.0.0`). |

I segreti interni dell'app (`cron_secret`, `unsubscribe_secret`, `checkin_secret`, `email_secret`, segreti webhook Telegram/email e chiavi VAPID) vengono generati dal bootstrap in `settings/system` e si gestiscono da Impostazioni → Sistema; per il cron è accettato anche un fallback facoltativo `CRON_SECRET` da ambiente.

## Spostare il sito su un altro hosting

1. Costruisci l'immagine dal `Dockerfile` (build `standalone`, utente non-root, healthcheck `/api/health`).
2. Imposta le variabili d'ambiente nell'hosting (vedi tabella e `.env.example`); usa le schede protette per i segreti.
3. Avvia il contenitore: ascolta su `PORT` (default 8080) e al primo avvio con credenziali Admin valide genera i segreti interni mancanti e i ruoli predefiniti in Firestore.
4. Imposta `APP_URL` al dominio pubblico e aggiungi il dominio ai **domini autorizzati** di Firebase Authentication (senza, verifica email e reset password non funzionano).
5. Esegui la verifica in Gestione → Messa in esercizio (Firestore, storage, regole/indici, admin, soci); se usi cron GitHub, aggiorna la variable `APP_URL` del repository e verifica un ciclo manuale.
6. Se usi un nome di hosting o un dominio nuovo, aggiorna eventuali elenchi di anteprime (`PREVIEW_HOST_SUFFIXES`) e i domini autorizzati Firebase.

Nessun percorso del codice contiene il nome dell'hosting: il trasferimento richiede solo configurazione e un backup/ripristino se cambia anche il backend dati.

## Spostare il backend dati (nuovo progetto Firebase o nuovo bucket S3)

### Stesso progetto, altro hosting o altro bucket
- **Altro hosting**: cambia solo dove gira il server Next.js; non servono modifiche ai dati.
- **Altro bucket S3**: crea il bucket privato nel nuovo provider, imposta endpoint/regione/bucket e credenziali, quindi sposta i file con un backup/ripristino o con gli strumenti S3 del provider. I namespace restano `media/`, `documents/` e `backups/`.

### Nuovo progetto Firebase
1. Crea il progetto Firebase in regione UE e abilita Authentication (email/password) e Firestore.
2. Genera una chiave di servizio e imposta le variabili Firebase Admin/Client; aggiungi il dominio del sito ai domini autorizzati.
3. Avvia l'app: il bootstrap crea i segreti interni e i ruoli predefiniti; le collezioni Firestore nascono alla prima scrittura.
4. Distribuisci `firestore.rules` e gli indici mancanti da Impostazioni → Sistema → «Distribuisci regole e indici» (servono i ruoli Firebase Rules Admin e Cloud Datastore Index Admin, oppure Firebase Admin) oppure con il workflow `deploy-rules.yml`.
5. Configura nuovamente i servizi esterni (provider email, Telegram, Stripe) e i loro webhook con il nuovo `APP_URL`; per il cron GitHub aggiorna `CRON_SECRET`/`APP_URL`.
6. Migra i dati ripristinando un **backup ZIP** o importando l'export NDJSON; i file vengono ripristinati dal backup o copiati nel nuovo bucket.

**Attenzione**: il backup ZIP contiene Firestore e i file `media/`/`documents/`, non gli account Firebase Authentication (password, MFA, sessioni). Gli account vanno ricreati o migrati con procedura dedicata; i vecchi pagamenti e le ricevute restano nei documenti Firestore e non vanno rinumerati.

## Export completo NDJSON

`GET /api/export/completo` (permesso `settings.manage`) scarica tutte le collezioni in NDJSON, una riga JSON per documento con intestazioni `meta` e `end` e conteggi; i segreti di sistema sono oscurati. È un formato di consultazione/migrazione; per il backup completo di dati e file usare `/api/backup`.

## Backup e ripristino

- **Manuale**: Gestione → Impostazioni → Backup scarica lo ZIP completo (`manifest.json`, `data.ndjson`, `files/…`) e registra in `settings/system` data, origine, dimensione e esito.
- **Pianificato**: il cron esegue il backup se dovuto (`off`, `daily`, `weekly`) e lo salva in `backups/` sul bucket S3, conservando gli ultimi 7 archivi; `GET /api/backup?ultimo=1` scarica l'ultimo pianificato.
- **Ripristino**: `POST /api/backup/ripristino` (permesso `settings.manage`, conferma `RIPRISTINA`, fino a 120 MB) ripristina dati e/o file; `settings/system` viene unito ai segreti correnti del server e le chiavi/collezioni non riconosciute vengono saltate con avvisi.
- **Esclusioni**: account Firebase Auth, segreti e variabili d'ambiente correnti, regole/indici (versionati nel repository), backup pianificati precedenti e file legacy Firebase Storage.

Prima di un'emergenza reale, provare il ripristino su un progetto/bucket isolato e verificare conteggi, file e conservazione dei segreti (vedi `docs/STATUS.md` §4).

## Limiti e note di portabilità

- Il piano gratuito dell'hosting può sospendere il servizio con l'inattività; il keepalive GitHub riduce le pause ma consuma ore macchina gratuite.
- GitHub Actions può ritardare le esecuzioni programmate e le sospende dopo 60 giorni senza attività nel repository.
- Cloud Scheduler richiede un account di fatturazione Google Cloud; in sua assenza il cron operativo è GitHub Actions.
- Supabase Postgres/Auth/Realtime/Edge Functions non sono usati per i dati del club: non aspettarsi tabelle o dati applicativi lì.
- I file Firebase Storage legacy non sono migrati automaticamente e non sono serviti dal proxy; vanno spostati a parte se servono.

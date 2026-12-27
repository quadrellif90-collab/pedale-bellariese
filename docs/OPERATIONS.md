# Operazioni

## Hosting attuale (2026-12-23)

Il sito gira su **Render**, servizio web Docker definito in `render.yaml` (piano Free, Francoforte, `branch: main`, healthcheck `/api/health`): https://pedale-bellariese.onrender.com. Le variabili d'ambiente si impostano nella dashboard del servizio (`sync: false`: mai nel repository): `APP_URL`, `FIREBASE_ADMIN_PRIVATE_KEY` (anche l'intero JSON), `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `SENDGRID_API_KEY` (oppure `BREVO_API_KEY` o `RESEND_API_KEY`, alternative). `SUPABASE_SECRET_KEY` è facoltativa e serve solo a `/api/supabase/check` per elencare le tabelle; `BOOTSTRAP_ADMIN_EMAIL` serve alla prima registrazione dell'amministratore. I valori pubblici (config web Firebase, endpoint/regione/bucket S3, URL e chiave pubblicabile Supabase) sono default in `src/lib/project-defaults.ts`. Il piano Free spegne il servizio con l'inattività: la prima visita può richiedere ~50 s.

## Checklist di messa online

Guida interattiva: Gestione → **Messa in esercizio** (`/gestione/messa-in-esercizio`). Mostra ogni controllo della Fase 0 con stato «Pronto», «Da controllare» o «Da fare»; con «Esegui verifica» legge Firestore, l'accessibilità del bucket dell'archivio file, gli amministratori, i soci, le regole Firestore, Cloud Scheduler e Telegram senza modificare dati. La reachability non verifica la visibilità pubblica del bucket: quella va controllata nel pannello del provider.

1. **Progetto Firebase** (regione UE): progetto creato; **Authentication** (email/password) e **Firestore** attivati; dominio del sito aggiunto in Authentication → Authorized domains. Firebase Storage non è usato.
2. **Regole e indici Firestore**: si distribuiscono **dall'app**: Impostazioni → Sistema → «Distribuisci regole e indici». Invia `firestore.rules` e gli indici mancanti di `firestore.indexes.json` con le credenziali Admin, quindi bastano le chiavi Firebase del punto 4 (nessun segreto su GitHub). Al service account servono i ruoli **Firebase Rules Admin** (`roles/firebaserules.admin`) e **Cloud Datastore Index Admin** (`roles/datastore.indexAdmin`), oppure il più ampio **Firebase Admin**. Alternative: workflow manuale «Deploy regole Firebase» su GitHub o `firebase deploy --only firestore:rules,firestore:indexes`. Le regole negano ogni accesso diretto dal client; l'archivio via API S3 è server-side e Firebase Storage non si usa né si distribuiscono sue regole.
3. **Chiavi di servizio**: Firebase Console → Impostazioni progetto → Account di servizio → «Genera nuova chiave privata»; le tre voci del JSON vanno nelle variabili d'ambiente `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`. In alternativa, si può incollare **l'intero JSON** nella scheda `FIREBASE_ADMIN_PRIVATE_KEY`: l'app ne ricava da sola `client_email`, `private_key` e project ID (`adminCredentials()` in `src/lib/firebase/admin.ts`). Se la chiave viene scaricata nel browser dell'app e il file non si trova, generarla da Safari o da Cloud Shell. Le chiavi web (`NEXT_PUBLIC_FIREBASE_*`) vengono da Impostazioni progetto → Generali.
4. **Variabili d'ambiente dell'hosting** (vedi `.env.example`): `APP_URL`, `FIREBASE_ADMIN_PRIVATE_KEY`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `SENDGRID_API_KEY` (o `BREVO_API_KEY` o `RESEND_API_KEY`), `BOOTSTRAP_ADMIN_EMAIL` e `TELEGRAM_BOT_TOKEN` (facoltativo). I valori pubblici (Firebase web, endpoint/regione/bucket S3, progetto e service account Firebase) sono già predefiniti in `src/lib/project-defaults.ts` e si sovrascrivono solo se serve. I valori dell'archivio si inseriscono solo nelle schede dell'hosting, mai in chat o nel repository.
5. **Primo avvio**: all'avvio l'app scrive in `settings/system` i segreti interni (cron, webhook Telegram, webhook email, token email, chiavi VAPID). Controllare in Gestione → Impostazioni → Sistema che i segreti risultino generati.
6. **Primo admin**: registrarsi su `/registrati` con l'email di `BOOTSTRAP_ADMIN_EMAIL`: il ruolo Amministratore viene assegnato una sola volta **già alla registrazione** e l'accesso è automatico (si finisce direttamente in `/gestione`). L'email di verifica non è più necessaria: senza un provider email configurato il link non arriverebbe. Se si preferisce, l'email si verifica più tardi da Gestione → Sicurezza MFA.
7. **Email**: impostare il mittente in Impostazioni → Email (e il dominio verificato nel provider); inserire `SENDGRID_API_KEY`, `BREVO_API_KEY` oppure `RESEND_API_KEY` (alternative) nelle variabili d'ambiente dell'hosting. Con Resend senza dominio verificato il mittente predefinito è `onboarding@resend.dev`, che consegna solo all'indirizzo dell'account. Inviare un test da Comunicazioni.
8. **Telegram**: impostare il canale, premere «Attiva / verifica webhook Telegram», controllare che il bot sia amministratore del canale.
9. **Cron**: configurare Cloud Scheduler verso `POST {APP_URL}/api/cron/run` con `CRON_SECRET` (vedi sezione Cron); nel frattempo usare «Esegui ciclo ora» in Impostazioni → Sistema.
10. **Contenuti**: completare pagine e impostazioni sito; pubblicare le prime news/eventi.
11. **Import**: caricare il template, compilare, analizzare, correggere, importare. Verificare i certificati in attesa e approvarli.
12. **Backup**: salvare periodicamente `/api/export/completo` (NDJSON) e gli oggetti del bucket; procedura qui sotto.

## Supabase (Storage S3 attivo; Postgres/Auth/Realtime non usati dal codice)

- **Progetto**: `pedale` (`qmfvmntrvnheknutvias`, `eu-west-1`), lo stesso dell'archivio file. URL `https://qmfvmntrvnheknutvias.supabase.co`, chiave pubblicabile `sb_publishable_…` (pubblica, default in `src/lib/project-defaults.ts`).
- **Uso effettivo**: il codice usa Supabase Storage tramite API S3 (`S3_*`) per `media/`, `documents/` e `backups/`. Postgres, Auth e Realtime del progetto **non sono usati dall'app**: il login è Firebase Auth e il database è Firestore. Restano un residuo/opzione per altri progetti.
- **Codice**: `src/lib/supabase/config.ts` (legge le variabili e i default), `client.ts`, `server.ts`, `admin.ts` esistono per il controllo di salute `/api/supabase/check`; la route `src/app/auth/callback/route.ts` è un residuo per un eventuale Supabase Auth e non fa parte del flusso di login attuale.
- **Verifica**: aprire `/api/supabase/check` (solo lettura, permesso `settings.manage`): controlla che il progetto risponda (`/auth/v1/health`) e con `?table=nome&limit=3` legge alcune righe con la chiave pubblicabile (valgono le RLS). L'elenco delle tabelle richiede la chiave secret (la radice `/rest/v1/` rifiuta la chiave pubblicabile con 401) oppure `npx supabase db pull --dry-run`.
- **Variabili**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_JWKS_URL` (facoltative: URL e chiave pubblicabile hanno già i default in `src/lib/project-defaults.ts`), `SUPABASE_SECRET_KEY` (facoltativa: serve solo a `/api/supabase/check` per elencare le tabelle). In locale stanno in `.env.local` (ignorato da git e dall'immagine Docker).
- **Terminale del club** (CLI Supabase, per gestire Storage/eventuali tabelle):

  ```bash
  npm install
  npx supabase login
  npx supabase link --project-ref qmfvmntrvnheknutvias
  npx supabase db pull --dry-run     # mostra le tabelle del progetto senza scrivere
  ```

  Per una modifica al database: `npx supabase migration new <nome>`, poi `npx supabase db push --dry-run` e solo con l'ok del club `npx supabase db push --yes --remote`. Con `npx supabase config push --yes` si inviano le impostazioni di `supabase/config.toml` (Auth, bucket) e con `npx supabase functions deploy <nome>` le Edge Functions. Queste operazioni non sono usate dal flusso applicativo attuale e vanno eseguite solo su progetto di test.
- **CSP**: `connect-src` consente `https://*.supabase.co` e `wss://*.supabase.co` (Realtime).

## Archivio file (API S3)

L'archivio è qualunque servizio compatibile S3: cambiano solo i cinque valori `S3_*`, non il codice. Provider scelto: **Supabase Storage**. Il progetto `pedale` (`qmfvmntrvnheknutvias`) già provisionato per il sito si trova in West EU/Ireland (`eu-west-1`); non ricrearlo in un'altra regione senza una nuova decisione. La regione è quella del progetto e non può essere cambiata dal bucket.

- **Supabase Storage** (consigliato): nel progetto apri Storage → Buckets e crea un bucket **privato** (nessun accesso pubblico); poi Storage → S3 e genera una coppia di chiavi. I valori sono `S3_ENDPOINT=https://<ref>.storage.supabase.co/storage/v1/s3`, `S3_REGION` = regione del progetto (per il progetto «pedale»: `eu-west-1`), `S3_BUCKET` = nome del bucket, `S3_ACCESS_KEY_ID` e `S3_SECRET_ACCESS_KEY` = la coppia generata. Guida: [Supabase S3 authentication](https://supabase.com/docs/guides/storage/s3/authentication).
- **Bucket del progetto corrente**: `pedale-bellariese-files` è privato (`public = false`), con limite 50 MiB per oggetto e MIME ammessi coerenti con l'app. È nel progetto Supabase `pedale` (`qmfvmntrvnheknutvias`), West EU/Ireland (`eu-west-1`); endpoint `https://qmfvmntrvnheknutvias.storage.supabase.co/storage/v1/s3`. **Stato al 2026-12-23**: protocollo S3 attivo, coppia di chiavi creata e inserita dal club nelle variabili di Render; `/api/health` riporta `components.storage: "ok"`. Restano da provare sul vivo: upload di un'immagine, upload/download di un certificato, rifiuto di un accesso non autorizzato, riga nel registro attività.
- **La chiave S3 di Supabase è di progetto**, non di bucket: dà accesso a tutti i bucket del progetto e **bypassa le RLS**. Per questo vive solo nelle variabili d'ambiente del server e va ruotata se cambia il personale; se servisse un accesso ristretto a un bucket servirebbe un altro provider o un proxy.
- **Cloudflare R2** resta possibile con gli stessi nomi: `S3_ENDPOINT=https://<account>.eu.r2.cloudflarestorage.com`, `S3_REGION=auto`, e un token `Object Read & Write` limitato al bucket ([token R2](https://developers.cloudflare.com/r2/api/tokens/)). Richiede l'attivazione di R2 con una carta.
- I valori si inseriscono **solo** nelle variabili d'ambiente dell'hosting, mai in chat o nel repository. `S3_FORCE_PATH_STYLE` si lascia vuoto (default `true`), che è ciò che vogliono Supabase e R2.
- La pagina **Messa in esercizio** invia `HeadBucket` per verificare che le credenziali raggiungano il bucket; un controllo riuscito non dimostra che il bucket sia privato.
- `media/` è servito solo da `/api/media` per chiavi generate dal server e file immagine consentiti. `documents/` contiene certificati, documenti e file temporanei; è accessibile solo tramite `/api/documenti`, con permesso/proprietario e audit. Le chiavi legacy Firebase non vengono risolte né migrate automaticamente.
- Il client S3 dell'app disattiva i checksum flessibili che l'SDK AWS aggiunge dal 3.729 (`requestChecksumCalculation` e `responseChecksumValidation` = `WHEN_REQUIRED`): R2 risponde `NotImplemented`, Supabase non accetta `Content-MD5`, e senza quelle opzioni ogni upload fallisce. Se un upload smette di funzionare con un errore sui checksum, è tornata la configurazione predefinita dell'SDK.

## Regole di sicurezza e indici

- **Dall'app**: Impostazioni → Sistema → «Distribuisci regole e indici». Crea un ruleset Firestore collegato alla release `cloud.firestore` e crea gli indici mancanti di `firestore.indexes.json` (gli altri vengono saltati; la costruzione può richiedere qualche minuto).
- **Permessi**: servono `firebaserules.*` (ruolo **Firebase Rules Admin**) e `datastore.indexes.create` (ruolo **Cloud Datastore Index Admin**), oppure **Firebase Admin** che li comprende. Attenzione: «Firebase Rules System» **non** basta. Con un 403 l'app lo dice nel messaggio d'errore.
- **Indici a campo singolo**: le voci di `firestore.indexes.json` con un solo campo non vengono inviate all'API (Firestore crea da solo gli indici a campo singolo); per cambiarli servono i `fieldOverrides`.
- **Verifica**: Gestione → Messa in esercizio → «Esegui verifica» legge l'API Firebase Rules e confronta le regole Firestore attive con il file del repository.
- **Stato (2026-12-21)**: regole Firestore pubblicate; i **16 indici composti** di `firestore.indexes.json` sono stati creati dalla Console e risultano tutti **Abilitato**. Gli indici a campo singolo non servono nel file.
- **Nell'immagine Docker** `firestore.rules` e `firestore.indexes.json` devono stare nella radice dell'app (il `Dockerfile` li copia); altrove si può indicare la cartella con `RULES_DIR`.
- Il comando e il workflow deployano solo `firestore:rules,firestore:indexes`; l'archivio file è server-side e non usa regole Firebase Storage.

## Ambiente locale e ambiente di test (QA)

Per sviluppare o collaudare senza toccare produzione e dati reali:

1. `npm ci` (lockfile committato); copiare `.env.example` in `.env.local`
   (ignorato da git) e compilare solo con credenziali di **test**: progetto
   Firebase QA, bucket S3 QA, eventuale provider email di test e `APP_URL` della
   preview QA. Nessun segreto nel repository o nella chat.
2. Avvio locale: `npm run dev`. Controlli previsti dalla CI: `npm run typecheck`,
   `npm run test`, `npm run build`. In questo ambiente senza shell la verifica
   disponibile è il build della preview e la CI su branch.
3. Per un test operativo isolato servono: progetto Firebase QA separato (Auth +
   Firestore, service account con permessi regole/indici), bucket S3 QA privato,
   `BOOTSTRAP_ADMIN_EMAIL` di test, un mittente email di test (SendGrid/Brevo/
   Resend) o destinatario controllato, `APP_URL` QA. I passi e i casi sono in
   `docs/QA-PLAN.md`; non usare email, pagamenti o dati personali reali.
4. `firestore.rules` e `firestore.indexes.json` si distribuiscono dal pulsante
   Impostazioni → Sistema → «Distribuisci regole e indici» (o con il workflow
   GitHub); non servono regole Firebase Storage perché l'archivio è via S3.

## Ruoli e permessi

- I ruoli sono in `roles`, le assegnazioni in `user_roles`, i permessi in
  `role_permissions`; si gestiscono da Gestione → Utenti e ruoli (permesso
  `users.manage`). La separazione fra ruoli ed elenco utenti è in
  `src/lib/permissions.ts` (`ROLE_PRESETS` e chiavi permesso).
- `getSessionUser` (`src/lib/firebase/auth.ts`) legge ruoli e permessi lato
  server; `hasPermission`, `isStaff`, `requirePermission` e `requireStaffPage`
  applicano il controllo in ogni pagina/azione. La risoluzione pura è in
  `src/lib/role-permissions.ts`.
- **Configurazione assente** (nessun documento `roles` e nessuna riga
  `role_permissions` per il ruolo): si usano i default di bootstrap solo in quel
  caso. **Configurazione personalizzata valida ma vuota** (ruolo presente in
  `roles`, nessun permesso selezionato): il ruolo non ha permessi, quindi una
  revoca totale è effettiva. **Errore o risposta non valida** nella lettura di
  `role_permissions`/`roles`: comportamento fail-closed, i permessi protetti sono
  negati e le azioni rispondono con errore controllato.
- Per revocare un permesso: deselezionarlo in Gestione → Utenti e ruoli e salvare;
  l'utente lo perde al successivo caricamento della sessione. Gli
  amministratori mantengono tutti i permessi, salvo errore di lettura.
- Ogni modifica a ruoli/permessi scrive una voce in `audit_log`; il controllo non
  si basa sulla sola UI perché le Server Actions richiamano sempre
  `requirePermission`.

## Ciclo pagamento e ricevuta

1. L'operatore registra un incasso da Gestione → Tesseramenti, scheda socio,
   Eventi o Vestiario (permesso `payments.manage`). Il modulo invia importo,
   metodo, data, ricevuta facoltativa e un `request_id` di idempotenza.
2. Il server calcola il dovuto e il residuo dai dati Firestore
   (`src/lib/payment-ledger.ts`): rifiuta importi nulli/negativi, importi oltre il
   residuo, posizioni già saldate (`pagato`/`esente`/residuo zero) e pagamenti
   unici su tesseramenti con piano rate da incassare. Un acconto valido lascia lo
   stato `parziale`, il saldo esatto lo porta a `pagato`.
3. Nella stessa transazione Firestore (`recordManualPaymentTransaction` in
   `src/app/actions.ts`) vengono scritti: documento in `payments`, aggiornamento
   della posizione (`memberships`, `clothing_orders` o `event_registrations`),
   contatore `settings/receipt_counter` e documento univoco in `receipt_numbers`.
   Per le rate si usa `recordInstallmentPaymentTransaction` con lo stesso schema
   (importo preso dal piano salvato, non dal client). Un errore annulla tutta la
   transazione.
4. Il numero ricevuta, se non inserito manualmente, è il prossimo progressivo
   dell'anno secondo `settings/receipts`; un numero manuale già presente nei
   pagamenti o in `receipt_numbers` viene rifiutato. Le richieste con lo stesso
   `request_id` sono idempotenti; due richieste concorrenti vengono serializzate
   dalla transazione.
5. La ricevuta si stampa da `/gestione/pagamenti/[id]/ricevuta` o dall'area soci
   (`/area/ricevute/[id]`); l'elenco pagamenti e la scheda socio mostrano il
   numero ricevuta. Ogni incasso e assegnazione automatica ha una voce in
   `audit_log` (`pagamento.registra`, `pagamento.ricevuta-numero`).
6. Verifica di non regressione: `tests/payment-ledger.test.ts`,
   `tests/receipt-numbering.test.ts`, `tests/membership-installments.test.ts`;
   la prova con dati reali/ambiente QA è in `docs/QA-PLAN.md`.

## Backup e ripristino

- **Backup dall'app**: Impostazioni → Backup scarica uno ZIP con `data.ndjson`
  (tutte le collezioni Firestore), i file `media/` e `documents/` del bucket e
  `manifest.json` (incluso/escluso, conteggi, elenco file). I segreti di
  `settings/system` sono oscurati e non sovrascrivono quelli dell'ambiente al
  ripristino. Procedura pianificata: `settings/backup.frequency` (`off`, `daily`,
  `weekly`) eseguita dal cron, archivi in `backups/` (ultimi 7).
- **Ripristino**: `/api/backup/ripristino` con anteprima e conferma; va provato su
  una seconda installazione QA isolata, confrontando documenti per collezione e
  file rispetto al manifest, senza usare dati di produzione.
- **Backup nativo Firestore**: `gcloud firestore export gs://<bucket-backup>` o
  backup da Console come ulteriore copia; il ripristino nativo va pianificato a
  parte.
- **Esportazione dati club**: `GET /api/export/completo` (permesso
  `settings.manage`, NDJSON, segreti oscurati) è un export dati, non un backup
  completo dei file; conservarlo fuori dal provider.
- **Stato verificato**: il ripristino su installazione separata è un test manuale
  QA ancora da eseguire (`docs/QA-PLAN.md`); non dichiararlo riuscito senza
  evidenza.

## Errori, log e registro attività

- Gli errori applicativi finiscono nei log del server (stdout dell'hosting) e,
  per le azioni amministrative, in `audit_log` tramite `logAudit`
  (`src/lib/audit.ts`); la pagina Gestione → Audit (permesso `audit.read`) li
  mostra e li esporta in CSV/XLSX.
- Le pagine hanno `src/app/error.tsx` in italiano; le route API rispondono con
  codici HTTP espliciti. Per un errore di lettura dei permessi la sessione è
  fail-closed (`permissionsUnavailable`) e le operazioni protette vengono negate.
- Per indagare un problema: controllare il registro attività filtrando azione,
  operatore e data; verificare lo stato dei servizi in Impostazioni → Sistema →
  Allineamento servizi; controllare `/api/health` per Firestore e archivio.
- Non inserire segreti o dati sanitari nei log; i report CSP sono troncati e
  senza dati personali.

## Comunicazioni e code

- Coda: `message_deliveries` con stato `in_coda`. Un ciclo cron processa fino a 60 consegne; errori dopo 3 tentativi → `fallita`.
- Provider email: priorità SendGrid se `SENDGRID_API_KEY`, altrimenti Brevo se
  `BREVO_API_KEY`, altrimenti Resend se `RESEND_API_KEY`; mittente e reply-to da
  Impostazioni → Email o variabili d'ambiente. Senza chiave o mittente valido le
  consegne email falliscono e compaiono in Comunicazioni → «Consegne da controllare».
  Con Resend senza dominio verificato il mittente `onboarding@resend.dev` consegna
  solo all'indirizzo dell'account.
- Marketing: solo email, solo consensi, link di disiscrizione e header
  `List-Unsubscribe`. Per un test QA usare solo indirizzi di test e non inviare
  email reali a soci; verificare stato consegne, errore leggibile e assenza di
  duplicati.

## Cron

- Il ciclo chiama `POST {APP_URL}/api/cron/run` con header `x-cron-secret` (valore in `settings/system.cron_secret`): elabora code, promemoria di certificati/tessere/campagne, digest compleanni, pulizia dei file import, contatori scaduti e backup pianificato. Lo stesso ciclo completo si esegue dal pulsante «Esegui ciclo ora» in Impostazioni → Sistema.
- **Il job su Cloud Scheduler si crea dall'app**: Impostazioni → Sistema → «Distribuisci / aggiorna cron». Crea o aggiorna il job `pedale-cron` (regione di Firebase, default `europe-west1`) verso `/api/cron/run`, con schedule da `CRON_SCHEDULE` (default `0 * * * *`, ogni ora: minimo del piano Free) e il segreto corrente; «Aggiorna stato Function» legge lo stato reale del job (active, paused, deploy_in_corso, non_distribuita, errore). Cloud Scheduler richiede un account di fatturazione Google Cloud: se l'API non è abilitata l'errore resta visibile nella scheda Scheduler e si usa la cron di GitHub Actions.
- Servono le chiavi Admin SDK configurate e `APP_URL` impostato. Se `APP_URL` o il segreto cron cambiano, premere di nuovo «Distribuisci / aggiorna cron»: il job viene ricreato con i nuovi valori.
- Rilancio manuale: Impostazioni → Sistema → «Esegui ciclo ora». Un servizio cron esterno gratuito resta un'alternativa (con lo stesso endpoint e segreto).
- **Alternativa senza Cloud Scheduler — GitHub Actions**: `.github/workflows/cron.yml` chiama `POST {APP_URL}/api/cron/run` con `x-cron-secret` ogni ora al minuto 17 (`17 * * * *`; o a mano da «Run workflow»). In GitHub → Settings → Secrets and variables → Actions servono il secret `CRON_SECRET` (il valore mostrato in Impostazioni → Sistema, scheda «Segreto cron») e la variable `APP_URL` (per esempio `https://pedale-bellariese.onrender.com`). Su repository pubblica Actions è gratis. GitHub può ritardare la partenza e mette in pausa la pianificazione dopo 60 giorni senza attività nel repository; un commit che cambia la riga cron la riattiva. L'avvio orario lascia dormire il sito Render tra un ciclo e l'altro (le ore macchina gratuite sono condivise tra i servizi free dello spazio di lavoro) e il controllo «Cron» della Messa in esercizio resta pronto perché considera fresco l'ultimo ciclo entro 12 ore (`cronRunFresh`), e anche l'allineamento servizi considera allineato il cron quando il ciclo esterno è entro la finestra, anche se Cloud Scheduler è in errore o non configurato. Per tornare più frequente (e tenere il sito sempre sveglio) basta rimettere `*/10 * * * *` nella riga cron. Anche **cron-job.org** è un'alternativa senza codice: job `POST` verso lo stesso URL con l'header `x-cron-secret`.
- **Tenere sveglio il sito — GitHub Actions**: `.github/workflows/keepalive.yml` chiama `GET {APP_URL}/api/ping` ogni 5 minuti (`*/5 * * * *`; o a mano da «Run workflow»). Usa la stessa variable `APP_URL` del cron e non richiede secret, registrazioni o API key: il servizio Render Free si spegne dopo 15 minuti senza richieste, quindi un ping ogni 5 minuti lo tiene su. Anche qui GitHub può ritardare la partenza e mette in pausa la pianificazione dopo 60 giorni senza attività nel repository; un commit che cambia il file la riattiva. Tenere il sito sempre sveglio consuma quasi tutte le 750 ore macchina mensili gratuite dello spazio di lavoro Render (condivise tra i servizi free).
- Il ciclo rimuove anche i file temporanei delle analisi import più vecchi di 7 giorni e i contatori di rate limiting scaduti da oltre un giorno.

## Telegram

- Token bot: @BotFather → `TELEGRAM_BOT_TOKEN`.
- Webhook: `POST https://api.telegram.org/bot<TOKEN>/setWebhook` con `secret_token` = `settings.system.telegram_webhook_secret` (fatto dall'app con «Attiva / verifica webhook Telegram»).
- Collegamento soci: Area soci → Preferenze → genera codice → inviare `/start CODICE` al bot.
- Canale: bot amministratore del canale, ID canale (es. `-100…`) in Impostazioni → Telegram.

## Webhook email (SendGrid/Brevo)

- Segreto: `settings/system.brevo_webhook_secret` (condiviso con `sendgrid_webhook_secret`), generato dal bootstrap.
- URL: `{APP_URL}/api/webhooks/brevo?token={brevo_webhook_secret}` (visibile in Impostazioni → Sistema). La stessa route accetta anche gli eventi SendGrid (`bounce`, `blocked`, `spamreport`, `unsubscribe`, … normalizzati).
- Eventi: rimbalzi duri, spam, bloccati ed email non valide disiscrivono dalla mailing list, disattivano il consenso marketing del socio e segnano le consegne come fallite; rimbalzi soft/deferrals annotano l'errore senza disiscrivere.
- Ogni evento è registrato nel registro attività con attore «Webhook email».

## Push web

- Chiavi VAPID generate dal bootstrap in `settings/system`; la chiave pubblica è passata a `PushSetup`, la privata resta nel server.
- I soci attivano il push da Area soci → Preferenze (serve HTTPS e, su iOS, PWA installata dalla schermata Home).
- Endpoint 404/410 vengono disattivati automaticamente.

## Allineamento servizi

Impostazioni → Sistema → **Allineamento servizi** (`#allineamento`) confronta i segreti/configurazione del sito con i servizi collegati (Firebase, cron, webhook Telegram, webhook email, chiavi VAPID) e permette di riallinearli senza passaggi manuali.

- «Verifica ora» (`/gestione/impostazioni?verifica=1`) interroga i servizi reali senza modificare nulla: `getWebhookInfo` per Telegram e l'elenco dei webhook per l'email.
- «Allinea tutti i servizi» (conferma `RIGENERA`) genera i segreti mancanti, prepara il cron, reimposta il webhook Telegram e crea/aggiorna il webhook email via API, conservando gli eventi già sottoscritti.
- All'avvio del server (`src/instrumentation.ts`) un riallineamento automatico in background aggiorna segreti mancanti e webhook, al massimo una volta ogni 6 ore (`settings/system.services_synced_at`).

## Rotazione dei segreti

Impostazioni → Sistema → **Segreti di sistema**. Per ogni segreto bisogna scrivere `RIGENERA` nel campo di conferma e premere «Rigenera»; l'operazione è irreversibile e viene registrata nel registro attività (`sistema.segreto-ruotato`).

| Segreto | Cosa cambia | Cosa si invalida |
| --- | --- | --- |
| `cron_secret` | Nuovo header `x-cron-secret` atteso da `/api/cron/run`; va aggiornato anche nel job di Cloud Scheduler. | Nulla di visibile: i link di disiscrizione già inviati restano validi (firma separata). |
| `telegram_webhook_secret` | Nuovo `secret_token` di `setWebhook`; se il token bot è presente l'app riconfigura il webhook. | Il vecchio webhook: finché non viene riconfigurato, Telegram riceve 401. Se `TELEGRAM_BOT_TOKEN` manca, va rifatto a mano. |
| `brevo_webhook_secret` | Nuovo token nel nuovo URL `/api/webhooks/brevo?token=…` (aggiorna anche `sendgrid_webhook_secret`). | Il vecchio URL: il servizio email riceve 401 finché non si aggiorna l'URL nel pannello. L'app lo fa da sola se la chiave API è valida, altrimenti va incollato a mano. |
| `vapid_*` | **Non rigenerabile da UI** (sola lettura). | Tutte le sottoscrizioni push: i soci dovrebbero riattivare il push. Si fa solo su un progetto nuovo. |
| `checkin_secret` | **Generato dal bootstrap** (nessun pulsante di rotazione). Firma il link personale del QR di check-in. | I QR personali già salvati o mostrati: nell'area soci il QR si rigenera da solo con la firma nuova. |

Dopo una rotazione: inviare un messaggio di prova al bot Telegram e controllare nel pannello email che l'URL del webhook sia quello nuovo.

## Content-Security-Policy

- La CSP è generata a ogni richiesta in `src/proxy.ts`, con nonce; l'header si chiama `Content-Security-Policy-Report-Only` fino a quando `CSP_MODE` non vale `enforce`.
- Le violazioni in modalità `report-only` non bloccano nulla: il browser le invia a `POST /api/csp-report`, che le scrive in log (troncate, senza dati personali).
- Dopo la verifica in preview con zero violazioni reali, impostare `CSP_MODE=enforce` fra le variabili d'ambiente dell'hosting, ridistribuire e ripetere lo smoke test.

## MFA TOTP operatori

- Attivazione: l'operatore accede e apre Gestione → Sicurezza MFA. Serve l'email verificata (dalla stessa pagina si può inviare di nuovo il link di verifica); poi «Genera configurazione TOTP», inserisce il segreto nell'app di autenticazione (Google Authenticator, Authy, 1Password…) e conferma il primo codice a 6 cifre.
- I codici di recupero vengono mostrati una sola volta: vanno salvati subito. Si possono rigenerare dalla stessa pagina (i vecchi smettono di funzionare).
- Login: dopo email e password, se la MFA è attiva si apre `/mfa`; si inserisce il codice TOTP a 6 cifre oppure un codice di recupero monouso. Limite: 10 tentativi ogni 10 minuti.
- Disattivazione: dalla pagina Sicurezza MFA con conferma `DISATTIVA`. Ogni attivazione, disattivazione e rigenerazione è nel registro attività.
- Lo stato MFA è salvato in Firestore (`users/{uid}.mfa`).

## Sicurezza e privacy

- Certificati, documenti e file temporanei: chiavi private nel namespace `documents/`; download solo via `/api/documenti` con controllo proprietario/permesso e audit. Media: namespace `media/`, proxy pubblico limitato a immagini generate dal server.
- Consensi: `email_marketing` separato dalle email di servizio; iscrizione mailing pubblica con doppio opt-in.
- Diritti interessati: il socio scarica i propri dati da Area soci → Profilo (`/api/export/socio`) oppure la segreteria da Gestione → Scheda socio → «Esporta dati socio». L'anonimizzazione da Gestione → Scheda socio elimina file, certificati, documenti e account, azzera l'anagrafica, disiscrive la mailing list e conserva solo i movimenti contabili non identificativi; è irreversibile e richiede di digitare `ANONIMIZZA`.
- Rate limiting: login 10 tentativi/10 minuti per IP+email, verifica MFA 10/10 minuti, registrazione e recupero password 5/ora, contatti e mailing 5 per 30/60 minuti. Il contatore è condiviso nella collezione `rate_limits` di Firestore (se Firestore non risponde si usa un contatore in memoria per istanza); le righe scadute da oltre un giorno le rimuove il cron.

## Problemi comuni

| Sintomo | Causa probabile | Rimedio |
| --- | --- | --- |
| Login fallisce / backend non configurato | mancano le chiavi `NEXT_PUBLIC_FIREBASE_*` o `FIREBASE_ADMIN_*` | inserire le variabili d'ambiente e riavviare/ridistribuire |
| Login: «Accesso con email e password non abilitato» | provider email/password non attivo | Firebase Console → Authentication → Sign-in method → Email/Password |
| Email di verifica non arriva | chiave del provider email o mittente non verificati | configurare chiave e mittente, controllare lo spam |
| Le email non partono | chiave del provider email o mittente mancante | configurare chiave e mittente; inviare test da Comunicazioni |
| Collezioni Firestore «senza documenti» in verifica | credenziali Admin di un altro progetto, o Firestore non creato | controllare `FIREBASE_ADMIN_PROJECT_ID`; creare il database Firestore nella regione scelta |
| Regole Firestore non applicate | deploy delle regole non eseguito | `firebase deploy --only firestore:rules,firestore:indexes` o workflow GitHub |
| Push non disponibile su iPhone | sito aperto in Safari, non installato | Aggiungi alla schermata Home (iOS 16.4+) e riapri da lì |
| Consegne Telegram fallite | socio non collegato o token mancante | collegare Telegram da Preferenze; verificare token |
| Import: file non trovati | nomi file nello ZIP diversi dal foglio | usare gli stessi nomi (case-insensitive) |
| Import: «file dell'analisi non più disponibili» | file temporanei rimossi o lotto già confermato | ricaricare i file e rilanciare l'analisi |
| Webhook email 401 | token URL diverso da `settings.system.brevo_webhook_secret` | rigenerare/copiare l'URL da Impostazioni → Sistema |
| Violazioni CSP in console o in `/api/csp-report` | risorsa non consentita dalla policy | leggere `violated-directive` e `blocked-uri`; usare le immagini del bucket media o spostare lo stile nel CSS. In emergenza si torna a `CSP_MODE=report-only` |
| Export dati 404 | account senza scheda socio collegata | usare l'export da Gestione → Scheda socio |

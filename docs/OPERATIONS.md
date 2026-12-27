# Operazioni

## Hosting attuale (2026-12-27)

Il sito gira come servizio web Docker definito in `render.yaml` (Render, piano Free, `branch: main`, healthcheck `/api/health`); l'URL pubblico è in `APP_URL`. Le variabili d'ambiente si impostano nella dashboard del servizio (`sync: false`: mai nel repository): `APP_URL`, `FIREBASE_ADMIN_PRIVATE_KEY` (anche l'intero JSON), `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `SENDGRID_API_KEY` (oppure `BREVO_API_KEY` o `RESEND_API_KEY`, alternative), `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET` (facoltative). `SUPABASE_SECRET_KEY` è facoltativa e serve solo a `/api/supabase/check` per elencare le tabelle dello scaffold Supabase; `BOOTSTRAP_ADMIN_EMAIL` serve alla prima registrazione dell'amministratore. I valori pubblici (config web Firebase, endpoint/regione/bucket S3, URL e chiave pubblicabile Supabase) sono default in `src/lib/project-defaults.ts`. Il piano Free spegne il servizio con l'inattività: la prima visita può richiedere ~50 s. Architettura completa e verifica manuale aperta: `docs/ARCHITECTURE.md` e `docs/STATUS.md`.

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
9. **Cron**: il workflow GitHub Actions `.github/workflows/cron.yml` chiama `POST {APP_URL}/api/cron/run` con `x-cron-secret` ogni ora al minuto 17; in alternativa configura Cloud Scheduler verso lo stesso endpoint con `CRON_SECRET` (vedi sezione Cron); nel frattempo usare «Esegui ciclo ora» in Impostazioni → Sistema.
10. **Contenuti**: completare pagine e impostazioni sito; pubblicare le prime news/eventi.
11. **Import**: caricare il template, compilare, analizzare, correggere, importare. Verificare i certificati in attesa e approvarli.
12. **Backup**: scaricare il backup completo da Impostazioni → Backup (ZIP con dati NDJSON, file del bucket e manifest), pianificarlo con il cron (gli archivi restano in `backups/`, ultimi 7) o ripristinare da ZIP; `/api/export/completo` resta disponibile per il solo NDJSON.

## Supabase (Postgres, Auth, Realtime, Edge Functions) — scaffold non usato per i dati del club

- **Progetto**: progetto Supabase in regione UE, lo stesso dell'archivio file; URL e chiave pubblicabile sono valori pubblici predefiniti in `src/lib/project-defaults.ts` e sovrascrivibili da ambiente. I dati del club restano su Firestore; il login resta Firebase.
- **Codice**: `src/lib/supabase/config.ts` (legge le variabili e i default), `client.ts` (browser, chiave pubblicabile), `server.ts` (cookie di sessione, pagine e Server Action), `admin.ts` (chiave secret, solo server, bypassa le RLS). `src/app/auth/callback/route.ts` serve solo se in futuro si attiva anche Supabase Auth.
- **Verifica**: aprire `/api/supabase/check` (solo lettura, permesso `settings.manage`): controlla che il progetto risponda (`/auth/v1/health`) e con `?table=nome&limit=3` legge alcune righe con la chiave pubblicabile (valgono le RLS). L'elenco delle tabelle richiede la chiave secret (la radice `/rest/v1/` rifiuta la chiave pubblicabile con 401) oppure `npx supabase db pull --dry-run`.
- **Variabili**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_JWKS_URL` (facoltative: URL e chiave pubblicabile hanno già i default in `src/lib/project-defaults.ts`), `SUPABASE_SECRET_KEY` (facoltativa: serve solo a `/api/supabase/check` per elencare le tabelle). In locale stanno in `.env.local` (ignorato da git e dall'immagine Docker).
- **CLI Supabase** (solo se si decide di usare il progetto dati):

  ```bash
  npm install
  npx supabase login
  npx supabase link --project-ref <project-ref>
  npx supabase db pull --dry-run     # mostra le tabelle del progetto senza scrivere
  ```

  Per una modifica al database: `npx supabase migration new <nome>`, poi `npx supabase db push --dry-run` e solo con l'ok del club `npx supabase db push --yes --remote`. Con `npx supabase config push --yes` si inviano le impostazioni di `supabase/config.toml` (Auth, bucket) e con `npx supabase functions deploy <nome>` le Edge Functions.
- **CSP**: `connect-src` consente `https://*.supabase.co` e `wss://*.supabase.co` (Realtime), anche se oggi il backend dati del club è Firestore.

## Archivio file (API S3)

L'archivio è qualunque servizio compatibile S3: cambiano solo i valori `S3_*`, non il codice. Provider scelto: **Supabase Storage**, bucket privato in regione UE; endpoint, regione e bucket hanno valori predefiniti pubblici in `src/lib/project-defaults.ts` e sono sovrascrivibili da ambiente. Non cambiare regione/provider senza una decisione esplicita.

- **Supabase Storage** (consigliato): nel progetto apri Storage → Buckets e crea un bucket **privato** (nessun accesso pubblico); poi Storage → S3 e genera una coppia di chiavi. I valori sono `S3_ENDPOINT=<endpoint S3 del progetto>`, `S3_REGION` = regione del progetto, `S3_BUCKET` = nome del bucket, `S3_ACCESS_KEY_ID` e `S3_SECRET_ACCESS_KEY` = la coppia generata. Guida: [Supabase S3 authentication](https://supabase.com/docs/guides/storage/s3/authentication).
- **Bucket corrente**: bucket privato (`public = false`), con limite 50 MiB per oggetto e MIME ammessi coerenti con l'app; si chiama con i default di `STORAGE_DEFAULTS`. La prova archivio in Messa in esercizio (upload/download media, documento privato, 401 senza sessione, audit) è stata eseguita il 2026-12-23; lo stato delle verifiche successive è in `docs/STATUS.md` §4.
- **La chiave S3 di Supabase è di progetto**, non di bucket: dà accesso a tutti i bucket del progetto e **bypassa le RLS**. Per questo vive solo nelle variabili d'ambiente del server e va ruotata se cambia il personale; se servisse un accesso ristretto a un bucket servirebbe un altro provider o un proxy.
- **Cloudflare R2** resta possibile con gli stessi nomi: `S3_ENDPOINT=<endpoint R2>`, `S3_REGION=auto`, e un token `Object Read & Write` limitato al bucket ([token R2](https://developers.cloudflare.com/r2/api/tokens/)). Richiede l'attivazione di R2 con una carta.
- I valori si inseriscono **solo** nelle variabili d'ambiente dell'hosting, mai in chat o nel repository. `S3_FORCE_PATH_STYLE` si lascia vuoto (default `true`), che è ciò che vogliono Supabase e R2.
- La pagina **Messa in esercizio** invia `HeadBucket` per verificare che le credenziali raggiungano il bucket; un controllo riuscito non dimostra che il bucket sia privato.
- `media/` è servito solo da `/api/media` per chiavi generate dal server e file immagine consentiti. `documents/` contiene certificati, documenti e file temporanei; è accessibile solo tramite `/api/documenti`, con permesso/proprietario e audit. `backups/` contiene gli archivi pianificati e si scarica da `/api/backup?ultimo=1`. Le chiavi legacy Firebase non vengono risolte né migrate automaticamente.
- Il client S3 dell'app disattiva i checksum flessibili che l'SDK AWS aggiunge dal 3.729 (`requestChecksumCalculation` e `responseChecksumValidation` = `WHEN_REQUIRED`): R2 risponde `NotImplemented`, Supabase non accetta `Content-MD5`, e senza quelle opzioni ogni upload fallisce. Se un upload smette di funzionare con un errore sui checksum, è tornata la configurazione predefinita dell'SDK.

## Regole di sicurezza e indici

- **Dall'app**: Impostazioni → Sistema → «Distribuisci regole e indici». Crea un ruleset Firestore collegato alla release `cloud.firestore` e crea gli indici mancanti di `firestore.indexes.json` (gli altri vengono saltati; la costruzione può richiedere qualche minuto).
- **Permessi**: servono `firebaserules.*` (ruolo **Firebase Rules Admin**) e `datastore.indexes.create` (ruolo **Cloud Datastore Index Admin**), oppure **Firebase Admin** che li comprende. Attenzione: «Firebase Rules System» **non** basta. Con un 403 l'app lo dice nel messaggio d'errore.
- **Indici a campo singolo**: le voci di `firestore.indexes.json` con un solo campo non vengono inviate all'API (Firestore crea da solo gli indici a campo singolo); per cambiarli servono i `fieldOverrides`.
- **Verifica**: Gestione → Messa in esercizio → «Esegui verifica» legge l'API Firebase Rules e confronta le regole Firestore attive con il file del repository.
- **Stato (2026-12-21)**: regole Firestore pubblicate; i **16 indici composti** di `firestore.indexes.json` sono stati creati dalla Console e risultano tutti **Abilitato**. Gli indici a campo singolo non servono nel file.
- **Nell'immagine Docker** `firestore.rules` e `firestore.indexes.json` devono stare nella radice dell'app (il `Dockerfile` li copia); altrove si può indicare la cartella con `RULES_DIR`.
- Il comando e il workflow deployano solo `firestore:rules,firestore:indexes`; l'archivio file è server-side e non usa regole Firebase Storage.

## Backup e ripristino

- **Backup integrato**: Gestione → Impostazioni → Backup scarica lo ZIP completo (`manifest.json`, `data.ndjson` di tutte le collezioni con segreti oscurati, file `media/` e `documents/`), registra l'esito in `settings/system` e mostra l'ultimo backup riuscito anche in Messa in esercizio.
- **Pianificazione**: in Impostazioni → Backup si sceglie `off`, `daily` o `weekly`; il cron salva lo ZIP in `backups/` sul bucket S3 e conserva gli ultimi 7 archivi. `GET /api/backup?ultimo=1` scarica l'ultimo pianificato.
- **Ripristino**: `POST /api/backup/ripristino` (permesso `settings.manage`, conferma `RIPRISTINA`) ripristina dati e/o file; i segreti correnti di `settings/system` vengono preservati e le collezioni/chiavi sconosciute saltate con avvisi. Provare sempre il ripristino su ambiente isolato prima dei dati reali (vedi `docs/STATUS.md` §4).
- **Esclusioni**: account Firebase Authentication, segreti e variabili d'ambiente correnti, regole/indici (versionati nel repository), backup pianificati precedenti e file legacy Firebase Storage.
- **Export NDJSON**: `GET /api/export/completo` (permesso `settings.manage`, segreti oscurati) resta disponibile per consultazione/migrazione dei soli dati; un backup gestito Firestore con `gcloud firestore export` è un'alternativa facoltativa non configurata dall'app.

## Comunicazioni e code

- Coda: `message_deliveries` con stato `in_coda`. Un ciclo cron processa fino a 60 consegne; errori dopo 3 tentativi → `fallita`.
- Se la chiave del provider email (`SENDGRID_API_KEY`, `BREVO_API_KEY` o `RESEND_API_KEY`) o il mittente mancano, le consegne email falliscono e compaiono in Comunicazioni → «Consegne da controllare».
- Marketing: solo email, solo consensi, link di disiscrizione e header `List-Unsubscribe`.

## Cron

- Il ciclo chiama `POST {APP_URL}/api/cron/run` con header `x-cron-secret` (valore in `settings/system.cron_secret`): elabora code, promemoria di certificati/tessere/campagne, digest compleanni, pulizia dei file import, contatori scaduti e backup pianificato. Lo stesso ciclo completo si esegue dal pulsante «Esegui ciclo ora» in Impostazioni → Sistema.
- **Il job su Cloud Scheduler si crea dall'app**: Impostazioni → Sistema → «Distribuisci / aggiorna cron». Crea o aggiorna il job `pedale-cron` (regione di Firebase, default `europe-west1`) verso `/api/cron/run`, con schedule da `CRON_SCHEDULE` (default `0 * * * *`, ogni ora: minimo del piano Free) e il segreto corrente; «Aggiorna stato Scheduler» legge lo stato reale del job (active, paused, deploy_in_corso, non_distribuita, errore). Cloud Scheduler richiede un account di fatturazione Google Cloud: se l'API non è abilitata l'errore resta visibile nella scheda Scheduler e si usa la cron di GitHub Actions.
- Servono le chiavi Admin SDK configurate e `APP_URL` impostato. Se `APP_URL` o il segreto cron cambiano, premere di nuovo «Distribuisci / aggiorna cron»: il job viene ricreato con i nuovi valori.
- Rilancio manuale: Impostazioni → Sistema → «Esegui ciclo ora». Un servizio cron esterno gratuito resta un'alternativa (con lo stesso endpoint e segreto).
- **Alternativa senza Cloud Scheduler — GitHub Actions**: `.github/workflows/cron.yml` chiama `POST {APP_URL}/api/cron/run` con `x-cron-secret` ogni ora al minuto 17 (`17 * * * *`; o a mano da «Run workflow»). In GitHub → Settings → Secrets and variables → Actions servono il secret `CRON_SECRET` (il valore mostrato in Impostazioni → Sistema, scheda «Segreto cron») e la variable `APP_URL` (l'URL pubblico del sito). Su repository pubblica Actions è gratis. GitHub può ritardare la partenza e mette in pausa la pianificazione dopo 60 giorni senza attività nel repository; un commit che cambia la riga cron la riattiva. L'avvio orario lascia dormire il sito Render tra un ciclo e l'altro (le ore macchina gratuite sono condivise tra i servizi free dello spazio di lavoro) e il controllo «Cron» della Messa in esercizio resta pronto perché considera fresco l'ultimo ciclo entro 12 ore (`cronRunFresh`), e anche l'allineamento servizi considera allineato il cron quando il ciclo esterno è entro la finestra, anche se Cloud Scheduler è in errore o non configurato. Per tornare più frequente (e tenere il sito sempre sveglio) basta rimettere `*/10 * * * *` nella riga cron. Anche **cron-job.org** è un'alternativa senza codice: job `POST` verso lo stesso URL con l'header `x-cron-secret`.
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

## Pagamenti online (Stripe Checkout)

- **Chiavi**: solo variabili d'ambiente dell'hosting, mai nel repository: `STRIPE_SECRET_KEY` (Stripe → Developers → API keys, chiave segreta `sk_live_…` o di test `sk_test_…`) e `STRIPE_WEBHOOK_SECRET` (segreto di firma dell'endpoint webhook, `whsec_…`).
- **Webhook**: in Stripe → Developers → Webhooks aggiungere l'endpoint `{APP_URL}/api/webhooks/stripe` con gli eventi `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` e `checkout.session.expired`. La firma viene verificata lato server con `STRIPE_WEBHOOK_SECRET` (HMAC-SHA256, tolleranza 300 secondi); senza chiave il webhook risponde 503 con messaggio chiaro.
- **Abilitazione**: in Gestione → Impostazioni → Stripe si spunta «Abilita i pagamenti online con Stripe» (`settings/stripe.enabled`). La scheda mostra se `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET` sono presenti e l'URL da incollare in Stripe; se manca una chiave i pagamenti online restano spenti e la pagina di pagamento lo dice chiaramente (in area soci con un avviso, in Impostazioni con il nome della variabile mancante).
- **Dove si paga**: dall'area soci (Tesseramento → «Paga online» sulla quota o sulla prossima rata; Vestiario → «Paga online» su un ordine non pagato) oppure da un link firmato `/pagamento?token=…` generato dalla scheda socio o dall'area soci (riquadro «Link di pagamento»). Il token contiene solo tipo e id del tesseramento o dell'ordine ed è firmato con un segreto derivato da `settings/system.checkin_secret`.
- **Flusso**: il server crea una sessione Stripe Checkout (modalità `payment`, EUR, importo letto dal tesseramento o dall'ordine, mai dal client) e reindirizza a Stripe. Il ritorno positivo o annullato passa da `/pagamento` con messaggio dedicato; pagamento annullato non addebita nulla.
- **Webhook idempotente**: alla conferma Stripe invia `checkout.session.completed` (o `async_payment_succeeded`). Il webhook registra il pagamento in `payments` con id deterministico `stripe_<sessionId>` (se esiste già risponde 200 senza duplicare), assegna il numero ricevuta nella stessa transazione, aggiorna il tesseramento (quota pagata, rata pagata o saldo) o l'ordine (`paymentStatus: "pagato"`) e scrive `pagamento.stripe` (più `pagamento.ricevuta-numero`) nel registro attività. Gli eventi `checkout.session.async_payment_failed` e `checkout.session.expired` vengono annotati nel registro attività senza modificare lo stato del dovuto.
- **Metodo e 730**: il pagamento ha `method: "stripe"`, mostrato come «Stripe» nelle ricevute e nei riepiloghi; è considerato tracciabile nella certificazione 730.
- **Prova**: con le chiavi di test di Stripe (`sk_test_…`, carte di prova 4242…) si può verificare tutto senza addebiti reali. Prima di attivare in produzione impostare le chiavi live e registrare l'URL pubblico del webhook in Stripe.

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
| Pagamento online non disponibile | Stripe non abilitato in Impostazioni o manca `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | impostare le variabili nell'hosting e abilitare Stripe in Impostazioni → Stripe |
| Webhook Stripe 400 | firma non valida o `STRIPE_WEBHOOK_SECRET` diverso da quello dell'endpoint | copiare il signing secret dell'endpoint in `STRIPE_WEBHOOK_SECRET` e ridistribuire |
| Violazioni CSP in console o in `/api/csp-report` | risorsa non consentita dalla policy | leggere `violated-directive` e `blocked-uri`; usare le immagini del bucket media o spostare lo stile nel CSS. In emergenza si torna a `CSP_MODE=report-only` |
| Export dati 404 | account senza scheda socio collegata | usare l'export da Gestione → Scheda socio |

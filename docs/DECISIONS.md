# Decisioni tecniche (ADR sintetici)

Documento aggiornato al **2026-12-27** in coerenza con `docs/ARCHITECTURE.md`. Le decisioni storiche della fase Appwrite sono superate dalla migrazione descritta in `docs/STATUS.md` e nel registro Git.

## 1. Supabase per autenticazione, database Supabase e scheduler; S3 per i file

**Scelta**: Supabase Authentication (email/password), Cloud database Supabase e API Cloud Scheduler per lo scheduler; archivio oggetti compatibile S3 (provider corrente Supabase Storage, bucket privato in regione UE) per media, documenti e backup.
**Perché**: autenticazione e database gestiti con SDK maturi e regole deny-by-default, storage indipendente dal provider e senza legare l'app a Supabase Storage; Supabase Storage offre un piano gratuito senza carta ed è raggiungibile con AWS SDK.
**Conseguenze**: i file Supabase Storage preesistenti non sono migrati automaticamente e non sono serviti dal proxy; il cambio di provider S3 o progetto Supabase si fa da variabili d'ambiente. Cloud Scheduler richiede fatturazione Google Cloud, quindi resta disponibile il cron GitHub Actions.

## 2. Tutto il traffico dati passa dal server Next.js

**Scelta**: pagine e Server Actions leggono/scrivono database Supabase solo con Supabase Admin SDK; il browser non usa database Supabase direttamente. Le regole database Supabase negano ogni accesso client (`allow read, write: if false`).
**Perché**: protegge le credenziali, centralizza RBAC e regole di business, evita di duplicare policy a livello di documento e rende obbligatorio l'audit server-side.
**Conseguenze**: più carico sul server e chiave privata Supabase da trattare come segreto critico; ogni accesso client diretto a database Supabase fallisce finché non si cambiano le regole.

## 3. Sessione con cookie HttpOnly e RBAC applicativo fail-closed

**Scelta**: login con Identity Toolkit REST lato server, conversione dell'idToken in session cookie `fb_session` HttpOnly/SameSite Lax tramite Admin SDK; ruoli e permessi in `roles`, `role_permissions`, `user_roles`, risolti a ogni richiesta con preset solo come fallback; errore o timeout nella lettura nega i permessi protetti.
**Perché**: il browser non conserva token in memoria e le decisioni di autorizzazione restano in un unico punto; la revoca dei permessi è efficace senza ricreare sessioni.
**Conseguenze**: ogni pagina/azione deve usare `requireStaffPage`/`requirePermission`; l'email verificata non è più requisito per il primo admin o per la MFA, mentre i domini del sito vanno aggiunti ai domini autorizzati Supabase.

## 4. Primo amministratore e MFA TOTP applicativa

**Scelta**: il ruolo `admin` viene assegnato una sola volta all'email in `BOOTSTRAP_ADMIN_EMAIL` se non esistono altri admin, già alla registrazione. MFA TOTP e codici di recupero sono gestiti dall'app (`src/lib/mfa.ts`) e salvati in `users/{uid}.mfa`, con sfida `/mfa` e rate limit.
**Perché**: non dipende da servizi esterni di MFA e consente di attivare la MFA anche senza email verificata; i codici di recupero restano sotto controllo del club.
**Conseguenze**: il segreto TOTP e i codici di recupero sono dati sensibili in database Supabase; l'email resta un canale di notifica, non un secondo fattore obbligatorio.

## 5. Schema database Supabase nel codice e deploy degli indici dall'app

**Scelta**: `src/lib/data/collections.ts` e `docs/DATA_MODEL.md` sono la fonte di verità; `supabase/migrations (RLS)` e `supabase/migrations (indici)` sono versionati. Regole e indici mancanti si distribuiscono dall'app con le credenziali Admin (API Supabase Rules/database Supabase) oppure dal workflow manuale `deploy-rules.yml`.
**Perché**: evita credenziali GitHub obbligatorie e rende replicabile la configurazione del progetto; database Supabase crea automaticamente le collezioni al primo documento e gli indici a campo singolo.
**Conseguenze**: al service account servono i ruoli Supabase Rules Admin e Cloud Datastore Index Admin; le modifiche distruttive a campi/collezioni richiedono backup e procedura esplicita.

## 6. Pagamenti manuali atomici e Stripe opzionale

**Scelta**: gli incassi manuali calcolano il residuo autorevole sul server, aggiornano pagamento e destinazione in un'unica transazione database Supabase, usano idempotenza (`admin_<chiaveRichiesta>`) e numerazione ricevute con vincolo persistente `receipt_claims` e retry su collisione. Stripe Checkout è un'opzione lato server (API REST) con webhook firmato e idempotente.
**Perché**: evita doppi incassi, importi inventati dal client, ricevute duplicate e dipendenze da un PSP quando il club incassa ancora con bonifico/POS/contanti.
**Conseguenze**: Stripe resta spento finché non ci sono chiavi e `settings/stripe.enabled`; le ricevute sono stampe HTML/CSS A4, non PDF generati; le ricevute già emesse non vengono rinominate.

## 7. Comunicazioni in coda con provider email alternativi

**Scelta**: tutte le comunicazioni passano da `src/lib/notifications.ts` e dalla coda database Supabase `messages`/`message_deliveries`; provider email in ordine SendGrid → Brevo; Telegram Bot API (bot personale e canale) e Web Push VAPID standard; centro notifiche in-app. Il marketing è solo email con consenso e link di disiscrizione firmato.
**Perché**: un'unica coda con claim atomici e retry evita invii duplicati, separa il contenuto dal provider e permette di cambiare provider con variabili d'ambiente.
**Conseguenze**: servono chiavi e mittente verificato per consegnare ai soci; Telegram e webhook email richiedono configurazione/allineamento; il push iOS richiede PWA installata.

## 8. Scheduler gratuito con GitHub Actions e Cloud Scheduler opzionale

**Scelta**: un unico endpoint `POST /api/cron/run` protetto da `x-cron-secret` esegue il ciclo completo (messaggi programmati, promemoria, coda, pulizie, backup pianificato). Lo chiamano il workflow GitHub Actions `cron.yml` e, se disponibile, un job Cloud Scheduler creato via API; `keepalive.yml` chiama `/api/ping`.
**Perché**: GitHub Actions è gratuito sul repository e non richiede fatturazione Google; Cloud Scheduler resta pronto per chi attiva il piano con fatturazione.
**Conseguenze**: GitHub può ritardare/sospendere le pianificazioni e il keepalive consuma ore macchina del piano Free dell'hosting; il ciclo è eseguibile a mano da Impostazioni → Sistema.

## 9. Backup applicativo completo e ripristino guidato

**Scelta**: backup ZIP con `manifest.json`, `data.ndjson` di tutte le collezioni (segreti oscurati) e file `media/`/`documents/`; pianificazione dal cron in `backups/` con ritenzione ultimi 7; ripristino guidato con conferma `RIPRISTINA` che preserva i segreti correnti. Resta anche l'export completo NDJSON.
**Perché**: il piano gratuito non garantisce backup automatici gestiti e il club deve poter scaricare e ripristinare dati e file con una procedura controllata.
**Conseguenze**: gli account Supabase Authentication non sono inclusi e vanno ricreati/migrati a parte; i file legacy Supabase Storage non sono inclusi; il ripristino va provato in ambiente isolato prima di usarlo su dati reali.

## 10. Rate limiting condiviso su database Supabase

**Scelta**: contatori per chiave hash in `rate_limits`, aggiornati in transazione, con ripiego in memoria per istanza se database Supabase non risponde; pulizia delle righe scadute nel cron.
**Perché**: protegge login, registrazione, recupero password, moduli pubblici e webhook anche con più istanze, senza dipendenze esterne e senza salvare email/IP in chiaro.
**Conseguenze**: se database Supabase non è raggiungibile il limite torna per istanza; la finestra è fissa, non scorrevole.

## 11. GDPR: export, anonimizzazione e documenti sanitari privati

**Scelta**: export JSON dei dati del socio e anonimizzazione irreversibile dalla scheda socio (elimina file, certificati, documenti e account Auth, disiscrive la mailing list, conserva solo movimenti contabili non identificativi). Certificati e documenti stanno solo in `documents/` privato e si scaricano via `/api/documenti` con controllo proprietario/permesso e audit.
**Perché**: soddisfa accesso e cancellazione senza perdere la riconciliazione contabile e senza esporre dati sanitari.
**Conseguenze**: l'anonimizzazione richiede conferma digitata e non è annullabile; i file legacy Supabase Storage non sono raggiungibili dal proxy.

## 12. Sicurezza HTTP con CSP a nonce e header di base

**Scelta**: `src/proxy.ts` genera un nonce per richiesta e l'header CSP (`CSP_MODE=report-only` di default, `enforce` per bloccare), con collector `/api/csp-report`; `next.config.ts` imposta X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy e HSTS.
**Perché**: `script-src` stretto senza `'unsafe-inline'`; il doppio stadio permette di osservare violazioni reali prima di bloccare.
**Conseguenze**: la CSP richiede rendering dinamico; il passaggio a `enforce` va fatto solo dopo una finestra senza violazioni; il collector accetta report non autenticati con rate limit e log troncato.

## 13. Segreti interni generati e ruotabili

**Scelta**: i segreti interni vivono in `settings/system` e vengono generati al bootstrap (`cron_secret`, `unsubscribe_secret`, `checkin_secret`, `email_secret`, webhook Telegram/email, chiavi VAPID). La UI di Impostazioni → Sistema permette di rigenerarli con conferma digitata `RIGENERA` e registra l'audit; le chiavi VAPID sono in sola lettura; la firma di disiscrizione è separata dal cron.
**Perché**: evita copia-incolla tra pannelli, rende sicura la rotazione del cron e non invalida i link di disiscrizione già spediti.
**Conseguenze**: la rotazione del webhook email aggiorna l'URL presso il provider; VAPID si rigenera solo su progetto nuovo perché invalida tutte le sottoscrizioni push.

## 14. Allineamento automatico dei servizi collegati

**Scelta**: `src/lib/services-sync.ts` confronta lo stato reale di segreti, cron, webhook Telegram e webhook email; `syncAllServices` riallinea i servizi mancanti e scrive l'audit; all'avvio `src/instrumentation.ts` esegue un allineamento con throttle di 6 ore.
**Perché**: riduce configurazioni divergenti tra app e provider esterni e rende visibile lo stato in Impostazioni → Sistema e nella Messa in esercizio.
**Conseguenze**: se una chiave manca o l'API del provider rifiuta la richiesta, lo stato diventa da allineare/errore con il motivo mostrato in UI; il cron GitHub recente può considerarsi allineato in assenza di Cloud Scheduler.

## 15. Portabilità e stack gratuito

**Scelta**: tutto ciò che dipende dall'infrastruttura è in variabili d'ambiente (Supabase, S3, provider email, Stripe, `APP_URL`, `CRON_SCHEDULE`, `GITHUB_REPOSITORY`); valori pubblici di default in `src/lib/project-defaults.ts`; immagine Docker `standalone` non-root; export/backup per migrare i dati.
**Perché**: il club non deve dipendere da un hosting o progetto specifico e deve poter partire con servizi gratuiti.
**Conseguenze**: il servizio Free dell'hosting va svegliato o tenuto caldo; la migrazione reale a un altro progetto/host va provata con un backup e un ambiente QA, non solo con il build.

## 16. Scaffold Supabase dati non usato per il club

**Scelta**: mantenere per ora dipendenze e rotta diagnostica Supabase (`src/lib/supabase/`, `/api/supabase/check`, `/auth/callback`, `supabase/`) senza usarle per i dati del club; l'unico uso attivo di Supabase è Storage tramite API S3.
**Perché**: il collegamento è stato preparato in una fase precedente e la rotta di verifica è utile in sola lettura; non c'è stata una decisione di migrare i dati da database Supabase.
**Conseguenze**: il codice e la documentazione devono dire chiaramente che Postgres/Auth/Realtime/Edge Functions sono uno scaffold opzionale; l'eventuale rimozione o adozione è un lavoro futuro separato, non un cambio provider di questa fase.

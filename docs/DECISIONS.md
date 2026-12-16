# Decisioni tecniche (ADR sintetici)

## 1. Appwrite Cloud come backend unico

**Scelta**: Appwrite Cloud (TablesDB, Auth, Storage, Functions) in regione UE.
**Perché**: scelta dell'utente; offre in un solo prodotto database relazionale a tabelle, autenticazione, storage e cron. Rispetto a Oracle (solo infrastruttura) riduce di molto il lavoro operativo. Il progetto Supabase già collegato (usato da altri progetti) non viene toccato.
**Conseguenze**: il piano Free basta al club, con i vincoli descritti in `docs/MIGRATION.md` (un bucket, cron minimo 60 minuti, pausa dopo una settimana di inattività, niente backup automatici); il piano Start serve solo per backup nativi, SMTP personalizzato o più bucket. Lo schema è gestito dal bootstrap applicativo, non da migrazioni SQL.

## 2. Next.js server app invece di client SDK nel browser

**Scelta**: tutte le operazioni su Appwrite passano dal server Next.js con API key; il browser non usa l'SDK Appwrite.
**Perché**: protegge le chiavi, centralizza RBAC e regole di business, evita di esporre permessi granulari Appwrite e semplifica l'audit. Le sessioni sono cookie HttpOnly.
**Conseguenze**: più carico sul server e una API key con scope ampi (da trattare come segreto critico). Le tabelle restano senza permessi: qualsiasi accesso client diretto fallisce.

## 3. Autenticazione e ruoli applicativi

**Scelta**: Appwrite Auth per account e sessioni; ruoli/permessi in tabelle applicative (`roles`, `role_permissions`, `user_roles`) con matrice configurabile.
**Perché**: i team Appwrite non offrono la matrice di permessi granulare richiesta; il modello a ruoli applicativi è più semplice da spiegare e modificare agli operatori.
**Conseguenze**: i controlli vanno ripetuti in ogni pagina/azione (helper `requireStaffPage`/`requirePermission`).

## 4. Pagamenti manuali

**Scelta**: registro `payments` con contanti, bonifico, POS; nessun PSP.
**Perché**: richiesta dell'utente per la prima versione; il club gestisce quote e ordini con incassi tradizionali.
**Conseguenze**: la riconciliazione è manuale; lo stato pagamento viene aggiornato dall'operatore.

## 5. Comunicazioni: Brevo + Bot API + Web Push VAPID

**Scelta**: Brevo per email, Bot API per Telegram, Web Push standard con VAPID per il push; Appwrite Push non usato per il background.
**Perché**: Appwrite Messaging non copre Telegram e, sul web, Appwrite Push notifica solo con scheda aperta; Brevo è EU, economico e adatto anche alla mailing list; Web Push standard è l'unico modo per notificare una PWA in background (iOS 16.4+ installata).
**Conseguenze**: tre integrazioni esterne da configurare; la coda e i log consegne sono nostri.

## 6. Scheduler tramite Function Appwrite

**Scelta**: Function `tick` con schedule letto da `CRON_SCHEDULE` (default `0 * * * *`, il minimo del piano Free) che chiama `/api/cron/run`; logica nel server Next.js.
**Perché**: Appwrite Functions è incluso nel backend scelto e offre lo scheduler; tenere la logica nel server evita duplicazione. Lo schedule configurabile permette di passare a `*/10 * * * *` su piani superiori senza toccare il codice.
**Conseguenze**: serve `APP_URL` pubblico e un segreto condiviso; deploy della Function fatto dal bootstrap via Server SDK. In caso di errore si può lanciare il ciclo manualmente.

## 7. Schema nel codice e bootstrap idempotente

**Scelta**: `schema.ts` come fonte di verità; bootstrap crea tabelle/colonne/indici/bucket; nessuna migrazione SQL.
**Perché**: niente terminale/CLI nel flusso di pubblicazione; il bootstrap rende il progetto replicabile e CI-friendly. Il repository resta la fonte di verità per agenti.
**Conseguenze**: modifiche distruttive richiedono procedure manuali/backup; le colonne sono tutte opzionali e validate dall'app.

## 8. Import con anteprima

**Scelta**: CSV/XLSX con mapping euristica di intestazioni italiane + ZIP di PDF; prima analisi, poi import; certificati importati `in_attesa`.
**Perché**: l'utente deve importare anche certificati e documenti PDF; non fidarsi dell'estrazione automatica di dati sanitari.
**Conseguenze**: l'anteprima non conserva i file: per confermare bisogna ricaricarli. I PDF non vengono analizzati nel contenuto.

## 9. Rate limiting applicativo condiviso

**Scelta**: contatori per IP (e IP+email sul login) in un modulo server (`src/lib/rate-limit.ts`), salvati nella tabella `rate_limits` con id = hash della chiave e incremento atomico (`incrementRowColumn`); ripiego su una mappa in memoria se Appwrite non risponde. Le righe scadute da oltre un giorno le rimuove il cron. Appwrite applica comunque i propri limiti su API e auth.
**Perché**: protezione su login e moduli pubblici valida anche con più istanze del server, senza dipendenze esterne; la chiave è un hash, così email e IP non finiscono in chiaro nel database.
**Conseguenze**: serve la tabella `rate_limits` (creata dal bootstrap); se Appwrite non risponde il limite torna per istanza; il conteggio è una finestra fissa, non scorrevole.

## 10. GDPR: export JSON e anonimizzazione irreversibile

**Scelta**: export JSON da area soci e da gestione; anonimizzazione da scheda socio che elimina file, account e dati anagrafici, conservando i soli movimenti contabili non identificativi.
**Perché**: soddisfare accesso e cancellazione senza perdere la riconciliazione di quote e pagamenti.
**Conseguenze**: l'azione di anonimizzazione non è annullabile, richiede conferma digitata e non può essere eseguita sul proprio account; i file vengono rimossi dal bucket privato.

## 11. MFA TOTP con Appwrite Auth

**Scelta**: usare gli endpoint MFA di Appwrite Account (TOTP, challenge, codici di recupero); attivazione per operatori da Gestione → Sicurezza MFA; challenge di login su `/mfa`.
**Perché**: Appwrite Auth gestisce già segreti TOTP, verifica e recovery code; evitare una seconda libreria TOTP e una tabella di segreti.
**Conseguenze**: serve email verificata come primo fattore (Appwrite richiede più di un fattore per attivare MFA); il segreto di setup e i codici di recupero restano solo in cookie HttpOnly temporanei e non nel database; un solo autenticatore TOTP per account.

## 12. Messa in esercizio guidata (Fase 0)

**Scelta**: una pagina Gestione → Messa in esercizio con controlli automatici (variabili d'ambiente, tabelle e bucket Appwrite, amministratori, soci, certificati in attesa, quote, Function cron, bot Telegram) e verifiche manuali (backup, operatori/MFA), separate nel conteggio. I controlli dal vivo partono solo con «Esegui verifica» e non modificano dati; la logica pura è in `src/lib/setup-check.ts`, con test unitari.
**Perché**: la Fase 0 è fatta di passaggi operativi che si sbagliano facilmente (chiavi mancanti, dominio non tra le Web platform, cron non distribuita); meglio uno stato leggibile che una checklist a memoria.
**Conseguenze**: lo stato di Appwrite si legge solo su richiesta (una chiamata in più quando si preme «Esegui verifica»); backup e MFA operatori restano verifiche a mano e non entrano nel conteggio automatico; ogni verifica lascia una voce nel registro attività.

## 13. Content-Security-Policy con nonce per request

**Scelta**: CSP generata a ogni richiesta in `src/proxy.ts` (la convenzione Next 16 che sostituisce `middleware.ts`), con nonce casuale scritto negli header `x-nonce` e `Content-Security-Policy` della request: Next lo applica da sé agli script inline che inietta. Nessun `'unsafe-inline'` in `script-src`, che usa `'strict-dynamic'`. La logica pura sta in `src/lib/csp.ts` (solo Web Crypto: il proxy può girare su edge). Due stadi con `CSP_MODE`: `report-only` (default, header `Content-Security-Policy-Report-Only` + collector `/api/csp-report`) e `enforce`. La CSP non è duplicata in `next.config.ts`: due header si intersecano e rendono illeggibili i debug.
**Perché**: il nonce è l'unico modo per tenere `script-src` stretto senza `'unsafe-inline'`; Next inietta script inline propri, quindi la allowlist statica non basta. Il doppio stadio permette di raccogliere le violazioni reali (media Appwrite, service worker, push) prima di bloccare qualcosa in produzione.
**Conseguenze**: la CSP richiede rendering dinamico, che il progetto ha già ovunque (`export const dynamic = "force-dynamic"`); le API e gli asset statici sono esclusi dal matcher; `'unsafe-eval'` compare solo in sviluppo. Il collector non richiede autenticazione (i report arrivano dal browser), ha rate limit e scrive solo un log troncato, senza dati personali.

## 14. Rotazione dei segreti con segreto di disiscrizione separato

**Scelta**: i segreti interni restano in `settings/system` ma si rigenerano da Impostazioni → «Segreti di sistema» con conferma digitata `RIGENERA`: `cron_secret` (che ridistribuisce la Function, perché il segreto entra nell'hash del deployment), `telegram_webhook_secret` (con `setWebhook` rieseguito se il bot è configurato) e `brevo_webhook_secret` (URL aggiornato via API Brevo). La firma dei link di disiscrizione usa un `unsubscribe_secret` dedicato e la verifica accetta anche il vecchio token derivato da `cron_secret`. Le chiavi VAPID restano in sola lettura.
**Perché**: prima la firma di disiscrizione era `${cron_secret}::unsub`: ruotare il cron avrebbe invalidato tutti i link già spediti. Separare i due segreti rende la rotazione sicura senza rompere i link in circolazione. VAPID non si ruota da UI perché ogni riga `push_subscriptions` è legata alla chiave del server: cambiarla invaliderebbe tutte le sottoscrizioni.
**Conseguenze**: dopo la rotazione Brevo il vecchio URL smette subito di funzionare; con `BREVO_API_KEY` valida l'app aggiorna il webhook da sé (fallback manuale solo se la chiave manca o l'API fallisce); ogni rotazione è registrata nel registro attività con `metadata.secret` e la data finisce in `secrets_rotated_at`. I token di disiscrizione più vecchi restano validi finché la verifica legacy è mantenuta.

## 15. Allineamento automatico dei servizi collegati

**Scelta**: una sola azione, «Allinea tutti i servizi» (Impostazioni → Sistema → `#allineamento`, conferma `RIGENERA`), porta tutti i servizi allo stato del sito: genera i segreti `settings/system` mancanti, ridistribuisce la Function cron (`deployTickFunction({ force: true })`), riesegue `setWebhook` di Telegram e crea/aggiorna il webhook transazionale Brevo via API v3 (`GET /v3/webhooks?type=transactional`, `PUT /v3/webhooks/{id}`, `POST /v3/webhooks`). Lo stato per servizio (`allineato`, `da_allineare`, `non_configurato`, `errore`) viene calcolato da dati reali (`getWebhookInfo`, elenco webhook Brevo, stato deployment) da funzioni pure in `src/lib/services-check.ts`; l'orchestrazione sta in `src/lib/services-sync.ts` e l'accesso HTTP a Brevo in `src/lib/brevo.ts`.
**Perché**: l'utente ha chiesto che la configurazione resti «sempre allineata a tutti i servizi collegati», senza copia-incolla di URL fra pannelli. Il webhook Brevo è l'unico punto che prima richiedeva un passaggio manuale obbligatorio: con l'API si elimina l'errore umano e la rotazione del segreto resta sicura. Mettere la logica di confronto fuori dalla rete la rende testabile.
**Conseguenze**: il riallineamento è idempotente (eventi già sottoscritti conservati, nessun webhook estraneo toccato) e registrato nel registro attività (`sistema.servizi-allineati`). Se `BREVO_API_KEY` manca, la chiave non ha permessi sui webhook o l'API risponde con errore, lo stato diventa `da_allineare`/`errore` e la UI mostra il fallback manuale; il resto dei servizi viene comunque allineato. La verifica (`?verifica=1`) è di sola lettura e non consuma la conferma.

## 16. Stack gratuito e portabilità totale

**Scelta**: usare solo servizi gratuiti (Appwrite Cloud Free, Appwrite Sites, Brevo Free, Telegram Bot, Web Push standard) e tenere tutto ciò che dipende dall'infrastruttura in variabili d'ambiente: endpoint, project ID, database, bucket, id della Function, `APP_URL`, `CRON_SCHEDULE`, `DEPLOY_TARGET`. Un solo bucket (`files`) con permessi per singolo file; build `standalone` in un `Dockerfile` multi-stage con utente non-root e healthcheck; export completo del database in NDJSON (`/api/export/completo`, permesso `settings.manage`, segreti oscurati). Nessun URL o nome di hosting è cablato nel codice.
**Perché**: l'utente ha chiesto espressamente che non ci siano costi ricorrenti e che sito, progetto e database si possano spostare altrove senza riscrivere l'app. Il piano Free di Appwrite impone un solo bucket e un cron minimo di 60 minuti: invece di aggirarli con servizi a pagamento, l'app si adatta (bucket unico con permessi per file, cron orario di default) e resta pronta a usare più bucket e cron più frequenti se il club passa a un piano superiore.
**Conseguenze**: sul piano Free non ci sono backup automatici (si usa l'export NDJSON e il download dei file), il progetto va «svegliato» dopo una settimana di inattività e le email di autenticazione usano il mittente Appwrite. La portabilità è verificata solo con typecheck/test/build: il passaggio reale a un altro progetto Appwrite va provato con le chiavi del club (vedi `docs/MIGRATION.md`).
